import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  mkdtemp,
  copyFile,
  writeFile,
  readFile,
  rm,
  access,
} from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { configSchema } from "../server/config.ts";
import { watch } from "../server/watch.ts";

test("virtual-only approval does not share the main screen or permit input", () => {
  assert.equal(configSchema.parse({}).macVirtualDisplay, false);
  const c = configSchema.parse({ macVirtualDisplay: true });
  assert.equal(c.shareDesktop, false);
  assert.equal(c.allowInput, false);
});
test("even a direct virtual preview request is refused before provisioning", async () => {
  await assert.rejects(
    watch(
      "mac-virtual",
      new AbortController().signal,
      async () => {},
      false,
      true,
    ),
    /do not offer previews/,
  );
});

test("curtains require local opt-in and default to lock after control only", () => {
  for (const key of ["windowsCurtain", "macCurtain"]) {
    assert.equal(configSchema.parse({})[key], undefined);
    const policy = configSchema.parse({ [key]: {} });
    assert.equal(policy[key].lockAfterControl, true);
    assert.equal(policy.allowInput, false);
    assert.equal(
      configSchema.parse({ [key]: { lockAfterControl: false } })[key]
        .lockAfterControl,
      false,
    );
  }
});

for (const curtain of [false, true])
  for (const scenario of [
    "invalid",
    "missing",
    "owner lost",
    "disconnect",
    ...(curtain ? ["control disconnect", "lock failed"] : []),
  ]) {
    test(
      `guardian (${curtain ? "curtain" : "virtual"}): ${scenario}`,
      { skip: process.platform === "win32", timeout: 10000 },
      async (t) => {
        const dir = await mkdtemp(join(tmpdir(), "virtual-test-"));
        t.after(() => rm(dir, { recursive: true, force: true }));
        await copyFile(
          new URL("../scripts/engine-guardian.cjs", import.meta.url),
          join(dir, "guardian.cjs"),
        );
        const script = async (name, body) =>
          writeFile(join(dir, name), "#!/usr/bin/env node\n" + body, {
            mode: 0o700,
          });
        if (scenario !== "missing")
          await script(
            curtain ? "mac-curtain" : "mac-virtual-display",
            `if(process.argv[2]==='--lock'){ const fs=require('node:fs'); process.kill(Number(fs.readFileSync('owner')),0); try {process.kill(JSON.parse(fs.readFileSync('started'))[0],0);process.exit(3)} catch {} fs.writeFileSync('locked','yes');process.exit(${scenario === "lock failed" ? 1 : 0}) }require('node:fs').writeFileSync('owner',String(process.pid)); console.log(${scenario === "invalid" ? "'0'" : "'4294967000'"}); process.stdin.resume();`,
          );
        await script(
          curtain ? "mac-curtain-engine" : "engine",
          `${curtain ? "if (process.env.PASEO_CURTAIN_PID !== require('node:fs').readFileSync('owner','utf8')) process.exit(1);" : ""}require('node:fs').writeFileSync('started',JSON.stringify([process.pid,...process.argv.slice(2)])); setInterval(()=>{},5000);`,
        );
        const guardian = spawn(
          process.execPath,
          [
            "guardian.cjs",
            join(dir, "engine"),
            ...(curtain ? ["--paseo-curtain", "main"] : ["--paseo-virtual"]),
            "--backend",
            "macos",
          ],
          { cwd: dir, stdio: ["pipe", "ignore", "pipe"] },
        );
        const exited = once(guardian, "exit");
        t.after(() => guardian.stdin.destroy());
        if (scenario === "missing" || scenario === "invalid") {
          assert.notEqual((await exited)[0], 0);
          await assert.rejects(access(join(dir, "started")), {
            code: "ENOENT",
          });
          return;
        }
        let started;
        for (let i = 0; i < 150 && !started; i++) {
          try {
            started = JSON.parse(await readFile(join(dir, "started"), "utf8"));
          } catch {
            await delay(20);
          }
        }
        assert.ok(started, "engine started");
        const [pid, ...args] = started;
        assert.deepEqual(args, [
          "--backend",
          "macos",
          "--output",
          "4294967000",
        ]);
        const owner = Number(await readFile(join(dir, "owner"), "utf8"));
        if (scenario === "control disconnect" || scenario === "lock failed")
          guardian.stdin.end("C");
        else if (scenario === "disconnect") guardian.stdin.end();
        else process.kill(owner, "SIGTERM");
        if (scenario === "lock failed") {
          for (let i = 0; i < 150; i++) {
            if (
              await access(join(dir, "locked")).then(
                () => true,
                () => false,
              )
            )
              break;
            await delay(20);
          }
          assert.equal(await readFile(join(dir, "locked"), "utf8"), "yes");
          process.kill(owner, 0); // Curtain remains until local intervention.
          process.kill(owner, "SIGTERM");
        }
        assert.equal(
          (await exited)[0],
          scenario.endsWith("disconnect") ? 0 : 1,
        );
        if (scenario === "control disconnect" || scenario === "lock failed")
          assert.equal(await readFile(join(dir, "locked"), "utf8"), "yes");
        else
          await assert.rejects(access(join(dir, "locked")), { code: "ENOENT" });
        assert.throws(() => process.kill(pid, 0), { code: "ESRCH" });
        assert.throws(() => process.kill(owner, 0), { code: "ESRCH" });
      },
    );
  }
