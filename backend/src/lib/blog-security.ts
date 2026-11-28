import { createHash, randomBytes } from "node:crypto";

export function generateBlogInviteCode(): string {
  return `binv_${randomBytes(32).toString("base64url")}`;
}

export function hashBlogInviteCode(code: string): string {
  return createHash("sha256").update(code).digest("hex");
}

export function blogAdminSessionSecret(): string {
  return randomBytes(32).toString("base64url");
}

export function escapeXml(value: string): string {
  return value.replace(/[<>&'"]/g, (character) => ({
    "<": "&lt;",
    ">": "&gt;",
    "&": "&amp;",
    "'": "&apos;",
    "\"": "&quot;"
  })[character]!);
}
