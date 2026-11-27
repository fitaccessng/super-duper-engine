import assert from "node:assert/strict";
import test from "node:test";
import { sessionExpiry } from "./session-lifetime.js";

test("remember-me chooses a bounded longer session without changing the short default", () => {
  const now = new Date("2026-01-01T00:00:00.000Z");
  assert.equal(sessionExpiry(now, false, 12, 30).toISOString(), "2026-01-01T12:00:00.000Z");
  assert.equal(sessionExpiry(now, true, 12, 30).toISOString(), "2026-01-31T00:00:00.000Z");
});
