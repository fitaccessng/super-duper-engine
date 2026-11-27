import type { Request, Response, NextFunction, RequestHandler } from "express";
import { prisma } from "../lib/prisma.js";
import { hashSessionSecret } from "../lib/ids.js";
import { SESSION_COOKIE } from "../lib/session-cookie.js";
import { HttpError } from "../lib/http.js";

declare global {
  namespace Express {
    interface Request {
      auth?: { userId: string; accountId: string; sessionId: string };
    }
  }
}

export function createAuthenticator(
  database: typeof prisma = prisma,
  hashSecret: typeof hashSessionSecret = hashSessionSecret
): RequestHandler {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    const secret = req.cookies?.[SESSION_COOKIE];
    if (typeof secret !== "string" || secret.length < 32 || secret.length > 128) {
      next(new HttpError(401, "Authentication required."));
      return;
    }
    const session = await database.session.findUnique({
      where: { secretHash: hashSecret(secret) },
      select: {
        id: true,
        expiresAt: true,
        revokedAt: true,
        user: { select: { id: true, userId: true, active: true } }
      }
    });
    if (!session || session.revokedAt || session.expiresAt <= new Date() || !session.user.active) {
      next(new HttpError(401, "Authentication required."));
      return;
    }
    req.auth = { userId: session.user.userId, accountId: session.user.id, sessionId: session.id };
    next();
  };
}

export const authenticate = createAuthenticator();
