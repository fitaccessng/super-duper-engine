import { randomInt } from "node:crypto";
import argon2 from "argon2";

export function generateOtpCode(): string {
  return String(randomInt(100_000, 1_000_000));
}

export async function hashOtp(code: string): Promise<string> {
  return argon2.hash(code, {
    type: argon2.argon2id,
    memoryCost: 19_456,
    timeCost: 2,
    parallelism: 1
  });
}

export async function verifyOtpHash(hash: string, code: string): Promise<boolean> {
  return argon2.verify(hash, code);
}
