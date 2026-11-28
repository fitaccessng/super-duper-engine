import { ApprovalStatus, type Prisma } from "@prisma/client";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { env } from "../config/env.js";
import { authenticate } from "../middleware/authenticate.js";
import type { RequestHandler } from "express";
import { audit } from "../lib/audit.js";
import { HttpError, requireSafeSessionIssuanceOrigin, requireSameOrigin } from "../lib/http.js";
import { opaqueId, sessionSecret, loginSessionSecret, hashSessionSecret } from "../lib/ids.js";
import { prisma } from "../lib/prisma.js";
import { clearSessionCookie, sessionExpiresAt, setSessionCookie } from "../lib/session-cookie.js";
import { publicStatus } from "../lib/status.js";
import { validateBody } from "../lib/validation.js";
import { hashOtp, generateOtpCode, verifyOtpHash } from "../services/otp.js";
import { sendOtpEmail } from "../services/mailer.js";
import { hashPassword, verifyPassword } from "../services/password.js";
import { sendApprovalMessage } from "../services/telegram.js";

const loginSchema = z.object({
  userId: z.string().trim().min(1).max(128).regex(/^[A-Za-z0-9._@-]+$/),
  password: z.string().min(1).max(1024),
  rememberMe: z.boolean().default(false)
});
const verifySchema = z.object({
  requestId: z.string().regex(/^[A-Za-z0-9_-]{40,64}$/),
  code: z.string().regex(/^\d{6}$/)
});
const requestIdSchema = z.object({
  requestId: z.string().regex(/^[A-Za-z0-9_-]{40,64}$/)
});

export interface AuthRouteDependencies {
  prisma: typeof prisma;
  audit: typeof audit;
  opaqueId: typeof opaqueId;
  sessionSecret: typeof sessionSecret;
  loginSessionSecret: typeof loginSessionSecret;
  hashSessionSecret: typeof hashSessionSecret;
  sessionExpiresAt: typeof sessionExpiresAt;
  setSessionCookie: typeof setSessionCookie;
  clearSessionCookie: typeof clearSessionCookie;
  hashOtp: typeof hashOtp;
  generateOtpCode: typeof generateOtpCode;
  verifyOtpHash: typeof verifyOtpHash;
  sendOtpEmail: typeof sendOtpEmail;
  hashPassword: typeof hashPassword;
  verifyPassword: typeof verifyPassword;
  sendApprovalMessage: typeof sendApprovalMessage;
  authenticate: RequestHandler;
  demoTelegramOnlyAuth: boolean;
}

const defaultDependencies: AuthRouteDependencies = {
  prisma,
  audit,
  opaqueId,
  sessionSecret,
  loginSessionSecret,
  hashSessionSecret,
  sessionExpiresAt,
  setSessionCookie,
  clearSessionCookie,
  hashOtp,
  generateOtpCode,
  verifyOtpHash,
  sendOtpEmail,
  hashPassword,
  verifyPassword,
  sendApprovalMessage,
  authenticate,
  demoTelegramOnlyAuth: env.DEMO_TELEGRAM_ONLY_AUTH
};

function minutesFromNow(minutes: number, now = new Date()): Date {
  return new Date(now.getTime() + minutes * 60_000);
}

function publicApproval(status: ApprovalStatus, expiresAt: Date) {
  return { status: publicStatus(status), expiresAt: expiresAt.toISOString() };
}

async function lockLogin(tx: Prisma.TransactionClient, id: string): Promise<void> {
  await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "LoginApproval" WHERE "id" = ${id}::uuid FOR UPDATE`;
}

export function createAuthRouter(overrides: Partial<AuthRouteDependencies> = {}): Router {
  const dependencies = { ...defaultDependencies, ...overrides };
  const router = Router();
  const loginLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false });
  const otpLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 8, standardHeaders: true, legacyHeaders: false });
  const resendLimit = rateLimit({ windowMs: 60 * 60 * 1000, limit: 4, standardHeaders: true, legacyHeaders: false });
  const cancelLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false });
  const pollLimit = rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: true, legacyHeaders: false });
  const {
    prisma, audit, opaqueId, sessionSecret, loginSessionSecret, hashSessionSecret, sessionExpiresAt,
    setSessionCookie, clearSessionCookie, hashOtp, generateOtpCode, verifyOtpHash,
    sendOtpEmail, hashPassword, verifyPassword, sendApprovalMessage, authenticate, demoTelegramOnlyAuth
  } = dependencies;
  const requireOtpEnabled: RequestHandler = (_req, _res, next) => {
    if (demoTelegramOnlyAuth) {
      next(new HttpError(409, "Email OTP is disabled in Telegram-only demo mode."));
      return;
    }
    next();
  };

router.post("/login", loginLimit, requireSameOrigin, validateBody(loginSchema), async (req, res) => {
  const { userId, password, rememberMe } = req.body as z.infer<typeof loginSchema>;
  const user = await prisma.user.findUnique({
    where: { userId },
    select: { id: true, userId: true, email: true, passwordHash: true, emailVerified: true, active: true }
  });
  const valid = user ? await verifyPassword(user.passwordHash, password) : false;
  if (!user) await hashPassword(password);

  if (!user || !user.active || !user.emailVerified || !valid) {
    audit("auth.login.denied");
    throw new HttpError(401, "Invalid user ID or password.");
  }

  const expiresAt = minutesFromNow(env.LOGIN_APPROVAL_TTL_MINUTES);
  const approval = await prisma.loginApproval.create({
    data: { publicId: opaqueId(), userId: user.id, expiresAt, rememberMe },
    select: { publicId: true, expiresAt: true, createdAt: true }
  });
  try {
    await sendApprovalMessage("login", approval.publicId, user.userId, approval.createdAt);
  } catch {
    await prisma.loginApproval.updateMany({
      where: { publicId: approval.publicId, status: ApprovalStatus.PENDING },
      data: { status: ApprovalStatus.CANCELLED }
    });
    audit("auth.login.notification_failed");
    throw new HttpError(503, "Unable to start sign-in. Please try again.");
  }

  audit("auth.login.requested", { accountId: user.id });
  res.status(202).json({
    requestId: approval.publicId,
    expiresAt: approval.expiresAt.toISOString(),
    otpRequired: !demoTelegramOnlyAuth
  });
});

router.get("/login-status/:requestId", pollLimit, ...(demoTelegramOnlyAuth ? [requireSafeSessionIssuanceOrigin] : []), async (req, res) => {
  const parsed = z.string().regex(/^[A-Za-z0-9_-]{40,64}$/).safeParse(req.params.requestId);
  if (!parsed.success) throw new HttpError(404, "Request not found.");
  if (demoTelegramOnlyAuth) {
    const candidateSecret = loginSessionSecret(parsed.data);
    const poll = await prisma.$transaction(async (tx) => {
      const found = await tx.loginApproval.findUnique({
        where: { publicId: parsed.data },
        select: { id: true }
      });
      if (!found) return null;
      await lockLogin(tx, found.id);
      const current = await tx.loginApproval.findUniqueOrThrow({
        where: { id: found.id },
        select: { id: true, userId: true, status: true, expiresAt: true, rememberMe: true, sessionIssuedAt: true }
      });
      const now = new Date();
      if (current.status === ApprovalStatus.PENDING && current.expiresAt <= now) {
        await tx.loginApproval.updateMany({
          where: { id: current.id, status: ApprovalStatus.PENDING, expiresAt: { lte: now } },
          data: { status: ApprovalStatus.EXPIRED }
        });
        return { status: ApprovalStatus.EXPIRED, expiresAt: current.expiresAt, issued: false, cookieExpiresAt: null };
      }
      if (current.status === ApprovalStatus.APPROVED) {
        const secretHash = hashSessionSecret(candidateSecret);
        if (current.sessionIssuedAt === null) {
          const cookieExpiresAt = sessionExpiresAt(current.rememberMe);
          await tx.session.create({
            data: {
              userId: current.userId,
              secretHash,
              expiresAt: cookieExpiresAt
            }
          });
          await tx.loginApproval.update({
            where: { id: current.id },
            data: { sessionIssuedAt: now }
          });
          return {
            status: current.status,
            expiresAt: current.expiresAt,
            sessionEstablished: true,
            newlyIssued: true,
            cookieExpiresAt
          };
        }
        const existingSession = await tx.session.findUnique({
          where: { secretHash },
          select: { expiresAt: true, revokedAt: true }
        });
        if (existingSession && !existingSession.revokedAt && existingSession.expiresAt > now) {
          return {
            status: current.status,
            expiresAt: current.expiresAt,
            sessionEstablished: true,
            newlyIssued: false,
            cookieExpiresAt: existingSession.expiresAt
          };
        }
      }
      return {
        status: current.status,
        expiresAt: current.expiresAt,
        sessionEstablished: false,
        newlyIssued: false,
        cookieExpiresAt: null
      };
    });
    if (!poll) throw new HttpError(404, "Request not found.");
    if (poll.sessionEstablished && poll.cookieExpiresAt) {
      setSessionCookie(res, candidateSecret, poll.cookieExpiresAt);
      if (poll.newlyIssued) audit("auth.session.created");
    }
    res.json({ ...publicApproval(poll.status, poll.expiresAt), sessionEstablished: poll.sessionEstablished });
    return;
  }

  const approval = await prisma.loginApproval.findUnique({
    where: { publicId: parsed.data },
    select: { id: true, status: true, expiresAt: true }
  });
  if (!approval) throw new HttpError(404, "Request not found.");
  let status = approval.status;
  if (status === ApprovalStatus.PENDING && approval.expiresAt <= new Date()) {
    await prisma.loginApproval.updateMany({
      where: { id: approval.id, status: ApprovalStatus.PENDING, expiresAt: { lte: new Date() } },
      data: { status: ApprovalStatus.EXPIRED }
    });
    status = ApprovalStatus.EXPIRED;
  }
  res.json(publicApproval(status, approval.expiresAt));
});

router.post("/login/cancel", cancelLimit, requireSameOrigin, validateBody(requestIdSchema), async (req, res) => {
  const { requestId } = req.body as z.infer<typeof requestIdSchema>;
  const approval = await prisma.loginApproval.findUnique({
    where: { publicId: requestId },
    select: { id: true }
  });
  if (!approval) throw new HttpError(404, "Request not found.");

  const outcome = await prisma.$transaction(async (tx) => {
    await lockLogin(tx, approval.id);
    const current = await tx.loginApproval.findUniqueOrThrow({
      where: { id: approval.id },
      select: { status: true, expiresAt: true, currentOtpVerificationId: true, sessionIssuedAt: true }
    });
    if (current.status === ApprovalStatus.CANCELLED) {
      return { status: current.status, cancelled: true };
    }

    const now = new Date();
    if (current.status === ApprovalStatus.PENDING && current.expiresAt <= now) {
      await tx.loginApproval.updateMany({
        where: { id: approval.id, status: ApprovalStatus.PENDING, expiresAt: { lte: now } },
        data: { status: ApprovalStatus.EXPIRED }
      });
      return { status: ApprovalStatus.EXPIRED, cancelled: false };
    }

    if (current.status === ApprovalStatus.APPROVED) {
      if (current.sessionIssuedAt) return { status: current.status, cancelled: false };
      const finalDecision = await tx.otpApproval.findFirst({
        where: {
          otpVerification: { loginApprovalId: approval.id },
          status: { in: [ApprovalStatus.APPROVED, ApprovalStatus.REJECTED] }
        },
        select: { id: true }
      });
      if (finalDecision) return { status: current.status, cancelled: false };
    } else if (current.status !== ApprovalStatus.PENDING) {
      return { status: current.status, cancelled: false };
    }

    const changed = await tx.loginApproval.updateMany({
      where: {
        id: approval.id,
        status: current.status,
        ...(current.status === ApprovalStatus.PENDING ? { expiresAt: { gt: now } } : {})
      },
      data: { status: ApprovalStatus.CANCELLED }
    });
    if (changed.count === 1) {
      if (current.currentOtpVerificationId) {
        await tx.otpVerification.updateMany({
          where: { id: current.currentOtpVerificationId, consumedAt: null },
          data: { consumedAt: now }
        });
        await tx.otpApproval.updateMany({
          where: { otpVerificationId: current.currentOtpVerificationId, status: ApprovalStatus.PENDING },
          data: { status: ApprovalStatus.CANCELLED }
        });
      }
      return { status: ApprovalStatus.CANCELLED, cancelled: true };
    }
    const latest = await tx.loginApproval.findUniqueOrThrow({
      where: { id: approval.id },
      select: { status: true }
    });
    return { status: latest.status, cancelled: latest.status === ApprovalStatus.CANCELLED };
  });

  if (outcome.cancelled) audit("auth.login.cancelled");
  res.json({ cancelled: outcome.cancelled, status: publicStatus(outcome.status) });
});

router.post("/otp/verify", requireOtpEnabled, otpLimit, requireSameOrigin, validateBody(verifySchema), async (req, res) => {
  const { requestId, code } = req.body as z.infer<typeof verifySchema>;
  const login = await prisma.loginApproval.findUnique({
    where: { publicId: requestId },
    select: { id: true, status: true, currentOtpVerificationId: true }
  });
  if (!login || login.status !== ApprovalStatus.APPROVED || !login.currentOtpVerificationId) {
    throw new HttpError(400, "Invalid or expired verification code.");
  }
  const currentOtp = await prisma.otpVerification.findUnique({
    where: { id: login.currentOtpVerificationId },
    select: { id: true, userId: true, codeHash: true, expiresAt: true, consumedAt: true, attempts: true }
  });
  if (!currentOtp || currentOtp.consumedAt || currentOtp.expiresAt <= new Date() || currentOtp.attempts >= 5) {
    throw new HttpError(400, "Invalid or expired verification code.");
  }

  const matches = await verifyOtpHash(currentOtp.codeHash, code);
  if (!matches) {
    await prisma.$transaction(async (tx) => {
      await lockLogin(tx, login.id);
      const latest = await tx.otpVerification.findUnique({ where: { id: currentOtp.id } });
      const latestLogin = await tx.loginApproval.findUnique({
        where: { id: login.id },
        select: { currentOtpVerificationId: true, status: true }
      });
      if (
        latest &&
        latestLogin?.status === ApprovalStatus.APPROVED &&
        latestLogin.currentOtpVerificationId === latest.id &&
        latest.consumedAt === null &&
        latest.expiresAt > new Date() &&
        latest.attempts < 5
      ) {
        const nextAttempt = latest.attempts + 1;
        await tx.otpVerification.updateMany({
          where: { id: latest.id, attempts: latest.attempts, consumedAt: null },
          data: {
            attempts: { increment: 1 },
            ...(nextAttempt >= 5 ? { consumedAt: new Date() } : {})
          }
        });
      }
    });
    audit("auth.otp.denied");
    throw new HttpError(400, "Invalid or expired verification code.");
  }

  const approvalExpiresAt = minutesFromNow(env.OTP_APPROVAL_TTL_MINUTES);
  const otpApproval = await prisma.$transaction(async (tx) => {
    await lockLogin(tx, login.id);
    const latestLogin = await tx.loginApproval.findUnique({
      where: { id: login.id },
      select: { status: true, currentOtpVerificationId: true }
    });
    const latestOtp = await tx.otpVerification.findUnique({ where: { id: currentOtp.id } });
    if (
      latestLogin?.status !== ApprovalStatus.APPROVED ||
      latestLogin.currentOtpVerificationId !== currentOtp.id ||
      !latestOtp ||
      latestOtp.consumedAt ||
      latestOtp.expiresAt <= new Date() ||
      latestOtp.attempts >= 5
    ) {
      throw new HttpError(400, "Invalid or expired verification code.");
    }
    const consumed = await tx.otpVerification.updateMany({
      where: { id: latestOtp.id, consumedAt: null, attempts: { lt: 5 }, expiresAt: { gt: new Date() } },
      data: { consumedAt: new Date() }
    });
    if (consumed.count !== 1) throw new HttpError(400, "Invalid or expired verification code.");
    return tx.otpApproval.create({
      data: { publicId: opaqueId(), otpVerificationId: latestOtp.id, expiresAt: approvalExpiresAt },
      select: { publicId: true, expiresAt: true, createdAt: true }
    });
  });

  try {
    await sendApprovalMessage(
      "otp",
      otpApproval.publicId,
      (await prisma.user.findUniqueOrThrow({ where: { id: currentOtp.userId }, select: { userId: true } })).userId,
      otpApproval.createdAt
    );
  } catch {
    await prisma.otpApproval.updateMany({
      where: { publicId: otpApproval.publicId, status: ApprovalStatus.PENDING },
      data: { status: ApprovalStatus.CANCELLED }
    });
    audit("auth.otp.notification_failed");
    throw new HttpError(503, "Unable to complete sign-in. Request a new code and try again.");
  }

  audit("auth.otp.submitted");
  res.status(202).json({ requestId: otpApproval.publicId, expiresAt: otpApproval.expiresAt.toISOString() });
});

router.post("/otp/resend", requireOtpEnabled, resendLimit, requireSameOrigin, validateBody(requestIdSchema), async (req, res) => {
  const { requestId } = req.body as z.infer<typeof requestIdSchema>;
  const initial = await prisma.loginApproval.findUnique({
    where: { publicId: requestId },
    select: { id: true, status: true, userId: true, expiresAt: true, currentOtpVerificationId: true }
  });
  if (!initial || initial.status !== ApprovalStatus.APPROVED || initial.expiresAt <= new Date()) {
    throw new HttpError(400, "Unable to resend verification code.");
  }
  const now = new Date();
  if (initial.currentOtpVerificationId) {
    const currentVerification = await prisma.otpVerification.findUnique({
      where: { id: initial.currentOtpVerificationId },
      select: { createdAt: true }
    });
    if (currentVerification && now.getTime() < currentVerification.createdAt.getTime() + env.OTP_RESEND_COOLDOWN_SECONDS * 1000) {
      throw new HttpError(429, "Please wait before requesting another verification code.");
    }
  }
  const code = generateOtpCode();
  const codeHash = await hashOtp(code);
  const expiresAt = minutesFromNow(env.OTP_TTL_MINUTES);
  const result = await prisma.$transaction(async (tx) => {
    await lockLogin(tx, initial.id);
    const login = await tx.loginApproval.findUnique({
      where: { id: initial.id },
      select: { status: true, userId: true, expiresAt: true, currentOtpVerificationId: true }
    });
    if (!login || login.status !== ApprovalStatus.APPROVED || login.expiresAt <= new Date()) {
      throw new HttpError(400, "Unable to resend verification code.");
    }
    if (login.currentOtpVerificationId) {
      const currentVerification = await tx.otpVerification.findUnique({
        where: { id: login.currentOtpVerificationId },
        select: { createdAt: true }
      });
      if (currentVerification && Date.now() < currentVerification.createdAt.getTime() + env.OTP_RESEND_COOLDOWN_SECONDS * 1000) {
        throw new HttpError(429, "Please wait before requesting another verification code.");
      }
    }
    if (login.currentOtpVerificationId) {
      await tx.otpVerification.updateMany({
        where: { id: login.currentOtpVerificationId, consumedAt: null },
        data: { consumedAt: new Date() }
      });
      await tx.otpApproval.updateMany({
        where: { otpVerificationId: login.currentOtpVerificationId, status: ApprovalStatus.PENDING },
        data: { status: ApprovalStatus.EXPIRED }
      });
    }
    const verification = await tx.otpVerification.create({
      data: { userId: login.userId, loginApprovalId: initial.id, codeHash, expiresAt }
    });
    await tx.loginApproval.update({
      where: { id: initial.id },
      data: {
        currentOtpVerificationId: verification.id,
        expiresAt: minutesFromNow(env.LOGIN_APPROVAL_TTL_MINUTES)
      }
    });
    const user = await tx.user.findUniqueOrThrow({ where: { id: login.userId }, select: { email: true, userId: true } });
    return {
      verificationId: verification.id,
      email: user.email,
      userId: user.userId,
      resendAvailableAt: new Date(verification.createdAt.getTime() + env.OTP_RESEND_COOLDOWN_SECONDS * 1000)
    };
  });
  try {
    await sendOtpEmail(result.email, code, expiresAt);
  } catch {
    audit("auth.otp.email_delivery_failed");
    throw new HttpError(503, "Unable to deliver a verification code. Please try again.");
  }
  audit("auth.otp.resent", { accountId: initial.userId });
  res.status(202).json({ status: "sent", expiresAt: expiresAt.toISOString(), resendAvailableAt: result.resendAvailableAt.toISOString() });
});

router.post("/otp/cancel", requireOtpEnabled, cancelLimit, requireSameOrigin, validateBody(requestIdSchema), async (req, res) => {
  const { requestId } = req.body as z.infer<typeof requestIdSchema>;
  const approval = await prisma.otpApproval.findUnique({
    where: { publicId: requestId },
    select: { id: true, otpVerification: { select: { loginApprovalId: true } } }
  });
  if (!approval) throw new HttpError(404, "Request not found.");

  const outcome = await prisma.$transaction(async (tx) => {
    await lockLogin(tx, approval.otpVerification.loginApprovalId);
    const current = await tx.otpApproval.findUniqueOrThrow({
      where: { id: approval.id },
      select: { status: true, expiresAt: true }
    });
    if (current.status !== ApprovalStatus.PENDING) {
      return { status: current.status, cancelled: current.status === ApprovalStatus.CANCELLED };
    }

    const now = new Date();
    if (current.expiresAt <= now) {
      await tx.otpApproval.updateMany({
        where: { id: approval.id, status: ApprovalStatus.PENDING, expiresAt: { lte: now } },
        data: { status: ApprovalStatus.EXPIRED }
      });
      return { status: ApprovalStatus.EXPIRED, cancelled: false };
    }

    const changed = await tx.otpApproval.updateMany({
      where: { id: approval.id, status: ApprovalStatus.PENDING, expiresAt: { gt: now } },
      data: { status: ApprovalStatus.CANCELLED }
    });
    if (changed.count === 1) return { status: ApprovalStatus.CANCELLED, cancelled: true };
    const latest = await tx.otpApproval.findUniqueOrThrow({
      where: { id: approval.id },
      select: { status: true }
    });
    return { status: latest.status, cancelled: latest.status === ApprovalStatus.CANCELLED };
  });

  if (outcome.cancelled) audit("auth.otp.cancelled");
  res.json({ cancelled: outcome.cancelled, status: publicStatus(outcome.status) });
});

router.get("/otp-status/:requestId", requireOtpEnabled, pollLimit, requireSafeSessionIssuanceOrigin, async (req, res) => {
  const parsed = z.string().regex(/^[A-Za-z0-9_-]{40,64}$/).safeParse(req.params.requestId);
  if (!parsed.success) throw new HttpError(404, "Request not found.");
  const candidateSecret = sessionSecret();
  const poll = await prisma.$transaction(async (tx) => {
    const found = await tx.otpApproval.findUnique({
      where: { publicId: parsed.data },
      select: {
        id: true,
        status: true,
        expiresAt: true,
        sessionIssuedAt: true,
        otpVerification: {
          select: {
            userId: true,
            loginApproval: { select: { rememberMe: true } }
          }
        }
      }
    });
    if (!found) return null;
    await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "OtpApproval" WHERE "id" = ${found.id}::uuid FOR UPDATE`;
    const current = await tx.otpApproval.findUniqueOrThrow({
      where: { id: found.id },
      select: {
        id: true,
        status: true,
        expiresAt: true,
        sessionIssuedAt: true,
        otpVerification: {
          select: {
            userId: true,
            loginApproval: { select: { rememberMe: true } }
          }
        }
      }
    });
    if (current.status === ApprovalStatus.PENDING && current.expiresAt <= new Date()) {
      await tx.otpApproval.updateMany({
        where: { id: current.id, status: ApprovalStatus.PENDING, expiresAt: { lte: new Date() } },
        data: { status: ApprovalStatus.EXPIRED }
      });
      return { status: ApprovalStatus.EXPIRED, expiresAt: current.expiresAt, issued: false, cookieExpiresAt: null };
    }
    if (current.status === ApprovalStatus.APPROVED && current.sessionIssuedAt === null) {
      const issuedAt = new Date();
      const sessionExpiry = sessionExpiresAt(current.otpVerification.loginApproval.rememberMe);
      await tx.session.create({
        data: {
          userId: current.otpVerification.userId,
          otpApprovalId: current.id,
          secretHash: hashSessionSecret(candidateSecret),
          expiresAt: sessionExpiry
        }
      });
      await tx.otpApproval.update({ where: { id: current.id }, data: { sessionIssuedAt: issuedAt } });
      return { status: current.status, expiresAt: current.expiresAt, issued: true, cookieExpiresAt: sessionExpiry };
    }
    return { status: current.status, expiresAt: current.expiresAt, issued: false, cookieExpiresAt: null };
  });
  if (!poll) throw new HttpError(404, "Request not found.");
  if (poll.status === ApprovalStatus.APPROVED && poll.issued && poll.cookieExpiresAt) {
    setSessionCookie(res, candidateSecret, poll.cookieExpiresAt);
    audit("auth.session.created");
  }
  res.json(publicApproval(poll.status, poll.expiresAt));
});

router.get("/me", authenticate, (req, res) => {
  res.json({ userId: req.auth!.userId });
});

router.post("/logout", requireSameOrigin, authenticate, async (req, res) => {
  await prisma.session.updateMany({
    where: { id: req.auth!.sessionId, revokedAt: null },
    data: { revokedAt: new Date() }
  });
  clearSessionCookie(res);
  audit("auth.logout", { accountId: req.auth!.accountId });
  res.status(204).end();
});

return router;
}

export default createAuthRouter();
