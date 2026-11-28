import { Router, type RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { env } from "../config/env.js";
import { authenticateBlogAdmin } from "../middleware/authenticate-blog-admin.js";
import { audit } from "../lib/audit.js";
import { HttpError, requireSameOrigin } from "../lib/http.js";
import { hashSessionSecret, opaqueId } from "../lib/ids.js";
import { prisma } from "../lib/prisma.js";
import { clearBlogAdminCookie, setBlogAdminCookie } from "../lib/blog-admin-cookie.js";
import { hashBlogInviteCode } from "../lib/blog-security.js";
import { validateBody } from "../lib/validation.js";
import { hashPassword, verifyPassword } from "../services/password.js";

const registerSchema = z.object({
  inviteCode: z.string().regex(/^binv_[A-Za-z0-9_-]{43}$/),
  email: z.string().trim().email().max(320).transform((value) => value.toLowerCase()),
  displayName: z.string().trim().min(1).max(120),
  password: z.string().min(12).max(128)
}).strict();
const loginSchema = z.object({
  email: z.string().trim().email().max(320).transform((value) => value.toLowerCase()),
  password: z.string().min(1).max(128)
}).strict();

const sessionExpiry = (now = new Date()) => new Date(now.getTime() + env.SESSION_TTL_HOURS * 60 * 60_000);

export const blogAuthRouter = Router();
const registerLimit = rateLimit({ windowMs: 60 * 60 * 1000, limit: 5, standardHeaders: true, legacyHeaders: false });
const loginLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 8, standardHeaders: true, legacyHeaders: false });

const registerHandler: RequestHandler = async (req, res) => {
  const { inviteCode, email, displayName, password } = req.body as z.infer<typeof registerSchema>;
  const codeHash = hashBlogInviteCode(inviteCode);
  const eligibleInvite = await prisma.blogAdminInvite.findFirst({
    where: { codeHash, consumedAt: null, expiresAt: { gt: new Date() } },
    select: { id: true }
  });
  if (!eligibleInvite) throw new HttpError(400, "Invalid or expired invitation.");

  const passwordHash = await hashPassword(password);
  const now = new Date();
  try {
    const admin = await prisma.$transaction(async (tx) => {
      const consumed = await tx.blogAdminInvite.updateMany({
        where: { codeHash, consumedAt: null, expiresAt: { gt: now } },
        data: { consumedAt: now }
      });
      if (consumed.count !== 1) throw new HttpError(400, "Invalid or expired invitation.");
      return tx.blogAdmin.create({
        data: { email, displayName, passwordHash },
        select: { id: true, email: true, displayName: true }
      });
    });
    audit("blog_admin.registered", { adminId: admin.id });
    res.status(201).json({ admin: { email: admin.email, displayName: admin.displayName } });
  } catch (error) {
    if (error instanceof HttpError) throw error;
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
      throw new HttpError(409, "An administrator with that email already exists.");
    }
    throw error;
  }
};

blogAuthRouter.post("/register", registerLimit, requireSameOrigin, validateBody(registerSchema), registerHandler);
blogAuthRouter.post("/signup", registerLimit, requireSameOrigin, validateBody(registerSchema), registerHandler);

blogAuthRouter.post("/login", loginLimit, requireSameOrigin, validateBody(loginSchema), async (req, res) => {
  const { email, password } = req.body as z.infer<typeof loginSchema>;
  const admin = await prisma.blogAdmin.findUnique({
    where: { email },
    select: { id: true, email: true, displayName: true, passwordHash: true }
  });
  const valid = admin ? await verifyPassword(admin.passwordHash, password) : false;
  if (!admin) await hashPassword(password);
  if (!admin || !valid) {
    audit("blog_admin.login.denied");
    throw new HttpError(401, "Invalid email or password.");
  }
  const secret = opaqueId();
  const expiresAt = sessionExpiry();
  await prisma.blogAdminSession.create({
    data: { adminId: admin.id, secretHash: hashSessionSecret(secret), expiresAt }
  });
  setBlogAdminCookie(res, secret, expiresAt);
  audit("blog_admin.login");
  res.json({
    admin: { email: admin.email, displayName: admin.displayName },
    expiresAt: expiresAt.toISOString()
  });
});

blogAuthRouter.get("/me", authenticateBlogAdmin, (req, res) => {
  const { email, displayName } = req.blogAdminAuth!;
  res.json({ admin: { email, displayName } });
});

blogAuthRouter.post("/logout", requireSameOrigin, authenticateBlogAdmin, async (req, res) => {
  await prisma.blogAdminSession.updateMany({
    where: { id: req.blogAdminAuth!.sessionId, revokedAt: null },
    data: { revokedAt: new Date() }
  });
  clearBlogAdminCookie(res);
  audit("blog_admin.logout", { adminId: req.blogAdminAuth!.adminId });
  res.status(204).end();
});
