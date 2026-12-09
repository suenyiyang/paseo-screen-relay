import type { PluginServerContext } from "@getpaseo/plugin/server";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { catalog, gesture, live } from "./shared/desktop";
import { targets } from "./server/sources";
import { frames } from "./server/frames";
export default function contribute(server: PluginServerContext) {
  const leases = new Map<string, { id: string; busy: boolean }>();
  let streams = 0;
  server.handle(catalog, async () => {
    const { list, warnings } = await targets();
    return {
      sources: list.map(({ id, label, control }) => ({ id, label, control })),
      warnings,
    };
  });
  server.handle(gesture, async ({ lease, x, y, endX, endY }) => {
    const l = leases.get(lease);
    if (!l || l.busy) throw Error("No active control session");
    l.busy = true;
    try {
      const t = (await targets()).list.find((v) => v.id === l.id);
      if (!t?.control || !t.click || !leases.has(lease))
        throw Error("Display or permissions changed");
      await t.click(x, y, endX, endY);
      return true;
    } finally {
      l.busy = false;
    }
  });
  server.handle(live, async ({ id }, { push, signal }) => {
    const t = (await targets()).list.find((v) => v.id === id);
    if (!t) throw Error("Display unavailable");
    if (signal.aborted) return;
    if (streams >= 4) throw Error("Four live views already open");
    const child = spawn(t.cmd, t.args, {
      env: t.env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    streams++;
    const exit = new Promise<string>((resolve) => {
      child.once("error", (e) => resolve(e.message));
      child.once("close", (n) => resolve("capture exit " + n));
    });
    let diagnostic = "";
    child.stderr.on("data", (b) => {
      diagnostic = (diagnostic + String(b)).slice(-400);
    });
    const lease = randomUUID();
    const stop = () => {
      leases.delete(lease);
      child.kill("SIGKILL");
    };
    signal.addEventListener("abort", stop, { once: true });
    try {
      if (t.control) {
        leases.set(lease, { id, busy: false });
        await push({ lease });
      }
      let pending: Promise<void> | null = null;
      let failed: unknown;
      for await (const frame of frames(child.stdout)) {
        if (signal.aborted) break;
        if (failed) throw failed;
        if (pending) continue;
        pending = push(new Uint8Array(frame))
          .catch((e) => {
            failed = e;
            stop();
          })
          .finally(() => {
            pending = null;
          });
      }
      await pending;
      if (failed) throw failed;
      if (!signal.aborted) throw Error((await exit) + ": " + diagnostic);
    } finally {
      stop();
      streams--;
      signal.removeEventListener("abort", stop);
    }
  });
  return () => {
    leases.clear();
  };
}
