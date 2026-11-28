import type { Request, Response, NextFunction, RequestHandler } from "express";
import { prisma } from "../lib/prisma.js";
import { hashSessionSecret } from "../lib/ids.js";
import { BLOG_ADMIN_COOKIE } from "../lib/blog-admin-cookie.js";
import { HttpError } from "../lib/http.js";

declare global {
  namespace Express {
    interface Request {
      blogAdminAuth?: {
        adminId: string;
        email: string;
        displayName: string;
        sessionId: string;
      };
    }
  }
}

export function createBlogAdminAuthenticator(
  database: typeof prisma = prisma,
  hashSecret: typeof hashSessionSecret = hashSessionSecret
): RequestHandler {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    const secret = req.cookies?.[BLOG_ADMIN_COOKIE];
    if (typeof secret !== "string" || secret.length < 32 || secret.length > 128) {
      next(new HttpError(401, "Authentication required."));
      return;
    }
    const session = await database.blogAdminSession.findUnique({
      where: { secretHash: hashSecret(secret) },
      select: {
        id: true,
        expiresAt: true,
        revokedAt: true,
        admin: { select: { id: true, email: true, displayName: true } }
      }
    });
    if (!session || session.revokedAt || session.expiresAt <= new Date()) {
      next(new HttpError(401, "Authentication required."));
      return;
    }
    req.blogAdminAuth = {
      adminId: session.admin.id,
      email: session.admin.email,
      displayName: session.admin.displayName,
      sessionId: session.id
    };
    next();
  };
}

export const authenticateBlogAdmin = createBlogAdminAuthenticator();
