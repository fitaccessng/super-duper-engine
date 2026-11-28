import assert from "node:assert/strict";
import { once } from "node:events";
import express from "express";
import cookieParser from "cookie-parser";
import test from "node:test";

process.env.NODE_ENV = "test";
process.env.PORT = "3000";
process.env.APP_ORIGIN = "http://localhost:5173";
process.env.DATABASE_URL = "postgresql://test:test@localhost:5432/test?schema=public";
process.env.APP_SECRET = "a".repeat(40);
process.env.SESSION_TTL_HOURS = "12";
process.env.REMEMBER_SESSION_TTL_DAYS = "30";
process.env.LOGIN_APPROVAL_TTL_MINUTES = "10";
process.env.OTP_TTL_MINUTES = "5";
process.env.OTP_APPROVAL_TTL_MINUTES = "10";
process.env.OTP_RESEND_COOLDOWN_SECONDS = "30";
process.env.TELEGRAM_BOT_TOKEN = "test-token";
process.env.TELEGRAM_CHAT_ID = "4242";
process.env.TELEGRAM_ADMIN_USER_ID = "4242";
process.env.TELEGRAM_WEBHOOK_SECRET = "w".repeat(40);
process.env.TELEGRAM_WEBHOOK_URL = "https://hooks.test/telegram";
process.env.TELEGRAM_SETUP_TOKEN = "s".repeat(40);
process.env.SMTP_HOST = "smtp.test";
process.env.SMTP_PORT = "587";
process.env.SMTP_SECURE = "false";
process.env.SMTP_USER = "test";
process.env.SMTP_PASSWORD = "test";
process.env.SMTP_FROM = "Security <security@test.invalid>";

const [{ createAuthRouter }, { createTelegramRouter }, { env }, { createAuthenticator }] = await Promise.all([
  import("./auth.js"),
  import("./telegram.js"),
  import("../config/env.js"),
  import("../middleware/authenticate.js")
]);

type Row = Record<string, any>;
type Where = Record<string, any>;

class MemoryPrisma {
  private sequence = 0;
  readonly users = new Map<string, Row>();
  readonly loginApprovals = new Map<string, Row>();
  readonly otpVerifications = new Map<string, Row>();
  readonly otpApprovals = new Map<string, Row>();
  readonly sessions = new Map<string, Row>();
  readonly telegramUpdates = new Set<string>();

  constructor() {
    const user = {
      id: "user-1",
      userId: "alice",
      email: "alice@test.invalid",
      passwordHash: "valid-password-hash",
      emailVerified: true,
      active: true
    };
    this.users.set(user.id, user);
  }

  private nextId(prefix: string): string {
    this.sequence += 1;
    return `${prefix}-${this.sequence}`;
  }

  private matches(row: Row, where: Where): boolean {
    return Object.entries(where).every(([key, condition]) => {
      if (key === "otpVerification" && condition?.loginApprovalId) {
        return this.otpVerifications.get(row.otpVerificationId)?.loginApprovalId === condition.loginApprovalId;
      }
      const actual = row[key];
      if (condition && typeof condition === "object" && !(condition instanceof Date) && !Array.isArray(condition)) {
        if ("in" in condition) return condition.in.includes(actual);
        if ("gt" in condition && !(actual > condition.gt)) return false;
        if ("gte" in condition && !(actual >= condition.gte)) return false;
        if ("lt" in condition && !(actual < condition.lt)) return false;
        if ("lte" in condition && !(actual <= condition.lte)) return false;
        return true;
      }
      return actual === condition;
    });
  }

  private apply(row: Row, data: Row): void {
    for (const [key, value] of Object.entries(data)) {
      if (value && typeof value === "object" && "increment" in value) {
        row[key] += value.increment;
      } else {
        row[key] = value;
      }
    }
  }

  private find(map: Map<string, Row>, where: Where): Row | null {
    return [...map.values()].find((row) => this.matches(row, where)) ?? null;
  }

  private relatedOtpApproval(row: Row): Row {
    const verification = this.otpVerifications.get(row.otpVerificationId)!;
    const login = this.loginApprovals.get(verification.loginApprovalId)!;
    return {
      ...row,
      otpVerification: {
        ...verification,
        loginApproval: {
          currentOtpVerificationId: login.currentOtpVerificationId,
          rememberMe: login.rememberMe,
          status: login.status
        }
      }
    };
  }

  readonly user = {
    findUnique: async ({ where }: { where: Where }) =>
      this.find(this.users, where),
    findUniqueOrThrow: async ({ where }: { where: Where }) => {
      const found = this.find(this.users, where);
      if (!found) throw new Error("Missing test user");
      return found;
    }
  };

  readonly loginApproval = {
    create: async ({ data }: { data: Row }) => {
      const row = { id: this.nextId("login"), status: "PENDING", sessionIssuedAt: null, ...data };
      this.loginApprovals.set(row.id, row);
      return row;
    },
    findUnique: async ({ where }: { where: Where }) => this.find(this.loginApprovals, where),
    findUniqueOrThrow: async ({ where }: { where: Where }) => {
      const found = this.find(this.loginApprovals, where);
      if (!found) throw new Error("Missing test login approval");
      return found;
    },
    updateMany: async ({ where, data }: { where: Where; data: Row }) => {
      const rows = [...this.loginApprovals.values()].filter((row) => this.matches(row, where));
      for (const row of rows) this.apply(row, data);
      return { count: rows.length };
    },
    update: async ({ where, data }: { where: Where; data: Row }) => {
      const row = this.find(this.loginApprovals, where);
      if (!row) throw new Error("Missing test login approval");
      this.apply(row, data);
      return row;
    }
  };

  readonly otpVerification = {
    create: async ({ data }: { data: Row }) => {
      const row = { id: this.nextId("otp"), createdAt: new Date(), attempts: 0, consumedAt: null, ...data };
      this.otpVerifications.set(row.id, row);
      return row;
    },
    findUnique: async ({ where }: { where: Where }) => this.find(this.otpVerifications, where),
    updateMany: async ({ where, data }: { where: Where; data: Row }) => {
      const rows = [...this.otpVerifications.values()].filter((row) => this.matches(row, where));
      for (const row of rows) this.apply(row, data);
      return { count: rows.length };
    }
  };

  readonly otpApproval = {
    create: async ({ data }: { data: Row }) => {
      const row = {
        id: this.nextId("otp-approval"),
        status: "PENDING",
        sessionIssuedAt: null,
        ...data
      };
      this.otpApprovals.set(row.id, row);
      return row;
    },
    findUnique: async ({ where }: { where: Where }) => {
      const row = this.find(this.otpApprovals, where);
      return row ? this.relatedOtpApproval(row) : null;
    },
    findUniqueOrThrow: async ({ where }: { where: Where }) => {
      const row = this.find(this.otpApprovals, where);
      if (!row) throw new Error("Missing test OTP approval");
      return this.relatedOtpApproval(row);
    },
    findFirst: async ({ where }: { where: Where }) => {
      const found = [...this.otpApprovals.values()].find((row) => {
        const verification = this.otpVerifications.get(row.otpVerificationId);
        return Boolean(verification) &&
          verification!.loginApprovalId === where.otpVerification.loginApprovalId &&
          where.status.in.includes(row.status);
      });
      return found ?? null;
    },
    updateMany: async ({ where, data }: { where: Where; data: Row }) => {
      const rows = [...this.otpApprovals.values()].filter((row) => this.matches(row, where));
      for (const row of rows) this.apply(row, data);
      return { count: rows.length };
    },
    update: async ({ where, data }: { where: Where; data: Row }) => {
      const row = this.find(this.otpApprovals, where);
      if (!row) throw new Error("Missing test OTP approval");
      this.apply(row, data);
      return row;
    }
  };

  readonly session = {
    create: async ({ data }: { data: Row }) => {
      const row = { id: this.nextId("session"), revokedAt: null, ...data };
      this.sessions.set(row.id, row);
      return row;
    },
    findUnique: async ({ where }: { where: Where }) => {
      const session = this.find(this.sessions, where);
      if (!session) return null;
      return { ...session, user: this.users.get(session.userId) };
    },
    updateMany: async ({ where, data }: { where: Where; data: Row }) => {
      const rows = [...this.sessions.values()].filter((row) => this.matches(row, where));
      for (const row of rows) this.apply(row, data);
      return { count: rows.length };
    }
  };

  readonly telegramUpdate = {
    createMany: async ({ data }: { data: { updateId: bigint } }) => {
      const id = data.updateId.toString();
      if (this.telegramUpdates.has(id)) return { count: 0 };
      this.telegramUpdates.add(id);
      return { count: 1 };
    }
  };

  async $queryRaw<T = unknown>(): Promise<T> {
    return [] as T;
  }

  async $transaction<T>(callback: (tx: this) => Promise<T>): Promise<T> {
    return callback(this);
  }
}

async function harness(demoTelegramOnlyAuth = false) {
  const db = new MemoryPrisma();
  const emails: Array<{ code: string; to: string }> = [];
  let opaqueSequence = 0;
  let otpSequence = 0;
  let sessionSequence = 0;
  const opaqueId = () => {
    opaqueSequence += 1;
    return String(opaqueSequence).padStart(43, "0");
  };
  const generateOtpCode = () => {
    otpSequence += 1;
    return String(111_110 + otpSequence);
  };
  const fakeHashSession = (secret: string) => `session-hash:${secret}`;
  const fakeDatabase = db as never;
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use("/api/auth", createAuthRouter({
    prisma: fakeDatabase,
    authenticate: createAuthenticator(fakeDatabase, fakeHashSession),
    audit: () => undefined,
    opaqueId,
    sessionSecret: () => `opaque-session-secret-${++sessionSequence}-xxxxxxxx`,
    loginSessionSecret: (requestId) => `demo-session-secret:${requestId}`,
    hashSessionSecret: fakeHashSession,
    sessionExpiresAt: (rememberMe: boolean) => new Date(Date.now() + (rememberMe ? 30 : 1) * 86_400_000),
    setSessionCookie: (res, secret, expiresAt) => {
      res.cookie("auth_session", secret, { httpOnly: true, expires: expiresAt });
    },
    clearSessionCookie: (res) => res.clearCookie("auth_session"),
    generateOtpCode,
    hashOtp: async (code) => `otp-hash:${code}`,
    verifyOtpHash: async (hash, code) => hash === `otp-hash:${code}`,
    sendOtpEmail: async (to, code) => { emails.push({ to, code }); },
    hashPassword: async () => "unused",
    verifyPassword: async (hash, password) => hash === "valid-password-hash" && password === "correct-password",
    sendApprovalMessage: async () => undefined,
    demoTelegramOnlyAuth
  }));
  app.use("/api/telegram", createTelegramRouter({
    prisma: fakeDatabase,
    env: { ...env, DEMO_TELEGRAM_ONLY_AUTH: demoTelegramOnlyAuth },
    audit: () => undefined,
    opaqueId,
    generateOtpCode,
    hashOtp: async (code) => `otp-hash:${code}`,
    sendOtpEmail: async (to, code) => { emails.push({ to, code }); },
    answerCallback: async () => undefined,
    registerWebhook: async () => undefined
  }));
  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const status = typeof error === "object" && error !== null && "status" in error
      ? Number(error.status)
      : 500;
    res.status(status).json({ error: error instanceof Error ? error.message : "error" });
  });

  const server = app.listen(0);
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No test HTTP port");
  const baseUrl = `http://127.0.0.1:${address.port}`;

  async function request(path: string, method = "GET", body?: unknown, headers: Record<string, string> = {}) {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        ...(body === undefined ? {} : { "content-type": "application/json" }),
        ...headers
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) })
    });
    const text = response.status === 204 ? "" : await response.text();
    return { response, body: text ? JSON.parse(text) as Row : {} };
  }

  const post = (path: string, body: unknown) =>
    request(path, "POST", body, { origin: env.APP_ORIGIN });
  const loginStatus = (requestId: string) =>
    request(`/api/auth/login-status/${requestId}`, "GET", undefined, { origin: env.APP_ORIGIN });
  const webhook = (update_id: number, data: string, fromId = 4242) =>
    request("/api/telegram/webhook", "POST", {
      update_id,
      callback_query: { id: `query-${update_id}`, from: { id: fromId }, data }
    }, { "x-telegram-bot-api-secret-token": env.TELEGRAM_WEBHOOK_SECRET, "content-type": "application/json" });

  return {
    db,
    emails,
    request,
    post,
    loginStatus,
    webhook,
    async close() {
      server.close();
      await once(server, "close");
    }
  };
}

test("Telegram-only demo approval issues a session without email OTP", async () => {
  const h = await harness(true);
  try {
    const login = await h.post("/api/auth/login", { userId: "alice", password: "correct-password", rememberMe: true });
    assert.equal(login.response.status, 202);
    const loginId = login.body.requestId as string;
    await h.webhook(70, `la:a:${loginId}`);
    assert.equal(h.emails.length, 0);
    assert.equal(h.db.otpVerifications.size, 0);

    const beforeApproval = await h.loginStatus(loginId);
    assert.equal(beforeApproval.body.status, "approved");
    assert.equal(beforeApproval.body.sessionEstablished, true);
    const cookieHeader = beforeApproval.response.headers.get("set-cookie");
    assert.ok(cookieHeader);
    const cookie = cookieHeader!.split(";")[0]!;
    assert.deepEqual((await h.request("/api/auth/me", "GET", undefined, { cookie })).body, { userId: "alice" });
    assert.equal(h.db.sessions.size, 1);

    const subsequentPoll = await h.loginStatus(loginId);
    assert.equal(subsequentPoll.body.sessionEstablished, true);
    assert.equal(subsequentPoll.response.headers.get("set-cookie")?.split(";")[0], cookie);
    assert.equal(h.db.sessions.size, 1);

    const logout = await h.request("/api/auth/logout", "POST", {}, { origin: env.APP_ORIGIN, cookie });
    assert.equal(logout.response.status, 204);
    const afterLogoutPoll = await h.loginStatus(loginId);
    assert.equal(afterLogoutPoll.body.sessionEstablished, false);
    assert.equal(afterLogoutPoll.response.headers.get("set-cookie"), null);

    for (const [path, body] of [
      ["/api/auth/otp/verify", { requestId: loginId, code: "123456" }],
      ["/api/auth/otp/resend", { requestId: loginId }],
      ["/api/auth/otp/cancel", { requestId: loginId }]
    ] as const) {
      const disabled = await h.post(path, body);
      assert.equal(disabled.response.status, 409);
      assert.match(disabled.body.error, /disabled in Telegram-only demo mode/i);
    }
    const otpStatus = await h.request(`/api/auth/otp-status/${loginId}`, "GET", undefined, { origin: env.APP_ORIGIN });
    assert.equal(otpStatus.response.status, 409);
    assert.match(otpStatus.body.error, /disabled in Telegram-only demo mode/i);
  } finally {
    await h.close();
  }
});

test("credentials, rejection, expiry, unauthorized and replayed callbacks", async () => {
  const h = await harness();
  try {
    assert.equal((await h.post("/api/auth/login", { userId: "alice", password: "wrong" })).response.status, 401);
    assert.equal((await h.post("/api/auth/login", { userId: "missing", password: "wrong" })).response.status, 401);
    h.db.users.set("user-2", {
      id: "user-2",
      userId: "unverified",
      email: "unverified@test.invalid",
      passwordHash: "valid-password-hash",
      emailVerified: false,
      active: true
    });
    assert.equal((await h.post("/api/auth/login", { userId: "unverified", password: "correct-password" })).response.status, 401);

    const valid = await h.post("/api/auth/login", { userId: "alice", password: "correct-password" });
    assert.equal(valid.response.status, 202);
    const loginId = valid.body.requestId as string;
    assert.equal((await h.request(`/api/auth/login-status/${loginId}`)).body.status, "pending");

    const unauthorized = await h.webhook(1, `la:a:${loginId}`, 7);
    assert.equal(unauthorized.response.status, 200);
    assert.equal((await h.request(`/api/auth/login-status/${loginId}`)).body.status, "pending");
    await h.webhook(1, `la:a:${loginId}`); // duplicate update IDs are ignored, even with a changed payload.
    assert.equal((await h.request(`/api/auth/login-status/${loginId}`)).body.status, "pending");

    await h.webhook(2, `la:r:${loginId}`);
    assert.equal((await h.request(`/api/auth/login-status/${loginId}`)).body.status, "rejected");
    const repeatedCancel = await h.post("/api/auth/login/cancel", { requestId: loginId });
    assert.deepEqual(repeatedCancel.body, { cancelled: false, status: "rejected" });
    assert.deepEqual((await h.post("/api/auth/login/cancel", { requestId: loginId })).body, repeatedCancel.body);

    const expiring = await h.post("/api/auth/login", { userId: "alice", password: "correct-password" });
    const expiringId = expiring.body.requestId as string;
    const row = [...h.db.loginApprovals.values()].find((approval) => approval.publicId === expiringId)!;
    row.expiresAt = new Date(Date.now() - 1_000);
    assert.equal((await h.request(`/api/auth/login-status/${expiringId}`)).body.status, "expired");
    assert.deepEqual((await h.post("/api/auth/login/cancel", { requestId: expiringId })).body, {
      cancelled: false,
      status: "expired"
    });
  } finally {
    await h.close();
  }
});

test("OTP incorrect, expired, resend, final approval, duplicate callbacks and session access", async () => {
  const h = await harness();
  try {
    assert.equal((await h.request("/api/auth/me")).response.status, 401);
    const login = await h.post("/api/auth/login", {
      userId: "alice",
      password: "correct-password",
      rememberMe: true
    });
    const loginId = login.body.requestId as string;
    await h.webhook(10, `la:a:${loginId}`);
    const firstCode = h.emails.at(-1)!.code;
    assert.equal((await h.post("/api/auth/otp/resend", { requestId: loginId })).response.status, 429);

    assert.equal((await h.post("/api/auth/otp/verify", { requestId: loginId, code: "000000" })).response.status, 400);

    const currentVerification = [...h.db.otpVerifications.values()].find((row) => row.loginApprovalId ===
      [...h.db.loginApprovals.values()].find((row) => row.publicId === loginId)!.id)!;
    currentVerification.expiresAt = new Date(Date.now() - 1_000);
    currentVerification.createdAt = new Date(Date.now() - 31_000);
    assert.equal((await h.post("/api/auth/otp/verify", { requestId: loginId, code: firstCode })).response.status, 400);

    assert.equal((await h.post("/api/auth/otp/resend", { requestId: loginId })).response.status, 202);
    const resentCode = h.emails.at(-1)!.code;
    const verified = await h.post("/api/auth/otp/verify", { requestId: loginId, code: resentCode });
    assert.equal(verified.response.status, 202);
    assert.equal(typeof verified.body.requestId, "string");
    assert.ok(verified.body.expiresAt);
    const otpApprovalId = verified.body.requestId as string;
    const pending = await h.request(`/api/auth/otp-status/${otpApprovalId}`, "GET", undefined, {
      origin: env.APP_ORIGIN
    });
    assert.equal(pending.body.status, "pending");
    assert.equal(pending.response.headers.get("set-cookie"), null);

    await h.webhook(11, `oa:a:${otpApprovalId}`, 7);
    assert.equal((await h.request(`/api/auth/otp-status/${otpApprovalId}`, "GET", undefined, {
      origin: env.APP_ORIGIN
    })).body.status, "pending");
    await h.webhook(11, `oa:a:${otpApprovalId}`); // rejected as a replay of the unauthorized update.
    assert.equal((await h.request(`/api/auth/otp-status/${otpApprovalId}`, "GET", undefined, {
      origin: env.APP_ORIGIN
    })).body.status, "pending");

    await h.webhook(12, `oa:a:${otpApprovalId}`);
    await h.webhook(12, `oa:r:${otpApprovalId}`);
    assert.deepEqual((await h.post("/api/auth/login/cancel", { requestId: loginId })).body, {
      cancelled: false,
      status: "approved"
    });
    const approvedPoll = await h.request(`/api/auth/otp-status/${otpApprovalId}`, "GET", undefined, {
      origin: env.APP_ORIGIN
    });
    assert.equal(approvedPoll.body.status, "approved");
    const setCookie = approvedPoll.response.headers.get("set-cookie");
    assert.ok(setCookie);
    const cookie = setCookie!.split(";")[0]!;
    const me = await h.request("/api/auth/me", "GET", undefined, { cookie });
    assert.deepEqual(me.body, { userId: "alice" });
    assert.equal(h.db.sessions.size, 1);
  } finally {
    await h.close();
  }
});

test("login cancellation after first approval invalidates OTP and blocks final approval/session", async () => {
  const h = await harness();
  try {
    const login = await h.post("/api/auth/login", { userId: "alice", password: "correct-password" });
    const loginId = login.body.requestId as string;
    await h.webhook(20, `la:a:${loginId}`);
    const code = h.emails.at(-1)!.code;
    const submitted = await h.post("/api/auth/otp/verify", { requestId: loginId, code });
    const otpApprovalId = submitted.body.requestId as string;

    assert.deepEqual(await (await h.post("/api/auth/login/cancel", { requestId: loginId })).body, {
      cancelled: true,
      status: "cancelled"
    });
    assert.deepEqual(await (await h.post("/api/auth/login/cancel", { requestId: loginId })).body, {
      cancelled: true,
      status: "cancelled"
    });
    assert.equal((await h.request(`/api/auth/login-status/${loginId}`)).body.status, "cancelled");
    assert.equal((await h.request(`/api/auth/otp-status/${otpApprovalId}`, "GET", undefined, {
      origin: env.APP_ORIGIN
    })).body.status, "cancelled");
    assert.equal((await h.post("/api/auth/otp/verify", { requestId: loginId, code })).response.status, 400);

    await h.webhook(21, `oa:a:${otpApprovalId}`);
    const afterCallback = await h.request(`/api/auth/otp-status/${otpApprovalId}`, "GET", undefined, {
      origin: env.APP_ORIGIN
    });
    assert.equal(afterCallback.body.status, "cancelled");
    assert.equal(afterCallback.response.headers.get("set-cookie"), null);
    assert.equal(h.db.sessions.size, 0);
  } finally {
    await h.close();
  }
});

test("OTP rejection is terminal and does not issue a session cookie", async () => {
  const h = await harness();
  try {
    const login = await h.post("/api/auth/login", { userId: "alice", password: "correct-password" });
    const loginId = login.body.requestId as string;
    await h.webhook(30, `la:a:${loginId}`);
    const code = h.emails.at(-1)!.code;
    const submitted = await h.post("/api/auth/otp/verify", { requestId: loginId, code });
    const otpApprovalId = submitted.body.requestId as string;
    await h.webhook(31, `oa:r:${otpApprovalId}`);
    const rejected = await h.request(`/api/auth/otp-status/${otpApprovalId}`, "GET", undefined, {
      origin: env.APP_ORIGIN
    });
    assert.equal(rejected.body.status, "rejected");
    assert.equal(rejected.response.headers.get("set-cookie"), null);
    assert.deepEqual((await h.post("/api/auth/otp/cancel", { requestId: otpApprovalId })).body, {
      cancelled: false,
      status: "rejected"
    });
    assert.equal(h.db.sessions.size, 0);
  } finally {
    await h.close();
  }
});

test("OTP approval expiry and cancellation are terminal and cannot create a session", async () => {
  const h = await harness();
  try {
    const login = await h.post("/api/auth/login", { userId: "alice", password: "correct-password" });
    const loginId = login.body.requestId as string;
    await h.webhook(40, `la:a:${loginId}`);
    const code = h.emails.at(-1)!.code;
    const submitted = await h.post("/api/auth/otp/verify", { requestId: loginId, code });
    const otpApprovalId = submitted.body.requestId as string;

    assert.deepEqual((await h.post("/api/auth/otp/cancel", { requestId: otpApprovalId })).body, {
      cancelled: true,
      status: "cancelled"
    });
    assert.deepEqual((await h.post("/api/auth/otp/cancel", { requestId: otpApprovalId })).body, {
      cancelled: true,
      status: "cancelled"
    });
    await h.webhook(41, `oa:a:${otpApprovalId}`);
    const cancelled = await h.request(`/api/auth/otp-status/${otpApprovalId}`, "GET", undefined, {
      origin: env.APP_ORIGIN
    });
    assert.equal(cancelled.body.status, "cancelled");
    assert.equal(cancelled.response.headers.get("set-cookie"), null);
    assert.equal(h.db.sessions.size, 0);

    const anotherLogin = await h.post("/api/auth/login", { userId: "alice", password: "correct-password" });
    const anotherLoginId = anotherLogin.body.requestId as string;
    await h.webhook(42, `la:a:${anotherLoginId}`);
    const anotherCode = h.emails.at(-1)!.code;
    const anotherSubmit = await h.post("/api/auth/otp/verify", { requestId: anotherLoginId, code: anotherCode });
    const expiringId = anotherSubmit.body.requestId as string;
    const row = [...h.db.otpApprovals.values()].find((approval) => approval.publicId === expiringId)!;
    row.expiresAt = new Date(Date.now() - 1_000);
    const expired = await h.request(`/api/auth/otp-status/${expiringId}`, "GET", undefined, {
      origin: env.APP_ORIGIN
    });
    assert.equal(expired.body.status, "expired");
    assert.equal(expired.response.headers.get("set-cookie"), null);
    assert.deepEqual((await h.post("/api/auth/otp/cancel", { requestId: expiringId })).body, {
      cancelled: false,
      status: "expired"
    });
  } finally {
    await h.close();
  }
});
