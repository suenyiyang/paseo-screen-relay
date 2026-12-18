import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, rm, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readPolicy, writePolicy } from "../server/policy.ts";

const off = { allowInput: false, allowClipboard: false };
const next = { allowInput: true, allowClipboard: true };
const update = { expected: off, next };
async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), "relay-policy-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return join(dir, "config.json");
}
test("missing or locked config cannot be enabled by a client", async (t) => {
  const file = await fixture(t);
  assert.deepEqual(await readPolicy(file), { ...off, editable: false });
  await assert.rejects(writePolicy(update, file), /未授权/);
  await assert.rejects(readFile(file), { code: "ENOENT" });
  await writeFile(file, JSON.stringify({ allowUiSettings: false }));
  await assert.rejects(writePolicy(update, file), /未授权/);
});
test("patch merges current file, preserves unknown keys, rejects conflicting edits and reflects manual changes", async (t) => {
  const file = await fixture(t),
    config = {
      allowUiSettings: true,
      sessions: [{ display: ":4", extra: 1 }],
      future: { x: 1 },
    };
  await writeFile(file, JSON.stringify(config));
  const writes = await Promise.allSettled([
    writePolicy(update, file),
    writePolicy(update, file),
  ]);
  assert.deepEqual(
    writes.map((x) => x.status),
    ["fulfilled", "rejected"],
  );
  assert.match(writes[1].reason.message, /别处修改/);
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), {
    ...config,
    ...next,
  });
  await writeFile(file, JSON.stringify({ ...config, allowClipboard: true }));
  assert.deepEqual(await readPolicy(file), {
    ...off,
    allowClipboard: true,
    editable: true,
  });
  await assert.rejects(writePolicy(update, file), /别处修改/);
  for (const invalid of ["{", '{"allowUiSettings":true,"allowInput":1}']) {
    await writeFile(file, invalid);
    await assert.rejects(writePolicy(update, file));
    assert.equal(await readFile(file, "utf8"), invalid);
  }
});
