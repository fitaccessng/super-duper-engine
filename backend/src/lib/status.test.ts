import assert from "node:assert/strict";
import test from "node:test";
import { publicStatus } from "./status.js";

test("maps persisted approval states to the documented API values", () => {
  assert.equal(publicStatus("PENDING"), "pending");
  assert.equal(publicStatus("APPROVED"), "approved");
  assert.equal(publicStatus("REJECTED"), "rejected");
  assert.equal(publicStatus("EXPIRED"), "expired");
  assert.equal(publicStatus("CANCELLED"), "cancelled");
});
