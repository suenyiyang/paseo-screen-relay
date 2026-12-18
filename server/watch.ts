import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { randomUUID, randomBytes } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { host, assets } from "./host.ts";
import { engineClipboard } from "./clipboard.ts";
const peers = new Map<
  string,
  {
    ws: WebSocket;
    control: boolean;
    clipboard?: (text?: string) => Promise<string>;
  }
>();
export async function accessClipboard(lease: string, text?: string) {
  const peer = peers.get(lease);
  if (!peer?.control || !peer.clipboard || peer.ws.readyState !== 1)
    throw Error("Clipboard requires an active clipboard-enabled control lease");
  return peer.clipboard(text);
}
const controllers = new Set<string>();
let count = 0;
let managedBusy = false;
export function acknowledge(lease: string, packet: number[]) {
  const peer = peers.get(lease),
    ws = peer?.ws,
    a = Uint8Array.from(packet),
    v = new DataView(a.buffer);
  if (
    !ws ||
    ws.readyState !== 1 ||
    !(
      (a[5] === 2 && [20, 24].includes(a.length)) ||
      (peer?.control && a.length === 36 && a[5] === 3 && v.getUint32(12) === 0)
    ) ||
    v.getUint32(0) !== 0x4e534c31 ||
    a[4] !== 1 ||
    v.getUint16(6) !== 0 ||
    v.getUint32(16) !== a.length - 20
  )
    return false;
  ws.send(a);
  return true;
}
async function port() {
  const s = createServer();
  return new Promise<number>((resolve, reject) => {
    s.once("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const a = s.address();
      s.close((e) => (e ? reject(e) : resolve((a as { port: number }).port)));
    });
  });
}
export async function watch(
  id: string,
  signal: AbortSignal,
  push: (
    v: Uint8Array | { lease: string; clipboard?: boolean },
  ) => Promise<void>,
  control = false,
  preview = false,
) {
  if (preview && control) throw Error("Previews are read-only");
  const virtual = id === "mac-virtual";
  const managed = virtual || id.startsWith("curtain-");
  if (managed && preview) throw Error("Virtual desktops do not offer previews");
  const { engine, sources, allowInput, allowClipboard } = await host();
  const s = sources.find((s) => s.id === id);
  if (!s) throw Error("Display not shared");
  // Background previews must not occupy the last interactive slot. Wait for
  // retiring streams when the user changes page or switches layouts.
  while (preview && !signal.aborted && count >= 3) {
    await delay(250);
  }
  if (signal.aborted) return;
  if (count >= 4) throw Error("Too many active viewers");
  if (control && !allowInput) throw Error("Host does not allow remote input");
  if (control && controllers.has(id))
    throw Error(
      "Another viewer controls this display. Stop that session first.",
    );
  if (managed && managedBusy) throw Error("Managed desktop already in use");
  if (managed) managedBusy = true;
  if (control) controllers.add(id);
  count++;
  const lease = randomUUID();
  let dir = "",
    child: ReturnType<typeof spawn> | undefined,
    ws: WebSocket | undefined;
  let guardianClosed: Promise<void> | undefined;
  let ended = false,
    reason = "";
  const clipboardLife = new AbortController();
  const stop = () => {
    ended = true;
    clipboardLife.abort();
    peers.delete(lease);
    if (ws && ws.readyState < 2) ws.close();
    child?.stdin?.end();
  };
  signal.addEventListener("abort", stop, { once: true });
  try {
    dir = await mkdtemp(join(tmpdir(), "paseo-screen-relay-"));
    const token = randomBytes(32).toString("hex"),
      file = join(dir, "token");
    await writeFile(file, token, { mode: 0o600 });
    const p = await port(),
      url = "127.0.0.1:" + p;
    if (ended) return;
    child = spawn(
      process.execPath,
      [
        join(assets, "engine-guardian.cjs"),
        engine,
        ...s.extra,
        "--backend",
        s.backend,
        "--bind",
        "127.0.0.1",
        "--port",
        String(p),
        "--viewer-dir",
        assets,
        "--fps",
        preview ? "10" : "30", // Screen Relay 0.2.0 accepts 10–240 fps.
        ...(preview
          ? [
              "--bitrate-min",
              "250000",
              "--bitrate-start",
              "500000",
              "--bitrate-max",
              "1000000",
            ]
          : []),
        "--mic",
        "off",
        "--audio-output",
        "off",
        "--token-file",
        file,
      ],
      {
        env: control ? s.env : { ...s.env, PASEO_LOCK_AFTER_CONTROL: "0" },
        cwd: dirname(engine),
        stdio: ["pipe", "ignore", "pipe"],
        windowsHide: true,
      },
    );
    if (managed)
      guardianClosed = new Promise((resolve) =>
        child!.once("close", () => resolve()),
      );
    child.stdin?.on("error", () => stop());
    child.stderr?.on("data", (b) => {
      reason = (reason + String(b)).slice(-360);
    });
    child.on("error", (e) => {
      reason = e.message;
      stop();
    });
    // 'close' follows the final stderr data; 'exit' can precede it.
    child.on("close", (code, sig) => {
      if (!reason.trim()) reason = `Guardian exited (${sig || `code ${code}`})`;
      stop();
    });
    let hasClipboard = false;
    let up = false,
      lastProbe = "no response";
    // Managed startup is sequential: helper readiness (up to 12s), then
    // native permission checks / ScreenCaptureKit startup, then the listener.
    const budget = managed ? 45000 : 15000;
    const deadline = Date.now() + budget;
    while (!ended && Date.now() < deadline) {
      try {
        const r = await fetch("http://" + url + "/capabilities", {
          redirect: "error",
          headers: { Authorization: "Bearer " + token },
          signal: (
            AbortSignal as unknown as { timeout(ms: number): AbortSignal }
          ).timeout(500),
        });
        lastProbe = `HTTP ${r.status}`;
        if (r.ok) {
          hasClipboard = control && allowClipboard && (await r.json()).clipboard === true;
          up = true;
          break;
        }
      } catch (e) {
        lastProbe =
          (e as { cause?: { code?: string } }).cause?.code || "no response";
      }
      await delay(100);
    }
    if (signal.aborted) return;
    if (!up || ended) {
      const detail = [
        ended ? "launcher stopped" : `timeout after ${budget / 1000}s`,
        lastProbe,
        reason.trim(),
      ]
        .filter(Boolean)
        .join("; ");
      throw Error("Screen Relay did not start: " + detail);
    }
    const socket = new WebSocket(
      "ws://" +
        url +
        (hasClipboard
          ? "/stream?clipboard=1"
          : control
            ? "/stream"
            : "/stream?view=1"),
      ["nsl1", "bearer." + token],
    );
    ws = socket;
    socket.binaryType = "arraybuffer";
    let chain = Promise.resolve(),
      bytes = 0;
    await new Promise<void>((resolve, reject) => {
      socket.onopen = () => {
        if (ended) return;
        if (
          control &&
          id.startsWith("curtain-") &&
          s.env.PASEO_LOCK_AFTER_CONTROL === "1"
        )
          child?.stdin?.write("C");
        peers.set(lease, {
          ws: socket,
          control,
          clipboard: hasClipboard
            ? (text) => engineClipboard(url, token, clipboardLife.signal, text)
            : undefined,
        });
        chain = push({ lease, clipboard: hasClipboard }).catch(reject);
      };
      socket.onmessage = (e) => {
        const data = new Uint8Array(e.data as ArrayBuffer);
        bytes += data.length;
        if (bytes > 8 * 1024 * 1024 || data.length > 2800000) {
          reject(Error("Viewer bridge capacity exceeded"));
          return;
        }
        chain = chain
          .then(() => push(data))
          .then(() => {
            bytes -= data.length;
          })
          .catch(reject);
      };
      socket.onerror = () => reject(Error("Screen Relay connection failed"));
      socket.onclose = (e) =>
        signal.aborted
          ? resolve()
          : reject(
              Error(
                "Screen Relay closed: " + e.code + " " + (reason || e.reason),
              ),
            );
    });
  } finally {
    stop();
    signal.removeEventListener("abort", stop);
    if (managed) {
      await guardianClosed;
      managedBusy = false;
    }
    if (control) controllers.delete(id);
    count--;
    if (dir) await rm(dir, { recursive: true, force: true });
  }
}
