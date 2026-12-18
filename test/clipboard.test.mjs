import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { chromium } from "playwright-core";
import { controlPage, watchPage } from "../client/viewer-pages.ts";
import { engineClipboard } from "../server/clipboard.ts";
import { accessClipboard } from "../server/watch.ts";
import { configSchema } from "../server/config.ts";

test("clipboard requires opt-in and a live control lease", async () => {
  assert.equal(configSchema.parse({ allowInput: true }).allowClipboard, false);
  await assert.rejects(accessClipboard("expired"), /active/);
  await assert.rejects(accessClipboard("expired", ""), /active/);
});
test("engine clipboard uses authenticated GET/POST, including empty text, and limits UTF-8 bytes", async () => {
  const requests = [];
  const server = createServer(async (req, res) => {
    let body = "";
    req.setEncoding("utf8");
    for await (const chunk of req) body += chunk;
    requests.push([req.method, req.url, req.headers.authorization, body]);
    res.end(JSON.stringify({ text: "远程" }));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const call = (text) =>
      engineClipboard(
        `127.0.0.1:${server.address().port}`,
        "test",
        new AbortController().signal,
        text,
      );
    assert.equal(await call(), "远程");
    await call("本地\ntext");
    await call("");
    await assert.rejects(call("界".repeat(90000)), /256 KiB/);
    assert.deepEqual(requests, [
      ["GET", "/clipboard", "Bearer test", ""],
      ["POST", "/clipboard", "Bearer test", "本地\ntext"],
      ["POST", "/clipboard", "Bearer test", ""],
    ]);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

const chrome = process.env.CHROME || "/usr/bin/google-chrome";
test(
  "sandboxed viewer syncs a remote notice, uploads before replaying paste, and isolates watch mode",
  { skip: !existsSync(chrome) },
  async () => {
    const browser = await chromium.launch({ executablePath: chrome });
    try {
      const page = await browser.newPage();
      await page.route("http://localhost/test", (r) =>
        r.fulfill({ contentType: "text/html", body: "" }),
      );
      await page.goto("http://localhost/test");
      await page.setContent(`<iframe width="900" height="600" sandbox="allow-scripts"></iframe><script>
      window.ops=[]; window.keys=[];
      window.onmessage=({data,source})=>{
        if(data==='connect') source.postMessage({open:true,clipboard:true},'*');
        if(data?.clipboardOp){ window.ops.push(data); if(data.clipboardOp!=='write') source.postMessage({clipboardReply:data.id,ok:true,text:'远程'},'*'); }
        if(data?.ack?.[5]===3) window.keys.push(data.ack);
      };</script>`);
      const open = async (html) => {
        await page
          .locator("iframe")
          .evaluate(
            (el, html) =>
              (el.srcdoc = html.replace(
                "opened = true;",
                "opened = true; generation = 1; ready = true;",
              )),
            html,
          );
        const f = page.frameLocator("iframe");
        await f.locator("#screen").click();
        return f;
      };
      const f = await open(controlPage);
      // Supply synthetic OS paste data without touching the test machine's clipboard.
      await f
        .locator("#status")
        .filter({ hasText: "Waiting" })
        .waitFor({ state: "attached" });
      await f.locator("#screen").evaluate((el) => {
        el.dispatchEvent(
          new KeyboardEvent("keydown", {
            code: "KeyV",
            ctrlKey: true,
            bubbles: true,
          }),
        );
        const data = new DataTransfer();
        data.setData("text/plain", "本地");
        document.dispatchEvent(
          new ClipboardEvent("paste", { clipboardData: data }),
        );
      });
      await page.waitForFunction(() =>
        window.ops.some((x) => x.clipboardOp === "write" && x.text === "本地"),
      );
      const pasteKeys = () =>
        window.keys.filter((p) => p[23] === 25 && p[20] === 1).length;
      assert.equal(await page.evaluate(pasteKeys), 0);
      await page.evaluate(() =>
        document
          .querySelector("iframe")
          .contentWindow.postMessage(
            { clipboardReply: window.ops.at(-1).id, ok: true, text: "" },
            "*",
          ),
      );
      await page.waitForFunction(pasteKeys);
      const notice = Buffer.alloc(20);
      notice.write("NSL1");
      notice[4] = 1;
      notice[5] = 7;
      notice.writeUInt32BE(1, 8);
      await page
        .locator("iframe")
        .evaluate(
          (el, bytes) => el.contentWindow.postMessage({ bytes }, "*"),
          notice.toString("base64"),
        );
      await page.waitForFunction(() =>
        window.ops.some((x) => x.clipboardOp === "copy" && x.text === "远程"),
      );
      await f.locator("#toolbar-toggle").click();
      await f.locator('[data-action="clipboard"]').click();
      await f.getByRole("button", { name: "Show remote text" }).click();
      const field = f.getByLabel("Clipboard transfer text");
      await f.locator("textarea:focus").waitFor();
      assert.equal(await field.inputValue(), "远程");
      await field.fill("manual paste");
      await f.getByRole("button", { name: "Send entered text" }).click();
      await page.waitForFunction(() =>
        window.ops.some(
          (x) => x.clipboardOp === "write" && x.text === "manual paste",
        ),
      );
      const w = await open(watchPage);
      assert.equal(
        await w.locator('[data-action="clipboard"]').isHidden(),
        true,
      );
    } finally {
      await browser.close();
    }
  },
);
