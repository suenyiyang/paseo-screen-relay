// Opt-in local diagnostic. Creates a temporary display, not a relay listener.
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, dirname } from "node:path";
import {
  configFile,
  configSchema,
  engineCandidates,
} from "../server/config.ts";

if (process.platform !== "darwin")
  throw Error("Requires a signed-in Mac desktop");
const config = configSchema.parse(
  existsSync(configFile) ? JSON.parse(readFileSync(configFile, "utf8")) : {},
);
const engine = engineCandidates(config.engine).find((p) => existsSync(p));
if (!engine) throw Error("Install the Screen Relay macOS engine first");
const guardian = join(
  homedir(),
  ".local/share/paseo-screen-relay/0.2.0/viewer/engine-guardian.cjs",
);
const child = spawn(
  process.execPath,
  [guardian, engine, "--paseo-virtual", "--backend", "macos", "--check"],
  { cwd: dirname(engine), stdio: ["pipe", "inherit", "inherit"] },
);
const timer = setTimeout(() => {
  console.error("Virtual display check timed out");
  child.stdin.end();
  process.exitCode = 1;
}, 60000);
child.once("close", (code) => {
  clearTimeout(timer);
  if (code !== 0) process.exitCode = 1;
  if (!process.exitCode)
    console.log(
      "Engine accepted the temporary display. Verify live frames, input and lid closure in Paseo.",
    );
});
