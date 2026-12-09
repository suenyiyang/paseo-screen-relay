import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { frames } from "../server/frames.ts";
import { monitors, targets } from "../server/sources.ts";
import { base64 } from "../client/player.ts";
test("enumerate all monitor geometries", () =>
  assert.deepEqual(
    monitors(
      "Monitors: 2\n 0: +*a 1920/500x1080/300+0+0 a\n 1: +b 1280/300x720/200+1920+30 b\n",
    ).map(({ name, x, y }) => [name, x, y]),
    [
      ["a", 0, 0],
      ["b", 1920, 30],
    ],
  ));
test("JPEG bridge matches Node base64 including padding", () => {
  for (let n = 1; n < 20; n++) {
    const b = Buffer.alloc(n, 253);
    assert.equal(base64(b), b.toString("base64"));
  }
});
test("reject malformed media before buffering payload", async () => {
  await assert.rejects(async () => {
    for await (const _ of frames([
      Buffer.from("Content-length: 17000000\r\n\r\n"),
    ])) {
    }
  }, /length/);
});
test("parse fragmented stream without scanning payload bytes", async () => {
  const src = Buffer.from(
    "--ffmpeg\r\nContent-length: 3\r\n\r\nfoo\r\n--ffmpeg\r\nContent-length: 3\r\n\r\nbar",
  );
  const out = [];
  for await (const b of frames(Array.from(src, (c) => Buffer.from([c]))))
    out.push(b.toString());
  assert.deepEqual(out, ["foo", "bar"]);
});
test(
  "continuous demo frames without input, capture exits on stop",
  { timeout: 10000 },
  async () => {
    const t = (await targets()).list.find((t) => t.id === "demo");
    const cp = spawn(t.cmd, t.args);
    const stopped = new Promise((resolve, reject) => {
      cp.once("error", reject);
      cp.once("close", resolve);
    });
    let n = 0,
      prev;
    try {
      for await (const b of frames(cp.stdout)) {
        assert.equal(b.readUInt16BE(0), 0xffd8);
        if (prev) assert.notDeepEqual(b, prev);
        prev = b;
        if (++n === 4) break;
      }
      assert.equal(n, 4);
    } finally {
      cp.kill("SIGKILL");
      await stopped;
    }
  },
);
