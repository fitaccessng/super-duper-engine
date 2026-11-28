import { randomBytes, createHmac } from "node:crypto";
import { env } from "../config/env.js";

export function opaqueId(): string {
  return randomBytes(32).toString("base64url");
}

export function sessionSecret(): string {
  return randomBytes(32).toString("base64url");
}

export function loginSessionSecret(loginRequestId: string): string {
  return createHmac("sha256", env.APP_SECRET)
    .update("telegram-only-login-session:")
    .update(loginRequestId)
    .digest("base64url");
}

export function hashSessionSecret(secret: string): string {
  return createHmac("sha256", env.APP_SECRET).update(secret).digest("hex");
}
