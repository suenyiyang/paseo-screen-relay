import test from "node:test";
import assert from "node:assert/strict";
import { configSchema } from "../server/config.ts";
import { magicPacket } from "../server/wake.ts";
test("wake is locally authorized and sends only a standard fixed MAC packet", () => {
  assert.equal(configSchema.parse({}).wakeTarget, undefined);
  assert.throws(() =>
    configSchema.parse({ wakeTarget: { label: "Mac", mac: "127.0.0.1" } }),
  );
  assert.equal(
    magicPacket("01:23:45:67:89:ab").toString("hex"),
    "ff".repeat(6) + "0123456789ab".repeat(16),
  );
});
