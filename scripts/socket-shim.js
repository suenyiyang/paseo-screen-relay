// Lexical substitutions only inside the upstream viewer bundle. No real network APIs.
const location = new URL("http://127.0.0.1/#scope=watch&transport=ws");
let onClipboardCapability;
let requestId = 0;
const pending = new Map();
const denied = { ok: false, status: 403 };
function clipboardRequest(op, text) {
  if (
    !active?.clipboard ||
    pending.size >= 8 ||
    (text !== undefined && text.length > 256 * 1024)
  )
    return Promise.reject(Error("Clipboard unavailable"));
  const id = ++requestId;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => finish(false), 7000);
    function finish(ok, result) {
      clearTimeout(timer);
      pending.delete(id);
      if (ok) resolve(result);
      else reject(Error("Clipboard unavailable"));
    }
    pending.set(id, finish);
    tell({ clipboardOp: op, id, ...(text === undefined ? {} : { text }) });
  });
}
const fetch = async (path, options) => {
  if (path !== "/clipboard") return denied;
  const write = options?.method === "POST";
  if (write && typeof options.body !== "string") return denied;
  const text = await clipboardRequest(
    write ? "write" : "read",
    write ? options.body : undefined,
  );
  return { ok: true, json: async () => ({ text }) };
};
// HtmlFrame's opaque origin cannot reliably write the OS clipboard. Route
// writes through Paseo; ordinary paste events still provide local text.
const { clipboard: deviceClipboard } = window.navigator;
const viewerClipboard = {
  writeText: (text) => clipboardRequest("copy", text),
  readText: () =>
    deviceClipboard?.readText?.() ?? Promise.reject(Error("Paste manually")),
};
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
      for (const finish of pending.values()) finish(false);
      onClipboardCapability?.(false);
      active = null;
      tell("disconnect");
    }
  }
}
window.addEventListener("message", (e) => {
  if (e.source !== parent || !active) return;
  const m = e.data;
  if (m === "open" || m?.open === true) {
    active.clipboard =
      location.hash.includes("scope=control") && m.clipboard === true;
    onClipboardCapability?.(active.clipboard);
    active.readyState = 1;
    active.onopen?.({});
  } else if (m && typeof m.clipboardReply === "number") {
    pending.get(m.clipboardReply)?.(m.ok === true, m.text);
  } else if (m && typeof m.bytes === "string") {
    const s = atob(m.bytes),
      a = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
    active.onmessage?.({ data: a.buffer });
  }
});
