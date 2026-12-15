import test from "node:test";
import assert from "node:assert/strict";
import * as contracts from "../shared/desktop.ts";

// Importing registers every declaration with the real SDK name validator.
test("shared Paseo contracts load and expose distinct wire names", () => {
  const names = Object.values(contracts).map((contract) => contract.name);
  assert.equal(contracts.wakeInfo.name, "relay.wake-info");
  assert.equal(new Set(names).size, names.length);
});
