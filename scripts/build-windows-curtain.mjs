// Local build only: no downloads, elevation, service or sharing policy changes.
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
if (process.platform !== "win32")
  throw Error("Build on the capture Windows PC");
const dest = join(homedir(), ".local/share/paseo-screen-relay/0.2.0/viewer");
mkdirSync(dest, { recursive: true });
const csc = join(
  process.env.SystemRoot,
  "Microsoft.NET/Framework/v4.0.30319/csc.exe",
);
execFileSync(
  csc,
  [
    "/nologo",
    "/target:exe",
    "/reference:System.Drawing.dll",
    "/reference:System.Windows.Forms.dll",
    "/out:" + join(dest, "windows-curtain.exe"),
    fileURLToPath(new URL("windows-curtain.cs", import.meta.url)),
  ],
  { stdio: "inherit" },
);
console.log("Curtain helper built. Sharing settings unchanged.");
