import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import type { Source } from "../shared/desktop";
const exec = promisify(execFile);
export const run = async (cmd: string, args: string[], env = process.env) =>
  (await exec(cmd, args, { env, timeout: 5000, maxBuffer: 128 * 1024 })).stdout;
const config = z
  .object({
    sessions: z
      .array(
        z.object({
          display: z.string().regex(/^:\d+(?:\.\d+)?$/),
          authority: z.string().optional(),
        }),
      )
      .max(16)
      .default([]),
    macHelper: z.string().startsWith("/").optional(),
    allowInput: z.boolean().default(false),
  })
  .strict();
async function settings() {
  try {
    return config.parse(
      JSON.parse(
        await readFile(
          join(homedir(), ".config/paseo-remote-desktop/config.json"),
          "utf8",
        ),
      ),
    );
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return config.parse({});
    throw Error("Invalid host sharing config");
  }
}
export type Target = Source & {
  cmd: string;
  args: string[];
  env: NodeJS.ProcessEnv;
  click?: (x: number, y: number, u: number, v: number) => Promise<unknown>;
};
export function monitors(out: string) {
  return Array.from(
    out.matchAll(
      /^\s*\d+:\s+\S+\s+(\d+)(?:\/\d+)?x(\d+)(?:\/\d+)?([+-]\d+)([+-]\d+)\s+(.+)$/gm,
    ),
    (m) => ({ w: +m[1], h: +m[2], x: +m[3], y: +m[4], name: m[5].trim() }),
  );
}
export async function targets() {
  const cfg = await settings(),
    warnings: string[] = [];
  const enc = [
    "-an",
    "-vf",
    "scale=w=min(1280\\,iw):h=-2",
    "-threads",
    "1",
    "-c:v",
    "mjpeg",
    "-q:v",
    "7",
    "-f",
    "mpjpeg",
    "pipe:1",
  ];
  const common = ["-hide_banner", "-loglevel", "error", "-nostdin"];
  const list: Target[] = [
    {
      id: "demo",
      label: "Test pattern (no shared desktop)",
      control: false,
      cmd: "ffmpeg",
      env: process.env,
      args: [
        ...common,
        "-re",
        "-f",
        "lavfi",
        "-i",
        "testsrc2=size=640x360:rate=10",
        ...enc,
      ],
    },
  ];
  for (const s of cfg.sessions) {
    const env = {
      ...process.env,
      DISPLAY: s.display,
      ...(s.authority ? { XAUTHORITY: s.authority } : {}),
    };
    try {
      const found = monitors(await run("xrandr", ["--listmonitors"], env));
      if (!found.length) throw Error();
      for (const m of found) {
        const { w, h, x, y, name } = m,
          id = JSON.stringify([s.display, name, w, h, x, y]);
        list.push({
          id,
          label: s.display + " / " + name + " · " + w + "×" + h,
          control: cfg.allowInput,
          cmd: "ffmpeg",
          env,
          args: [
            ...common,
            "-f",
            "x11grab",
            "-framerate",
            "10",
            "-video_size",
            w + "x" + h,
            "-i",
            s.display + "+" + x + "," + y,
            ...enc,
          ],
          click: async (a, b, c, d) => {
            const point = (a: number, b: number) => [
              String(x + Math.round(a * (w - 1))),
              String(y + Math.round(b * (h - 1))),
            ];
            const start = point(a, b),
              end = point(c, d);
            await run(
              "xdotool",
              [
                "mousemove",
                ...start,
                ...(start.join() === end.join()
                  ? ["click", "1"]
                  : ["mousedown", "1", "mousemove", ...end, "mouseup", "1"]),
              ],
              env,
            );
          },
        });
      }
    } catch {
      warnings.push(
        "Cannot list " + s.display + "; check X session and Xauthority.",
      );
    }
  }
  if (process.platform === "darwin" && cfg.macHelper) {
    const cmd = cfg.macHelper;
    try {
      const screens = z
        .array(
          z.object({ id: z.number(), width: z.number(), height: z.number() }),
        )
        .parse(JSON.parse(await run(cmd, ["list"])));
      for (const s of screens) {
        const id = String(s.id);
        list.push({
          id: "mac:" + id + ":" + s.width + "x" + s.height,
          label: "Display " + id + " · " + s.width + "×" + s.height,
          control: cfg.allowInput,
          cmd,
          args: ["stream", id],
          env: process.env,
          click: (...coords) =>
            run(cmd, ["gesture", id, ...coords.map(String)]),
        });
      }
    } catch {
      warnings.push(
        "Cannot list macOS displays. Check the signed helper and Screen Recording permission.",
      );
    }
  }
  return { list, warnings };
}
