import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { base64 } from "../client/base64.ts";
import { html } from "../client/viewer.generated.ts";
import { acknowledge, watch } from "../server/watch.ts";
import { controlPage, previewPage, watchPage } from "../client/viewer-pages.ts";
test("transport preserves all NSL1 bytes", () => {
  for (let len = 0; len < 1024; len += 7) {
    const b = Buffer.from(Array.from({ length: len }, (_, i) => i % 256));
    assert.equal(base64(b), b.toString("base64"));
  }
});
test("viewer embeds pinned upstream JS without a network script", () => {
  const js = readFileSync(
    new URL(
      "../node_modules/screen-relay/dist/viewer/viewer.js",
      import.meta.url,
    ),
    "utf8",
  );
  assert.ok(html.includes(js.replace(/<\/script/gi, "<\\/script")));
  assert.ok(!html.includes('<script src="viewer.js"'));
  assert.ok(html.includes("scope=watch&transport=ws"));
});
test("preview is inert, uses the paced presenter, and never requests control", () => {
  assert.match(previewPage, /<body inert>/);
  assert.match(previewPage, /setTimeout\(present, 200\)/);
  assert.match(previewPage, /clearTimeout\(frameHandle\)/);
  assert.match(previewPage, /function oversampled\(\) \{ return true;/);
  assert.match(previewPage, /#scope=watch&transport=ws/);
  assert.match(watchPage, /requestAnimationFrame\(present\)/);
  assert.match(controlPage, /#scope=control&transport=ws/);
});
test("preview cannot request a control lease, even with malformed client intent", async () => {
  await assert.rejects(
    watch("unused", new AbortController().signal, async () => {}, true, true),
    /read-only/,
  );
});
test("unknown leases cannot send anything to the engine", () =>
  assert.equal(acknowledge("absent", Array(20).fill(0)), false));
