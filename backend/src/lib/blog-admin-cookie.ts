import type { Response } from "express";
import { isProduction } from "../config/env.js";

export const BLOG_ADMIN_COOKIE = "blog_admin_session";

export function setBlogAdminCookie(res: Response, secret: string, expiresAt: Date): void {
  res.cookie(BLOG_ADMIN_COOKIE, secret, {
    httpOnly: true,
    secure: isProduction,
    sameSite: "strict",
    path: "/",
    expires: expiresAt
  });
}

export function clearBlogAdminCookie(res: Response): void {
  res.clearCookie(BLOG_ADMIN_COOKIE, {
    httpOnly: true,
    secure: isProduction,
    sameSite: "strict",
    path: "/"
  });
}
