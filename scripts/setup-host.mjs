// Local host setup, interactive by default. Never called from a build, activation hook or RPC.
import { spawnSync } from "node:child_process";
import {
  access,
  mkdir,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { constants, existsSync, realpathSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import {
  configFile,
  configSchema,
  engineCandidates,
} from "../server/config.ts";

const cli = fileURLToPath(
  new URL("../node_modules/screen-relay/dist/cli/relay.mjs", import.meta.url),
);

export function plan(config, platform, env, home) {
  configSchema.parse(config); // Refuse to repair or discard an invalid allowlist.
  const next = structuredClone(config);
  if (platform === "linux") {
    if (
      env.XDG_SESSION_TYPE === "wayland" ||
      env.WAYLAND_DISPLAY ||
      !/^:\d+(?:\.\d+)?$/.test(env.DISPLAY ?? "")
    )
      throw Error(
        "An existing local X11 desktop is required. Start or sign in to your X11 session first. Over SSH, set DISPLAY and XAUTHORITY for that session; Wayland and SSH-forwarded displays are not supported. This wizard does not create desktops.",
      );
    const display = env.DISPLAY;
    const sessions = (next.sessions ??= []);
    const session = sessions.find((s) => s.display === display) ?? { display };
    if (!sessions.includes(session)) sessions.push(session);
    session.authority = resolve(
      env.XAUTHORITY || session.authority || join(home, ".Xauthority"),
    );
    configSchema.parse(next);
    return {
      next,
      backend: "x11",
      target: display,
      env: { ...env, XAUTHORITY: session.authority },
      outputs: [""],
    };
  }
  if (!["win32", "darwin"].includes(platform))
    throw Error("Unsupported capture platform: " + platform);
  next.shareDesktop = true;
  const outputs = next.outputs?.length ? next.outputs : [""];
  return {
    next,
    backend: platform === "darwin" ? "macos" : "windows",
    target: outputs.join(", ") || "Main display",
    outputs,
    env,
  };
}

async function readConfig(file) {
  try {
    return await readFile(file, "utf8");
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
    return null;
  }
}
export async function save(file, before, next) {
  configSchema.parse(next);
  if ((await readConfig(file)) !== before)
    throw Error("Configuration changed during setup. Rerun to review it.");
  if (
    before !== null &&
    JSON.stringify(JSON.parse(before)) === JSON.stringify(next)
  )
    return;
  await mkdir(dirname(file), { recursive: true, mode: 0o700 });
  const tmp = `${file}.${randomUUID()}.tmp`;
  try {
    await writeFile(tmp, JSON.stringify(next, null, 2) + "\n", {
      flag: "wx",
      mode: 0o600,
    });
    await rename(tmp, file);
  } finally {
    await rm(tmp, { force: true });
  }
}

async function confirm(message) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (
      (await rl.question(message + " [y/N] ")).trim().toLowerCase() === "y"
    );
  } finally {
    rl.close();
  }
}
export async function checkX11(env) {
  try {
    await access(env.XAUTHORITY, constants.R_OK);
  } catch {
    throw Error(
      "Cannot read the X11 authority file: " +
        env.XAUTHORITY +
        ". Set XAUTHORITY to the matching readable file for your running desktop, then retry.",
    );
  }
  const probe = spawnSync("xdpyinfo", [], {
    env,
    stdio: "ignore",
    timeout: 5000,
  });
  if (probe.error?.code === "ENOENT")
    throw Error(
      "The xdpyinfo diagnostic tool is missing. Install it (x11-utils on Debian/Ubuntu) and rerun to verify your existing desktop.",
    );
  if (probe.status !== 0)
    throw Error(
      "Cannot connect to X11 display " +
        env.DISPLAY +
        ". Check that the desktop session is running and that DISPLAY and XAUTHORITY belong to it. No setup changes were made.",
    );
}
async function main() {
  const args = process.argv.slice(2);
  const nonInteractive = args.length === 1 && args[0] === "--non-interactive";
  if (args.length && !nonInteractive)
    throw Error("Usage: node scripts/setup-host.mjs [--non-interactive]");
  if (process.getuid?.() === 0)
    throw Error(
      "Run directly in the signed-in desktop user’s terminal, as the Paseo daemon user, without sudo.",
    );
  if (!nonInteractive && (!process.stdin.isTTY || !process.stdout.isTTY))
    throw Error(
      "Run in the desktop user’s terminal, or pass --non-interactive to authorize installation if needed and sharing under the current host policy.",
    );
  const stdio = nonInteractive ? ["ignore", "inherit", "inherit"] : "inherit";
  const before = await readConfig(configFile);
  const config = JSON.parse(before ?? "{}");
  const { next, backend, target, env, outputs } = plan(
    config,
    process.platform,
    process.env,
    homedir(),
  );
  if (backend === "x11") await checkX11(env); // Fail before offering an installer or writing configuration.
  const candidates = engineCandidates(next.engine);
  let engine = candidates.find((p) => existsSync(p));
  if (!engine && next.engine)
    throw Error(
      `Configured engine missing: ${next.engine}. Correct config.json before retrying.`,
    );
  if (!engine) {
    if (
      !nonInteractive &&
      !(await confirm(
        "Run the bundled Screen Relay 0.2.0 installer? It may install system packages and build native code.",
      ))
    )
      return;
    const install = spawnSync(
      process.execPath,
      [
        cli,
        "install",
        "--backend",
        backend,
        ...(backend === "x11" ? ["--desktop", "none"] : []),
        ...(nonInteractive ? ["--yes"] : []),
      ],
      { stdio },
    );
    if (install.status !== 0)
      throw (
        install.error ??
        Error(
          "Installer did not finish. Resolve the upstream diagnostic and rerun.",
        )
      );
    engine = candidates.find((p) => existsSync(p));
    if (!engine)
      throw Error(
        "Installer did not produce a per-user engine. Set config.json engine to the absolute path of the trusted engine reported above, then rerun.",
      );
  }
  console.log(
    `Engine: ${engine}\nHost configuration: ${configFile}\nDesktop: ${target}\nAccess for connected Paseo users: ${next.allowInput ? "VIEW AND CONTROL (existing host setting)" : "view only"}.`,
  );
  if (
    !nonInteractive &&
    !(await confirm(
      "Check capture locally and authorize sharing the desktop listed above?",
    ))
  )
    return;
  for (const output of outputs) {
    const check = spawnSync(
      engine,
      [
        "--backend",
        backend,
        ...(output ? ["--output", output] : []),
        "--check",
      ],
      { env, cwd: dirname(engine), stdio, timeout: 60000 },
    );
    if (check.status !== 0)
      throw Error(
        `Capture check failed${check.error ? ": " + check.error.message : ""}. ` +
          {
            x11: "Verify DISPLAY and XAUTHORITY in the desktop session.",
            macos:
              "Review Screen Recording and Accessibility for the actual capture process in Privacy & Security, restart it if requested and retry.",
            windows:
              "Use the signed-in desktop session. Check that trusted MSYS2 UCRT64 DLLs are on the PATH of both your terminal and the Paseo daemon.",
          }[backend],
      );
  }
  // Persist the verified absolute path even if the daemon has a different XDG_DATA_HOME.
  next.engine = engine;
  await save(configFile, before, next);
  console.log(
    "Ready. On this host open Remote Desktop → Refresh displays → View.",
  );
}
if (
  process.argv[1] &&
  realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
}
