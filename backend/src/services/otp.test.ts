import assert from "node:assert/strict";
import test from "node:test";
import { generateOtpCode } from "./otp.js";

test("generates a six-digit decimal OTP", () => {
  for (let i = 0; i < 100; i += 1) {
    const code = generateOtpCode();
    assert.match(code, /^\d{6}$/);
    assert.ok(Number(code) >= 100_000 && Number(code) <= 999_999);
  }
});
