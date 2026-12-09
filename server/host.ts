import { readFile, access } from "node:fs/promises";
import { homedir } from "node:os";
import { join, isAbsolute } from "node:path";
import { z } from "zod";
const local = join(homedir(), ".local", "share");
export const assets = join(local, "paseo-screen-relay", "0.2.0", "viewer");
const cfg = z.object({
  sessions: z
    .array(
      z.object({
        display: z.string().regex(/^:\d+(?:\.\d+)?$/),
        authority: z.string().optional(),
      }),
    )
    .max(16)
    .default([]),
  allowInput: z.boolean().default(false),
  shareDesktop: z.boolean().default(false),
  outputs: z.array(z.string().min(1).max(100)).max(16).default([]),
  engine: z.string().refine(isAbsolute).optional(),
});
export async function host() {
  let data: unknown = {};
  try {
    data = JSON.parse(
      await readFile(
        join(homedir(), ".config", "paseo-remote-desktop", "config.json"),
        "utf8",
      ),
    );
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
  }
  const c = cfg.parse(data);
  const win = process.platform === "win32",
    name = win ? "relay-engine.exe" : "relay-engine";
  const candidates = c.engine
    ? [c.engine]
    : [
        join(
          process.env.XDG_DATA_HOME || local,
          "screen-relay",
          "engine",
          "0.2.0",
          name,
        ),
        join(local, "paseo-screen-relay", name),
      ];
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
      "Screen Relay native engine missing. Run the pinned screen-relay install on this host (README).",
    );
  await access(join(assets, "viewer.js"));
  const sources =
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
  return { engine, sources, allowInput: c.allowInput };
}
