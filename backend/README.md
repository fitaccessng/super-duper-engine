# Approval-based authentication backend

Express 5 + TypeScript backend for password, administrator approval, email OTP, a second administrator approval, and an HttpOnly session cookie. There is deliberately **no public account creation endpoint**. Use the local CLI to provision accounts.

## Requirements and setup

- Node.js 20+
- PostgreSQL
- A Telegram bot, with the configured administrator having opened the bot at least once
- SMTP credentials capable of sending mail

Configure `TELEGRAM_BOT_TOKEN` for Bot API authentication and `TELEGRAM_CHAT_ID` as the destination for approval notifications (a private chat or controlled group; group IDs may be negative). Separately configure the positive `TELEGRAM_ADMIN_USER_ID`: callback authorization checks Telegram's `from.id` against this user ID. The destination chat ID is not used as the authorization identity.

From this directory:

```sh
npm install
cp .env.example .env
# Fill every required value in .env; use random values for APP_SECRET,
# TELEGRAM_WEBHOOK_SECRET, and TELEGRAM_SETUP_TOKEN.
npm run db:migrate
npm run dev
```

`npm run build`, `npm run typecheck`, and `npm test` do not require a live database or external credentials. Runtime and migration commands require the configured PostgreSQL connection. All runtime configuration, including SMTP and Telegram, is validated at startup.

The backend listens on port `3000` by default (`PORT` overrides it). The local Vite development server should proxy `/api` to `http://localhost:3000` so browser requests remain same-origin. In production, serve the frontend and API on the same origin, use HTTPS, and set `APP_ORIGIN` to that exact origin. If running behind a proxy, configure `TRUSTED_PROXIES` with the proxy IP addresses; never trust arbitrary forwarded headers.

## Provisioning accounts

```sh
npm run user:create -- --user-id=alice --email=alice@example.com --confirm-email-verified
```

The CLI requires `--confirm-email-verified` as an explicit operator attestation that the mailbox has already been verified, then prompts for the password without echoing on a terminal and asks for confirmation. User IDs may contain ASCII letters, digits, `.`, `_`, `@`, and `-`. Password input must never be supplied as a command-line argument. Passwords are stored as Argon2id hashes. Provisioning is performed by an operator with access to the backend host and database; there is no public signup route.

## HTTP API

All JSON requests must use `Content-Type: application/json`. IDs in public API paths/bodies are cryptographically random opaque identifiers, separate from internal database IDs. Approval status values are `pending`, `approved`, `rejected`, `expired`, or `cancelled`; `expiresAt` values are ISO-8601 UTC timestamps.

| Method and path | Request / response |
|---|---|
| `POST /api/auth/login` | `{ "userId", "password", "rememberMe"?: boolean }` → `202 { "requestId", "expiresAt" }`. Omitted `rememberMe` defaults to `false`. Invalid credentials use the same generic `401` error. A Telegram approval request is sent only for a valid active account with a verified email. |
| `GET /api/auth/login-status/:requestId` | `{ "status", "expiresAt" }`. Status includes `cancelled`. Approving in Telegram sends a six-digit OTP to the account email. |
| `POST /api/auth/login/cancel` | `{ "requestId": <login request ID> }` → `{ "cancelled": boolean, "status": <current-status> }`. Cancels a pending login or a first-stage-approved login before any final OTP decision; invalidates its outstanding OTP. |
| `POST /api/auth/otp/verify` | `{ "requestId": <login request ID>, "code" }` → `202 { "requestId": <OTP approval request ID>, "expiresAt" }`. OTPs expire, are single-use, and have five verification attempts. |
| `POST /api/auth/otp/resend` | `{ "requestId": <login request ID> }` → `202 { "status": "sent", "expiresAt", "resendAvailableAt" }`. Enforces a server-side cooldown and an IP rate limit; invalidates the previous OTP and any approval pending for it. |
| `POST /api/auth/otp/cancel` | `{ "requestId": <OTP approval request ID> }` → `{ "cancelled": boolean, "status": <current-status> }`. Cancels only a pending OTP approval. |
| `GET /api/auth/otp-status/:requestId` | `{ "status", "expiresAt" }`. Status includes `cancelled`. When approved, the first successful poll creates the session and sets its cookie on that response. Call `/api/auth/me` for authoritative session state. |
| `GET /api/auth/me` | Authenticated: `{ "userId" }`; otherwise `401`. |
| `POST /api/auth/logout` | Authenticated, exact configured `Origin` required; revokes the session and clears its cookie; `204`. |
| `POST /api/telegram/webhook` | Telegram Bot API webhook. Requires Telegram's `X-Telegram-Bot-Api-Secret-Token` header. |
| `POST /api/telegram/set-webhook` | Registers the configured webhook with Telegram. Requires `X-Telegram-Setup-Token`; never expose this token in frontend code. |

Telegram inline callback buttons are accepted only from `TELEGRAM_ADMIN_USER_ID`. Callback update IDs are persisted uniquely for replay protection, and approval transitions use conditional database updates/row locks to prevent duplicate decisions. `/api/telegram/set-webhook` is an operational endpoint; call it from a trusted operator environment after deployment.

Cancellation is idempotent: a cancelled request continues to return `cancelled: true`, while other terminal outcomes return `cancelled: false` with their unchanged status. Once final OTP approval/rejection has occurred, cancelling the login request does not override it. Cancellation and Telegram callback transitions serialize on the login approval row; a successful pre-final cancellation invalidates OTP state and prevents later approval or session creation.

## Security and operations

- Passwords and OTPs use Argon2id. OTP plaintext is sent only to the SMTP delivery function and is never placed in API responses, logs, or Telegram messages. Login is allowed only for active users whose email address has been explicitly verified during operator provisioning.
- Session cookies are opaque, `HttpOnly`, `SameSite=Strict`, path `/`; production cookies are `Secure`. The database stores only an HMAC hash of the cookie secret. Sessions expire and logout revokes them. Normal sessions last `SESSION_TTL_HOURS` (12 hours by default); `rememberMe: true` lasts `REMEMBER_SESSION_TTL_DAYS` (30 days by default, configurable up to 90). This is a finite session lifetime, not permanent device trust.
- Production requests require HTTPS. `Helmet`, bounded JSON parsing, Zod request validation, per-process rate limits, exact-origin protection for state-changing auth requests, generic credential errors, and minimal structured audit events are enabled.
- Rate limiting uses the built-in in-memory store. For multiple backend replicas, configure a shared `express-rate-limit` store at the deployment layer.
- Use TLS for SMTP/API traffic, restrict database and operator access, rotate credentials, and configure database backups/retention. Do not log request bodies, cookies, OTPs, passwords, bot tokens, or setup secrets.
- Audit events intentionally omit credentials and public approval IDs. Monitoring should alert on repeated denial, notification, and internal request failure events.

## Commands

```sh
npm run dev          # development server
npm run build        # Prisma client generation + production TypeScript build
npm run typecheck
npm test
npm run db:migrate   # apply committed Prisma migrations (DATABASE_URL required)
npm run user:create  # provision an account interactively
```

`npm test` includes HTTP-level workflow tests with an in-memory Prisma-compatible fake and mocked Telegram/SMTP/Argon2 boundaries. They cover credential outcomes, approval and expiry, OTP failure/resend/approval/rejection, callback authorization/replay, cancellation, and session access. They do not replace PostgreSQL concurrency/migration tests or live provider delivery tests.
