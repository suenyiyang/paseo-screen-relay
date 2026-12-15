// The plugin owns stdin. Even a crashed plugin closes that pipe.
const { spawn } = require("node:child_process");
const { join } = require("node:path");
const [engine, ...args] = process.argv.slice(2);
const virtual = args[0] === "--paseo-virtual";
const curtain = args[0] === "--paseo-curtain";
const kind = curtain ? "Privacy curtain" : "Virtual display";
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
  if (curtain || virtual)
    console.error(`${kind} ready; starting native engine`);
  child = spawn(
    curtain ? join(__dirname, "mac-curtain-engine") : engine,
    [...args, ...extra],
    {
      env: curtain
        ? { ...process.env, PASEO_CURTAIN_PID: String(owner.pid) }
        : process.env,
      stdio: ["ignore", "ignore", "inherit"],
      windowsHide: true,
    },
  );
  child.on("error", (e) => {
    console.error(e.message);
    status = 1;
  });
  child.on("close", (code, signal) => {
    if (!stopping) {
      status = code ?? 1;
      if (status)
        console.error(`Native engine exited (${signal || `code ${code}`})`);
    }
    stopping = true;
    finish();
  });
}
process.on("SIGTERM", () => stop());
process.on("SIGINT", () => stop());
process.stdin.on("end", () => stop());
process.stdin.resume();
if (!virtual && !curtain) launch([]);
else {
  args.shift();
  const target = curtain ? args.shift() : undefined;
  console.error(`Waiting for ${kind} helper`);
  owner = spawn(
    join(__dirname, curtain ? "mac-curtain" : "mac-virtual-display"),
    curtain ? [target, process.env.PASEO_CURTAIN_IMAGE || ""] : [],
    {
      stdio: ["pipe", "pipe", "inherit"],
    },
  );
  owner.once("error", (e) =>
    stop(kind + " helper unavailable (build it on the Mac): " + e.message),
  );
  owner.once("exit", () => stop(kind + " helper exited; stopping capture"));
  timer = setTimeout(() => stop("Timed out starting " + kind), 12000);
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
    if (curtain && target !== "main" && target !== line.trimEnd())
      return stop("Unexpected curtain display ID");
    clearTimeout(timer);
    launch(["--output", line.trimEnd()]);
  });
}
