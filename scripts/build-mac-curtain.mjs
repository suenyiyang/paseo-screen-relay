// Build a separate engine from the pinned sources; don't change node_modules or the ordinary engine.
import {
  mkdtempSync,
  cpSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  renameSync,
  rmSync,
} from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
if (process.platform !== "darwin" || process.getuid() === 0)
  throw Error("Build locally on the capture Mac as the signed-in user");
const upstream = fileURLToPath(
  new URL("../node_modules/screen-relay/", import.meta.url),
);
if (
  JSON.parse(readFileSync(join(upstream, "package.json"))).version !== "0.2.0"
)
  throw Error("Unsupported engine version");
const dest = join(homedir(), ".local/share/paseo-screen-relay/0.2.0/viewer");
mkdirSync(dest, { recursive: true, mode: 0o700 });
const tmp = mkdtempSync(join(dest, ".curtain-build-"));
try {
  cpSync(join(upstream, "src"), join(tmp, "src"), { recursive: true });
  cpSync(join(upstream, "Makefile"), join(tmp, "Makefile"));
  const file = join(tmp, "src/engine/backends/macos/capture.mm");
  const src = readFileSync(file, "utf8");
  const original =
    "SCContentFilter* filter = [[SCContentFilter alloc] initWithDisplay:selected excludingWindows:@[]];";
  if (src.split(original).length !== 2)
    throw Error("Unexpected pinned capture source");
  writeFileSync(
    file,
    src.replace(
      original,
      `// Paseo: exclude only the live curtain helper, never an arbitrary client-specified window.
      const char* raw = std::getenv("PASEO_CURTAIN_PID");
      if (!raw) throw std::runtime_error("Missing curtain process");
      const int owner = std::stoi(raw);
      SCRunningApplication* curtain = nil;
      for (SCRunningApplication* app in contentResult->content.applications)
        if (app.processID == owner) { curtain = app; break; }
      bool visible = false;
      for (SCWindow* window in contentResult->content.windows)
        if (window.owningApplication.processID == owner && CGRectContainsRect(CGRectInset(window.frame, -1, -1), selected.frame)) visible = true;
      if (!curtain || !visible) throw std::runtime_error("No full-screen privacy curtain over selected display");
      SCContentFilter* filter = [[SCContentFilter alloc] initWithDisplay:selected excludingApplications:@[curtain] exceptingWindows:@[]];`,
    ),
  );
  execFileSync(
    "/usr/bin/xcrun",
    [
      "swiftc",
      fileURLToPath(new URL("mac-curtain.swift", import.meta.url)),
      "-o",
      join(tmp, "mac-curtain"),
    ],
    { stdio: "inherit" },
  );
  execFileSync("/usr/bin/make", ["BACKENDS=macos", "deps", "relay-engine"], {
    cwd: tmp,
    stdio: "inherit",
  });
  for (const [src, name] of [
    ["relay-engine", "mac-curtain-engine"],
    ["mac-curtain", "mac-curtain"],
  ])
    renameSync(join(tmp, src), join(dest, name));
  console.log(
    "Curtain helper and filtered engine installed. Sharing settings unchanged.",
  );
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
