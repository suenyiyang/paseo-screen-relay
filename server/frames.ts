// FFmpeg mpjpeg framing: use Content-length, not JPEG marker scanning.
export async function* frames(input: AsyncIterable<Buffer>) {
  let buf = Buffer.alloc(0),
    size = 0;
  for await (const chunk of input) {
    buf = Buffer.concat([buf, chunk]);
    while (true) {
      if (!size) {
        const cut = buf.indexOf("\r\n\r\n");
        if (cut < 0) {
          if (buf.length > 512) throw Error("Invalid media header");
          break;
        }
        const m = /Content-length: (\d+)/i.exec(buf.toString("ascii", 0, cut));
        size = Number(m?.[1]);
        if (!Number.isSafeInteger(size) || size < 2 || size > 1500000)
          throw Error("Invalid frame length");
        buf = buf.subarray(cut + 4);
      }
      if (buf.length < size) break;
      yield buf.subarray(0, size);
      buf = buf.subarray(size);
      size = 0;
    }
  }
  if (size) throw Error("Truncated video frame");
}
