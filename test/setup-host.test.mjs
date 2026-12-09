import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { checkX11, plan, save } from "../scripts/setup-host.mjs";

test("Linux approves only the local X11 display; rerunning preserves host policy and other sessions", () => {
  const original = {
    sessions: [{ display: ":1" }],
    allowInput: false,
    extra: "keep",
  };
  const env = {
    DISPLAY: ":3.0",
    XAUTHORITY: resolve("/run/user/1000/session.auth"),
  };
  const { next } = plan(original, "linux", env, "/home/me");
  assert.deepEqual(next, {
    ...original,
    sessions: [
      ...original.sessions,
      { display: ":3.0", authority: env.XAUTHORITY },
    ],
  });
  assert.deepEqual(plan(next, "linux", env, "/home/me").next, next);
  for (const env of [
    {},
    { DISPLAY: "localhost:10" },
    { DISPLAY: ":0", XDG_SESSION_TYPE: "wayland" },
    { DISPLAY: ":0", WAYLAND_DISPLAY: "wayland-0" },
  ])
    assert.throws(() => plan(original, "linux", env, "/home/me"), /X11/);
});

test(
  "X11 preflight explains missing authority, missing probe, and unreachable desktop",
  { skip: process.platform !== "linux" },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), "relay-preflight-"));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const env = { DISPLAY: ":37", XAUTHORITY: join(dir, "auth"), PATH: dir };
    await assert.rejects(checkX11(env), /Cannot read.*authority/);
    await writeFile(env.XAUTHORITY, "");
    await assert.rejects(checkX11(env), /xdpyinfo diagnostic tool is missing/);
    const probe = join(dir, "xdpyinfo");
    await writeFile(probe, "#!/bin/sh\nexit 1\n", { mode: 0o700 });
    await assert.rejects(checkX11(env), /Cannot connect to X11 display :37/);
    await writeFile(probe, "#!/bin/sh\nexit 0\n");
    await checkX11(env);
  },
);

test("macOS and Windows default to view only and respect explicit outputs/control", () => {
  for (const platform of ["darwin", "win32"]) {
    assert.deepEqual(plan({}, platform, {}, "").next, { shareDesktop: true });
    const policy = { allowInput: true, outputs: ["123"], shareDesktop: false };
    const p = plan(policy, platform, {}, "");
    assert.deepEqual(p.next, { ...policy, shareDesktop: true });
    assert.deepEqual(p.outputs, ["123"]);
  }
  assert.throws(() => plan({ allowInput: "false" }, "win32", {}, ""));
});

test("save rejects stale/unparseable configuration without overwriting it", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "relay-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, "host.json");
  await save(file, null, { shareDesktop: true });
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), {
    shareDesktop: true,
  });
  await writeFile(file, "broken");
  await assert.rejects(save(file, null, {}), /changed/);
  await assert.rejects(save(file, "broken", {}));
  assert.equal(await readFile(file, "utf8"), "broken");
});

test("wizard cannot be run unattended", () => {
  const r = spawnSync(
    process.execPath,
    [fileURLToPath(new URL("../scripts/setup-host.mjs", import.meta.url))],
    { input: "y\ny\n", encoding: "utf8" },
  );
  assert.equal(r.status, 1);
  assert.match(r.stderr, /desktop user/);
});
