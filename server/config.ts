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
const curtainSchema = z.object({
  preset: z.enum(["night", "ocean", "black"]).default("night"),
  image: z.string().refine(isAbsolute).optional(),
  lockAfterControl: z.boolean().default(true),
});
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
  allowUiSettings: z.boolean().default(false),
  allowInput: z.boolean().default(false),
  allowClipboard: z.boolean().default(false),
  wakeTarget: z
    .object({
      label: z.string().min(1).max(80),
      mac: z.string().regex(/^(?:[0-9a-f]{2}:){5}[0-9a-f]{2}$/i),
    })
    .optional(),
  macCurtain: curtainSchema
    .extend({ allDisplays: z.boolean().default(false) })
    .optional(),
  windowsCurtain: curtainSchema.optional(),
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
