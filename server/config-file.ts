import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { randomUUID } from "node:crypto";
import { configSchema } from "./config.ts";

export async function readConfig(file: string) {
  try {
    return await readFile(file, "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    return null;
  }
}
// The setup CLI and UI both replace complete documents. Compare just before
// rename so an edit made since reading the file is reported rather than lost.
export async function save(file: string, before: string | null, next: unknown) {
  configSchema.parse(next);
  const check = async () => {
    if ((await readConfig(file)) !== before)
      throw Error("Configuration changed. Refresh and retry.");
  };
  await check();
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
    await check();
    await rename(tmp, file);
  } finally {
    await rm(tmp, { force: true });
  }
}
