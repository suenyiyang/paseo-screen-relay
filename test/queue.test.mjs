import test from "node:test";
import assert from "node:assert/strict";
import { setImmediate as tick } from "node:timers/promises";
import { relayQueue } from "../client/relay-queue.ts";
import { encodeInput, encodeAck } from "screen-relay/protocol";
const packet = (type, x) => [
  ...encodeInput({ type, x, y: 0.5, button: 1 }, 1, 0),
];
function harness() {
  const sent = [],
    release = [],
    errors = [];
  const q = relayQueue(
    (b) => {
      sent.push(b);
      return new Promise((r) => release.push(r));
    },
    (e) => errors.push(e),
  );
  return { q, sent, release, errors };
}
test("slow input RTT: keep latest move per run, preserve edges, independently drain all video ACKs", async () => {
  const { q, sent, release } = harness(),
    m = (x) => packet("pointerMove", x),
    down = packet("buttonDown", 0.5),
    up = packet("buttonUp", 1),
    ack = (i) => [...encodeAck(1, i, 0)];
  q.enqueue(m(0));
  for (let i = 1; i <= 50; i++) q.enqueue(m(i / 100));
  q.enqueue(down);
  for (let i = 51; i <= 100; i++) q.enqueue(m(i / 100));
  q.enqueue(up);
  q.enqueue(ack(1));
  q.enqueue(ack(2));
  q.enqueue(ack(3));
  assert.deepEqual(sent, [[m(0)], [ack(1)]]);
  release[1](true);
  await tick();
  assert.deepEqual(sent[2], [ack(2), ack(3)]);
  release[0](true);
  await tick();
  assert.deepEqual(sent[3], [m(0.5), down, m(1), up]);
  q.close();
});
test("disconnect discards queued input and ignores old RPC failure", async () => {
  const { q, release, sent, errors } = harness();
  q.enqueue(packet("buttonDown", 0));
  q.enqueue(packet("buttonUp", 0));
  q.close();
  release[0](false);
  await tick();
  assert.equal(sent.length, 1);
  assert.deepEqual(errors, []);
});
