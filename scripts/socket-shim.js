// Lexical substitutions only inside the upstream viewer bundle. No real network APIs.
const location = new URL("http://127.0.0.1/#scope=watch&transport=ws");
const fetch = async () => ({ ok: false, status: 403 });
let active;
const tell = (value) => parent.postMessage(value, "*");
class WebSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  readyState = 0;
  bufferedAmount = 0;
  constructor() {
    active = this;
    tell("connect");
  }
  send(data) {
    const a = new Uint8Array(
      data.buffer ?? data,
      data.byteOffset ?? 0,
      data.byteLength,
    );
    if (
      (a.length <= 24 && a[5] === 2) ||
      (location.hash.includes("scope=control") && a.length === 36 && a[5] === 3)
    )
      tell({ ack: Array.from(a) });
  }
  close() {
    this.readyState = 3;
    if (active === this) {
      active = null;
      tell("disconnect");
    }
  }
}
window.addEventListener("message", (e) => {
  if (e.source !== parent || !active) return;
  const m = e.data;
  if (m === "open") {
    active.readyState = 1;
    active.onopen?.({});
  } else if (m && typeof m.bytes === "string") {
    const s = atob(m.bytes),
      a = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
    active.onmessage?.({ data: a.buffer });
  }
});
