// The plugin owns stdin. Even a crashed plugin closes that pipe.
const { spawn } = require("node:child_process");
const { join } = require("node:path");
const [engine, ...args] = process.argv.slice(2);
const virtual = args[0] === "--paseo-virtual";
const curtain = args[0] === "--paseo-curtain";
const kind = curtain ? "Privacy curtain" : "Virtual display";
const windows = process.platform === "win32";
const curtainHelper = join(
  __dirname,
  windows ? "windows-curtain.exe" : "mac-curtain",
);
let lockArmed = false;
let owner,
  child,
  timer,
  stopping = false,
  status = 0;
function stop(message) {
  if (stopping) return;
  stopping = true;
  clearTimeout(timer);
  if (message) {
    console.error(message);
    status = 1;
  }
  // Don't tear down a display underneath a live input injector.
  if (child) child.kill("SIGKILL");
  else finish();
}
function finish() {
  if (!lockArmed) return release();
  lockArmed = false;
  // The engine is gone, but keep the physical curtain in place while the OS locks.
  const lock = spawn(curtainHelper, ["--lock"], {
    stdio: ["ignore", "ignore", "inherit"],
    windowsHide: true,
    timeout: 10000,
  });
  lock.once("error", (e) => console.error(e.message));
  lock.once("close", (code) => {
    if (code !== 0) {
      status = 1;
      console.error(
        "Could not confirm workstation lock. Lock or dismiss the curtain locally.",
      );
      if (owner?.pid && owner.exitCode === null && owner.signalCode === null) {
        owner.once("close", () => process.exit(status));
        return;
      }
    }
    release();
  });
}
function release() {
  if (owner?.pid && owner.exitCode === null && owner.signalCode === null) {
    owner.once("close", () => process.exit(status));
    owner.kill("SIGKILL");
  } else process.exit(status);
}
function launch(extra) {
  if (curtain || virtual)
    console.error(`${kind} ready; starting native engine`);
  child = spawn(
    curtain && !windows ? join(__dirname, "mac-curtain-engine") : engine,
    [...args, ...extra],
    {
      env: curtain
        ? { ...process.env, PASEO_CURTAIN_PID: String(owner.pid) }
        : process.env,
      stdio: ["ignore", "ignore", "inherit"],
      windowsHide: true,
    },
  );
  child.on("error", (e) => {
    console.error(e.message);
    status = 1;
  });
  child.on("close", (code, signal) => {
    if (!stopping) {
      status = code ?? 1;
      if (status)
        console.error(`Native engine exited (${signal || `code ${code}`})`);
    }
    stopping = true;
    finish();
  });
}
process.on("SIGTERM", () => stop());
process.on("SIGINT", () => stop());
process.stdin.on("data", (chunk) => {
  if (curtain && child && !stopping && chunk.includes(0x43)) lockArmed = true;
});
process.stdin.on("end", () => stop());
process.stdin.resume();
if (!virtual && !curtain) launch([]);
else {
  args.shift();
  const target = curtain ? args.shift() : undefined;
  console.error(`Waiting for ${kind} helper`);
  owner = spawn(
    curtain ? curtainHelper : join(__dirname, "mac-virtual-display"),
    curtain ? [target, process.env.PASEO_CURTAIN_IMAGE || ""] : [],
    {
      stdio: ["pipe", "pipe", "inherit"],
      windowsHide: true,
    },
  );
  owner.once("error", (e) =>
    stop(kind + " helper unavailable (rebuild on capture host): " + e.message),
  );
  owner.once("exit", () => stop(kind + " helper exited; stopping capture"));
  timer = setTimeout(() => stop("Timed out starting " + kind), 12000);
  let line = "";
  owner.stdout.on("data", (chunk) => {
    if (stopping) return;
    line += chunk.toString("utf8");
    if (windows && curtain) {
      if (!child && "READY\n".startsWith(line)) {
        if (line === "READY\n") {
          clearTimeout(timer);
          launch(target === "main" ? [] : ["--output", target]);
        }
        return;
      }
      return stop("Invalid Windows curtain readiness");
    }
    if (
      child ||
      line.length > 11 ||
      !/^[1-9][0-9]{0,9}\n?$/.test(line) ||
      Number(line) > 0xffffffff
    )
      return stop("Invalid virtual display ID");
    if (!line.endsWith("\n")) return;
    if (curtain && target !== "main" && target !== line.trimEnd())
      return stop("Unexpected curtain display ID");
    clearTimeout(timer);
    launch(["--output", line.trimEnd()]);
  });
}
