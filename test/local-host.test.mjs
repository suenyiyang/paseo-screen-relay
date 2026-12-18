import test from "node:test";
import assert from "node:assert/strict";
import { hostVisibility, viewerDevice } from "../client/local-host.ts";

test("viewers choose independently before opening desktop streams", () => {
  assert.equal(viewerDevice.scope, "device");
  const { localHostId } = viewerDevice.schema.parse({});
  assert.equal(hostVisibility("mac-id", localHostId), "choose");
  assert.equal(hostVisibility("mac-id", "mac-id"), "local");
  assert.equal(hostVisibility("devbox-id", "mac-id"), "remote");
  for (const host of ["mac-id", "devbox-id"]) {
    assert.equal(hostVisibility(host, null), "remote");
  }
});
