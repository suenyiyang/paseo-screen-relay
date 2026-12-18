import { readFile, access } from "node:fs/promises";
import { join } from "node:path";
import { local, configFile, configSchema, engineCandidates } from "./config.ts";
export const assets = join(local, "paseo-screen-relay", "0.2.0", "viewer");
export async function host() {
  let data: unknown = {};
  try {
    data = JSON.parse(await readFile(configFile, "utf8"));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
  }
  const c = configSchema.parse(data);
  const win = process.platform === "win32";
  const curtain = win
    ? c.windowsCurtain
    : process.platform === "darwin" && c.macCurtain;
  if (win && curtain) {
    await access(join(assets, "windows-curtain.exe")).catch(() => {
      throw Error(
        "Build the privacy curtain locally: node scripts/build-windows-curtain.mjs",
      );
    });
  }
  const candidates =
    curtain && !win
      ? [join(assets, "mac-curtain-engine")]
      : engineCandidates(c.engine);
  let engine = "";
  for (const p of candidates) {
    try {
      await access(p);
      engine = p;
      break;
    } catch {}
  }
  if (!engine)
    throw Error(
      curtain && !win
        ? "Build the privacy curtain locally: node scripts/build-mac-curtain.mjs"
        : "Screen Relay native engine missing. Run the host setup wizard on the capture machine.",
    );
  await access(join(assets, "viewer.js"));
  const sources: {
    id: string;
    label: string;
    backend: string;
    env: NodeJS.ProcessEnv;
    extra: string[];
  }[] =
    process.platform === "linux"
      ? c.sessions.map((s) => ({
          id: s.display,
          label: s.display + " · X11 desktop",
          backend: "x11",
          env: {
            ...process.env,
            DISPLAY: s.display,
            ...(s.authority ? { XAUTHORITY: s.authority } : {}),
          },
          extra: [] as string[],
        }))
      : (win || process.platform === "darwin") && c.shareDesktop
        ? (c.outputs.length ? c.outputs : [""]).map((o, i) => ({
            id: curtain ? `curtain-${i}` : String(i),
            label:
              (o || "Main display") +
              (curtain ? " · 实体屏隐私蒙层（实验性）" : ""),
            backend: win ? "windows" : "macos",
            env: curtain
              ? {
                  ...process.env,
                  PASEO_LOCK_AFTER_CONTROL: curtain.lockAfterControl
                    ? "1"
                    : "0",
                  PASEO_CURTAIN_PRESET: curtain.preset,
                  PASEO_CURTAIN_IMAGE: curtain.image || "",
                }
              : process.env,
            extra: curtain
              ? ["--paseo-curtain", o || "main"]
              : o
                ? ["--output", o]
                : [],
          }))
        : [];
  if (process.platform === "darwin" && c.macVirtualDisplay && !curtain)
    sources.push({
      id: "mac-virtual",
      label: "虚拟桌面（实验性）",
      backend: "macos",
      env: process.env,
      extra: ["--paseo-virtual"],
    });
  return { engine, sources, allowInput: c.allowInput, allowClipboard: c.allowClipboard };
}
