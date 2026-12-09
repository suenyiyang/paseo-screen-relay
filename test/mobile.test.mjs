import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { chromium } from "playwright-core";
import { controlPage, watchPage, previewPage } from "../client/viewer-pages.ts";

// Synthetic mobile Chrome acceptance test: no capture host, display or network.
const chrome = process.env.CHROME || "/usr/bin/google-chrome";
test(
  "mobile gestures and composed text use the normal control transport",
  { skip: !existsSync(chrome) },
  async () => {
    const browser = await chromium.launch({ executablePath: chrome });
    try {
      const page = await browser.newPage({
        hasTouch: true,
        isMobile: true,
        viewport: { width: 390, height: 700 },
      });
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      const cdp = await page.context().newCDPSession(page);
      const touch = (type, ...points) =>
        cdp.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: points.map(([x, y], id) => ({ x, y, id })),
        });
      const tap = async (x, y) => {
        await touch("touchStart", [x, y]);
        await touch("touchEnd");
      };
      async function open(html) {
        await page.route(
          "http://localhost/mobile",
          (r) =>
            r.fulfill({
              contentType: "text/html",
              body: html.replace(
                "opened = true;",
                "opened = true; generation = 1; ready = true;",
              ),
            }),
          { times: 1 },
        );
        await page.goto("http://localhost/mobile");
      }
      await page.addInitScript(() => {
        window.records = [];
        window.addEventListener("message", ({ data }) => {
          if (data === "connect") window.postMessage("open", "*");
          if (data?.ack?.[5] === 3) window.records.push(data.ack);
        });
      });
      const drain = async () => {
        await page.evaluate(() => new Promise(requestAnimationFrame));
        return page.evaluate(() =>
          window.records.splice(0).map((p) => {
            const v = new DataView(Uint8Array.from(p).buffer);
            return {
              type: p[20],
              value: v.getInt32(24),
              x: v.getUint16(28),
              y: v.getUint16(30),
              buttons: v.getUint16(32),
            };
          }),
        );
      };
      await open(controlPage);
      await page.waitForFunction(() =>
        document.querySelector("#status").textContent.includes("Waiting"),
      );
      await tap(75, 320);
      assert.deepEqual(
        (await drain()).map((r) => [r.type, r.buttons]),
        [
          [4, 1],
          [5, 0],
        ],
      );
      await touch("touchStart", [75, 320]);
      await touch("touchMove", [115, 340]);
      await touch("touchCancel");
      assert.deepEqual(
        (await drain()).map((p) => [p.type, p.buttons]),
        [
          [4, 1],
          [3, 1],
          [5, 0],
        ],
      );
      await page.locator("#mobile-mode").tap();
      await drain(); // canvas blur may send releaseAll
      await touch("touchStart", [200, 345]);
      await touch("touchMove", [239, 345]);
      await touch("touchEnd");
      const moves = await drain();
      assert.equal(moves.filter((p) => p.type === 3).length, 1);
      assert.ok(!moves.some((p) => p.type === 4));
      await tap(300, 350);
      const click = (await drain()).find((p) => p.type === 4);
      assert.equal(click.x, moves.find((p) => p.type === 3).x);
      await touch("touchStart", [140, 360], [220, 360]);
      await touch("touchMove", [140, 305], [220, 305]);
      await touch("touchEnd");
      assert.deepEqual(
        (await drain()).map((p) => [p.type, p.value]),
        [[6, 120]],
      );
      const pinch = async () => {
        await touch("touchStart", [145, 350], [245, 350]);
        await touch("touchMove", [95, 350], [295, 350]);
        await touch("touchEnd");
      };
      await pinch();
      assert.equal((await page.locator("#screen").boundingBox()).width, 780);
      assert.deepEqual(await drain(), []);
      await page.locator("#mobile-fit").tap();
      assert.equal((await page.locator("#screen").boundingBox()).width, 390);
      await page.locator("#mobile-keyboard").tap();
      assert.ok(
        await page
          .locator("#mobile-compose input")
          .evaluate((e) => e === document.activeElement),
      );
      await page.locator("#mobile-compose input").fill("中😀");
      await page.getByText("Send text", { exact: true }).tap();
      assert.deepEqual(
        (await drain()).filter((p) => p.type === 8).map((p) => p.value),
        [0x4e2d, 0x1f600],
      );
      await open(watchPage);
      await pinch();
      assert.equal((await page.locator("#screen").boundingBox()).width, 780);
      assert.ok(await page.locator("#mobile-keyboard").isHidden());
      assert.deepEqual(await drain(), []);
      assert.ok(!previewPage.includes("installMobileViewer"));
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  },
);
