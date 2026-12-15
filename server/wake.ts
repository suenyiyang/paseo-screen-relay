import { createSocket } from "node:dgram";
import { readFile } from "node:fs/promises";
import { configFile, configSchema } from "./config.ts";
export async function target() {
  try {
    return configSchema.parse(JSON.parse(await readFile(configFile, "utf8")))
      .wakeTarget;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw e;
  }
}
export function magicPacket(mac: string) {
  const bytes = Buffer.from(mac.replaceAll(":", ""), "hex");
  return Buffer.concat([Buffer.alloc(6, 255), ...Array(16).fill(bytes)]);
}
let last = 0;
export async function wakeHost() {
  const t = await target();
  if (!t) throw Error("LAN wake not authorized on this host");
  if (Date.now() - last < 5000)
    throw Error("Wait 5 seconds before retrying wake");
  last = Date.now();
  const socket = createSocket("udp4");
  try {
    await new Promise<void>((ok, fail) => {
      socket.once("error", fail);
      socket.bind(0, () => {
        try {
          socket.setBroadcast(true);
          socket.send(magicPacket(t.mac), 9, "255.255.255.255", (e) =>
            e ? fail(e) : ok(),
          );
        } catch (e) {
          fail(e);
        }
      });
    });
  } finally {
    socket.close();
  }
  return true;
}
