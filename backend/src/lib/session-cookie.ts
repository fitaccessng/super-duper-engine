import type { Response } from "express";
import { env, isProduction } from "../config/env.js";
import { sessionExpiry } from "./session-lifetime.js";

export const SESSION_COOKIE = "auth_session";

export function setSessionCookie(res: Response, secret: string, expiresAt: Date): void {
  res.cookie(SESSION_COOKIE, secret, {
    httpOnly: true,
    secure: isProduction,
    sameSite: "strict",
    path: "/",
    expires: expiresAt
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE, {
    httpOnly: true,
    secure: isProduction,
    sameSite: "strict",
    path: "/"
  });
}

export function sessionExpiresAt(rememberMe: boolean, now = new Date()): Date {
  return sessionExpiry(now, rememberMe, env.SESSION_TTL_HOURS, env.REMEMBER_SESSION_TTL_DAYS);
}
