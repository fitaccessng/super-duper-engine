import { ApprovalStatus } from "@prisma/client";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { env } from "../config/env.js";
import { audit } from "../lib/audit.js";
import { HttpError } from "../lib/http.js";
import { opaqueId } from "../lib/ids.js";
import { prisma } from "../lib/prisma.js";
import { validateBody } from "../lib/validation.js";
import { hashOtp, generateOtpCode } from "../services/otp.js";
import { sendOtpEmail } from "../services/mailer.js";
import { answerCallback, registerWebhook } from "../services/telegram.js";

const callbackSchema = z.object({
  id: z.string().min(1).max(256),
  from: z.object({ id: z.number().int().safe() }),
  data: z.string().max(64).optional()
});
const updateSchema = z.object({
  update_id: z.number().int().safe(),
  callback_query: callbackSchema.optional()
});

export interface TelegramRouteDependencies {
  prisma: typeof prisma;
  env: typeof env;
  audit: typeof audit;
  opaqueId: typeof opaqueId;
  hashOtp: typeof hashOtp;
  generateOtpCode: typeof generateOtpCode;
  sendOtpEmail: typeof sendOtpEmail;
  answerCallback: typeof answerCallback;
  registerWebhook: typeof registerWebhook;
}

const defaultDependencies: TelegramRouteDependencies = {
  prisma,
  env,
  audit,
  opaqueId,
  hashOtp,
  generateOtpCode,
  sendOtpEmail,
  answerCallback,
  registerWebhook
};

function constantTimeEqual(received: string | undefined, expected: string): boolean {
  if (!received) return false;
  const left = Buffer.from(received);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

function parseAction(data: string | undefined):
  | { kind: "login" | "otp"; approve: boolean; publicId: string }
  | null {
  if (!data) return null;
  const match = /^(la|oa):(a|r):([A-Za-z0-9_-]{40,64})$/.exec(data);
  if (!match) return null;
  return {
    kind: match[1] === "la" ? "login" : "otp",
    approve: match[2] === "a",
    publicId: match[3]!
  };
}

export function createTelegramRouter(overrides: Partial<TelegramRouteDependencies> = {}): Router {
  const dependencies = { ...defaultDependencies, ...overrides };
  const router = Router();
  const webhookLimit = rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: true, legacyHeaders: false });
  const setupLimit = rateLimit({ windowMs: 15 * 60_000, limit: 5, standardHeaders: true, legacyHeaders: false });
  const { prisma, env, audit, opaqueId, hashOtp, generateOtpCode, sendOtpEmail, answerCallback, registerWebhook } = dependencies;

router.post("/webhook", webhookLimit, async (req, res) => {
  if (!constantTimeEqual(req.get("x-telegram-bot-api-secret-token"), env.TELEGRAM_WEBHOOK_SECRET)) {
    throw new HttpError(401, "Unauthorized.");
  }
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) throw new HttpError(400, "Invalid Telegram update.");
  const update = parsed.data;
  const callback = update.callback_query;
  const action = callback ? parseAction(callback.data) : null;
  const isAdmin = callback?.from.id.toString() === env.TELEGRAM_ADMIN_USER_ID;

  const possibleCode = !env.DEMO_TELEGRAM_ONLY_AUTH && action?.kind === "login" && action.approve ? generateOtpCode() : null;
  const possibleHash = possibleCode ? await hashOtp(possibleCode) : null;
  const outcome = await prisma.$transaction(async (tx) => {
    const inserted = await tx.telegramUpdate.createMany({
      data: { updateId: BigInt(update.update_id) },
      skipDuplicates: true
    });
    if (inserted.count === 0) return { kind: "duplicate" as const };
    if (!callback) return { kind: "accepted" as const };
    if (!isAdmin) return { kind: "unauthorized" as const };
    if (!action) return { kind: "invalid" as const };
    if (env.DEMO_TELEGRAM_ONLY_AUTH && action.kind === "otp") return { kind: "otp-disabled" as const };

    if (action.kind === "login") {
      const approval = await tx.loginApproval.findUnique({
        where: { publicId: action.publicId },
        select: { id: true, userId: true, status: true }
      });
      if (!approval) return { kind: "stale" as const };
      await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "LoginApproval" WHERE "id" = ${approval.id}::uuid FOR UPDATE`;
      const now = new Date();
      const changed = await tx.loginApproval.updateMany({
        where: { id: approval.id, status: ApprovalStatus.PENDING, expiresAt: { gt: now } },
        data: {
          status: action.approve ? ApprovalStatus.APPROVED : ApprovalStatus.REJECTED,
          decidedAt: now,
          decidedByTelegramUserId: env.TELEGRAM_ADMIN_USER_ID,
          ...(action.approve ? { expiresAt: new Date(now.getTime() + env.LOGIN_APPROVAL_TTL_MINUTES * 60_000) } : {})
        }
      });
      if (changed.count !== 1) return { kind: "stale" as const };
      if (!action.approve) {
        audit("approval.login.rejected", { accountId: approval.userId });
        return { kind: "rejected" as const };
      }
      if (env.DEMO_TELEGRAM_ONLY_AUTH) {
        audit("approval.login.approved", { accountId: approval.userId });
        return { kind: "login-approved-demo" as const };
      }

      const user = await tx.user.findUniqueOrThrow({
        where: { id: approval.userId },
        select: { email: true, userId: true }
      });
      const expiresAt = new Date(now.getTime() + env.OTP_TTL_MINUTES * 60_000);
      const verification = await tx.otpVerification.create({
        data: {
          userId: approval.userId,
          loginApprovalId: approval.id,
          codeHash: possibleHash!,
          expiresAt
        },
        select: { id: true }
      });
      await tx.loginApproval.update({
        where: { id: approval.id },
        data: { currentOtpVerificationId: verification.id }
      });
      audit("approval.login.approved", { accountId: approval.userId });
      return { kind: "login-approved" as const, email: user.email, userId: user.userId, code: possibleCode!, expiresAt };
    }

    const approval = await tx.otpApproval.findUnique({
      where: { publicId: action.publicId },
      select: {
        id: true,
        status: true,
        expiresAt: true,
        otpVerification: {
          select: {
            id: true,
            userId: true,
            loginApprovalId: true,
            loginApproval: { select: { currentOtpVerificationId: true } }
          }
        }
      }
    });
    if (!approval) return { kind: "stale" as const };
    const loginId = approval.otpVerification.loginApprovalId;
    await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "LoginApproval" WHERE "id" = ${loginId}::uuid FOR UPDATE`;
    const latestLogin = await tx.loginApproval.findUnique({
      where: { id: loginId },
      select: { status: true, currentOtpVerificationId: true }
    });
    if (
      latestLogin?.status !== ApprovalStatus.APPROVED ||
      latestLogin.currentOtpVerificationId !== approval.otpVerification.id
    ) {
      return { kind: "stale" as const };
    }
    const now = new Date();
    const changed = await tx.otpApproval.updateMany({
      where: { id: approval.id, status: ApprovalStatus.PENDING, expiresAt: { gt: now } },
      data: {
        status: action.approve ? ApprovalStatus.APPROVED : ApprovalStatus.REJECTED,
        decidedAt: now,
        decidedByTelegramUserId: env.TELEGRAM_ADMIN_USER_ID
      }
    });
    if (changed.count !== 1) return { kind: "stale" as const };
    audit(action.approve ? "approval.otp.approved" : "approval.otp.rejected", {
      accountId: approval.otpVerification.userId
    });
    return { kind: action.approve ? "approved" as const : "rejected" as const };
  });

  if (outcome.kind === "login-approved") {
    try {
      await sendOtpEmail(outcome.email, outcome.code, outcome.expiresAt);
    } catch {
      audit("auth.otp.email_delivery_failed");
    }
  }
  if (callback) {
    const answer = outcome.kind === "approved" || outcome.kind === "login-approved" || outcome.kind === "login-approved-demo"
      ? "Approved"
      : outcome.kind === "rejected"
        ? "Rejected"
        : outcome.kind === "otp-disabled"
          ? "Email OTP is disabled in demo mode"
          : outcome.kind === "unauthorized"
          ? "Not authorized"
          : "This request is no longer available";
    try {
      await answerCallback(callback.id, answer);
    } catch {
      audit("telegram.callback_answer_failed");
    }
  }
  res.status(200).json({ ok: true });
});

router.post("/set-webhook", setupLimit, async (req, res) => {
  if (!constantTimeEqual(req.get("x-telegram-setup-token"), env.TELEGRAM_SETUP_TOKEN)) {
    throw new HttpError(401, "Unauthorized.");
  }
  await registerWebhook();
  audit("telegram.webhook.configured");
  res.json({ ok: true });
});

return router;
}

export default createTelegramRouter();
