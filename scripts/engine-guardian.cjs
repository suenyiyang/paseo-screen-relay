// The plugin process owns stdin. Even a crashed plugin closes that pipe.
const { spawn } = require("node:child_process");
const [engine, ...args] = process.argv.slice(2);
const child = spawn(engine, args, {
  stdio: ["ignore", "ignore", "inherit"],
  windowsHide: true,
});
function stop() {
  child.kill("SIGKILL");
}
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
process.stdin.on("end", stop);
process.stdin.resume();
child.on("error", (e) => {
  console.error(e.message);
  process.exit(1);
});
child.on("exit", (code) => process.exit(code ?? 1));
