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
  const candidates = engineCandidates(c.engine);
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
      "Screen Relay native engine missing. Run the host setup wizard on the capture machine.",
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
            id: String(i),
            label: o || "Main display",
            backend: win ? "windows" : "macos",
            env: process.env,
            extra: o ? ["--output", o] : [],
          }))
        : [];
  if (process.platform === "darwin" && c.macVirtualDisplay)
    sources.push({
      id: "mac-virtual",
      label: "虚拟桌面（实验性）",
      backend: "macos",
      env: process.env,
      extra: ["--paseo-virtual"],
    });
  return { engine, sources, allowInput: c.allowInput };
}
