// The address and bearer are created by watch(), never supplied by a viewer.
export async function engineClipboard(
  address: string,
  token: string,
  life: AbortSignal,
  text?: string,
) {
  const limit = 256 * 1024;
  if (text !== undefined && Buffer.byteLength(text) > limit)
    throw Error("Clipboard exceeds 256 KiB");
  // React Native's ambient AbortSignal declaration omits Node's static methods.
  const signals = AbortSignal as unknown as {
    any(values: AbortSignal[]): AbortSignal;
    timeout(ms: number): AbortSignal;
  };
  const response = await fetch(`http://${address}/clipboard`, {
    method: text === undefined ? "GET" : "POST",
    redirect: "error",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "text/plain;charset=utf-8",
    },
    body: text,
    signal: signals.any([life, signals.timeout(5000)]),
  });
  if (!response.ok)
    throw Error(`Clipboard unavailable (HTTP ${response.status})`);
  const data = await response.json();
  if (text !== undefined) return "";
  if (typeof data.text !== "string" || Buffer.byteLength(data.text) > limit)
    throw Error("Invalid clipboard response");
  return data.text;
}
