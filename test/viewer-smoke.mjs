// Explicit local acceptance test: only watches an already-shared display. No screenshots saved.
import { chromium } from "playwright-core";
import { createServer } from "node:http";
import assert from "node:assert/strict";
import { watch, acknowledge } from "../server/watch.ts";
import { html } from "../client/viewer.generated.ts";
const id = process.argv[2];
if (!id) throw Error("Pass the id of an authorized shared display");
const server = createServer((_, r) => {
  r.writeHead(200, { "Content-Type": "text/html" });
  r.end('<iframe sandbox="allow-scripts"></iframe>');
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const ac = new AbortController();
let browser,
  watching,
  lease,
  acks = 0,
  errors = [];
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROME || "/usr/bin/google-chrome",
    headless: true,
  });
  const page = await browser.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  await page.exposeFunction("bridge", (m) => {
    if (m === "connect" && !watching) {
      watching = watch(id, ac.signal, async (v) => {
        if (v.lease) lease = v.lease;
        const data = v.lease
          ? "open"
          : { bytes: Buffer.from(v).toString("base64") };
        await page.evaluate(
          (m) =>
            document.querySelector("iframe").contentWindow.postMessage(m, "*"),
          data,
        );
      }).catch((e) => errors.push(e.message));
    } else if (m?.ack) {
      if (acknowledge(lease, m.ack)) acks++;
    }
  });
  await page.goto("http://127.0.0.1:" + server.address().port);
  await page.evaluate((html) => {
    window.onmessage = (e) => {
      if (e.source === document.querySelector("iframe").contentWindow)
        window.bridge(e.data);
    };
    document.querySelector("iframe").srcdoc = html;
  }, html);
  for (let i = 0; i < 100 && !acks && !errors.length; i++)
    await new Promise((r) => setTimeout(r, 100));
  console.log(
    "viewer status:",
    await page.frameLocator("iframe").locator("#status").textContent(),
    "ACKs:",
    acks,
    "errors:",
    errors,
  );
  assert.ok(acks > 0 && !errors.length);
} finally {
  ac.abort();
  await watching;
  await browser?.close();
  server.close();
}
