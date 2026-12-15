// The plugin owns stdin. Even a crashed plugin closes that pipe.
const { spawn } = require("node:child_process");
const { join } = require("node:path");
const [engine, ...args] = process.argv.slice(2);
const virtual = args[0] === "--paseo-virtual";
let owner,
  child,
  timer,
  stopping = false,
  status = 0;
function stop(message) {
  if (stopping) return;
  stopping = true;
  clearTimeout(timer);
  if (message) {
    console.error(message);
    status = 1;
  }
  // Don't tear down a display underneath a live input injector.
  if (child) child.kill("SIGKILL");
  else finish();
}
function finish() {
  if (owner?.pid && owner.exitCode === null && owner.signalCode === null) {
    owner.once("close", () => process.exit(status));
    owner.kill("SIGKILL");
  } else process.exit(status);
}
function launch(extra) {
  child = spawn(engine, [...args, ...extra], {
    stdio: ["ignore", "ignore", "inherit"],
    windowsHide: true,
  });
  child.on("error", (e) => {
    console.error(e.message);
    status = 1;
  });
  child.on("close", (code) => {
    if (!stopping) status = code ?? 1;
    stopping = true;
    finish();
  });
}
process.on("SIGTERM", () => stop());
process.on("SIGINT", () => stop());
process.stdin.on("end", () => stop());
process.stdin.resume();
if (!virtual) launch([]);
else {
  args.shift();
  owner = spawn(join(__dirname, "mac-virtual-display"), [], {
    stdio: ["pipe", "pipe", "inherit"],
  });
  owner.once("error", (e) =>
    stop(
      "Virtual display helper unavailable (build it on the Mac): " + e.message,
    ),
  );
  owner.once("exit", () =>
    stop("Virtual display helper exited; stopping capture"),
  );
  timer = setTimeout(() => stop("Timed out creating virtual display"), 12000);
  let line = "";
  owner.stdout.on("data", (chunk) => {
    if (stopping) return;
    line += chunk.toString("utf8");
    if (
      child ||
      line.length > 11 ||
      !/^[1-9][0-9]{0,9}\n?$/.test(line) ||
      Number(line) > 0xffffffff
    )
      return stop("Invalid virtual display ID");
    if (!line.endsWith("\n")) return;
    clearTimeout(timer);
    launch(["--output", line.trimEnd()]);
  });
}
