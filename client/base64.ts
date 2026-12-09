export function base64(b: Uint8Array) {
  const chars =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let out = "";
  for (let i = 0; i < b.length; i += 3) {
    const v = (b[i] << 16) | ((b[i + 1] || 0) << 8) | (b[i + 2] || 0);
    out +=
      chars[v >>> 18] +
      chars[(v >>> 12) & 63] +
      (i + 1 < b.length ? chars[(v >>> 6) & 63] : "=") +
      (i + 2 < b.length ? chars[v & 63] : "=");
  }
  return out;
}
