import { homedir } from "node:os";
import { join, isAbsolute } from "node:path";
import { z } from "zod";

export const local = join(homedir(), ".local", "share");
export const configFile = join(
  homedir(),
  ".config",
  "paseo-remote-desktop",
  "config.json",
);
export const configSchema = z.object({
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
  macVirtualDisplay: z.boolean().default(false),
  shareDesktop: z.boolean().default(false),
  outputs: z.array(z.string().min(1).max(100)).max(16).default([]),
  engine: z.string().refine(isAbsolute).optional(),
});
export function engineCandidates(engine?: string) {
  const name =
    process.platform === "win32" ? "relay-engine.exe" : "relay-engine";
  return engine
    ? [engine]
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
}
