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

### Blog publishing

Blog administrators are separate from regular application accounts. There is no unrestricted signup endpoint. An operator with database access creates a one-time invitation:

```sh
npm run blog:invite -- --expires-hours=24
```

The CLI stores only a SHA-256 hash of a randomly generated high-entropy invite code; the plaintext is printed once for secure delivery. Codes expire in 1–168 hours (24 by default), and registration consumes a code atomically so concurrent registration attempts cannot reuse it. Do not put codes in source control, URLs, logs, or shell history. Registration creates the admin account; the admin then logs in.

| Method and path | Request / response |
|---|---|
| `POST /api/blog/admin/signup` | `{ "inviteCode", "email", "displayName", "password" }` → `201 { "admin" }`. Requires exact `Origin`; password is 12–128 characters and stored using Argon2id. |
| `POST /api/blog/admin/login` | `{ "email", "password" }` → `{ "admin", "expiresAt" }`; sets a distinct HttpOnly admin session cookie. Invalid credentials return a generic `401`. |
| `GET /api/blog/admin/me` | Admin session profile or `401`. |
| `POST /api/blog/admin/logout` | Requires exact `Origin`, revokes the admin session, clears its cookie; `204`. |
| `GET /api/blog/admin/posts?status=all\|draft\|published&page=1&limit=20` | Authenticated paginated editorial list; draft/published filter optional. |
| `GET /api/blog/admin/posts/:id` | Authenticated editorial detail, including drafts and Markdown source. |
| `POST /api/blog/admin/posts` | Authenticated; creates a post from `{ "title", "slug", "excerpt", "bodyMarkdown", "seoTitle"?, "seoDescription"?, "status": "draft" \| "published" }`. Status defaults to `draft` if omitted. |
| `PATCH /api/blog/admin/posts/:id` | Authenticated; updates supplied post fields, including optional `status`. Slugs must be lowercase kebab-case and unique. |
| `POST /api/blog/admin/posts/:id/publish` | Authenticated; publishes a post. |
| `POST /api/blog/admin/posts/:id/unpublish` | Authenticated; returns a post to draft status. |
| `GET /api/blog/posts?page=1&limit=20` | Public paginated list of published posts only (maximum 50 per page). |
| `GET /api/blog/posts/:slug` | Public published post detail, including `bodyMarkdown`. Drafts return `404`. |
| `GET /sitemap.xml` | Sitemap containing published blog URLs only. Also available at `/api/blog/sitemap.xml`. |
| `GET /robots.txt` | Allows blog pages and disallows admin/auth paths. Also available at `/api/blog/robots.txt`. |
| `GET /blog` | Server-rendered, indexable article listing. |
| `GET /blog/:slug` | Server-rendered published article with SEO/social metadata and HTML-disabled Markdown rendering. Missing or draft content returns a noindex `404`. |

Public post data includes title, slug, excerpt, SEO title/description, author display name, status, and creation/publication dates. API detail responses additionally contain original Markdown source. HTML rendering escapes raw HTML and permits only safe link protocols. The JSON body limit is 128 KiB to accommodate Markdown text.

The former `/api/blog/auth/register|login|me|logout` paths remain available as compatibility aliases. Invite generation is operator-only via CLI; no HTTP invite-generation endpoint is provided. Production reverse proxies must route `/blog`, `/blog/*`, `/api/*`, `/robots.txt`, and `/sitemap.xml` to the backend before the SPA fallback. Otherwise the SPA's global noindex HTML can mask the server-rendered pages; see the root README for an Nginx routing example.

All JSON requests must use `Content-Type: application/json`. Approval workflow IDs are cryptographically random opaque identifiers, separate from internal database IDs; blog content uses human-readable slugs. Approval status values are `pending`, `approved`, `rejected`, `expired`, or `cancelled`; `expiresAt` values are ISO-8601 UTC timestamps.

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
npm run blog:invite  # generate a one-time blog admin invite
```

The blog feature requires applying the new `20261127040000_blog_publishing` migration before use. `APP_ORIGIN` already supplies canonical sitemap URLs and exact-origin checks; no new environment variables are required.

`npm test` includes HTTP-level workflow tests with an in-memory Prisma-compatible fake and mocked Telegram/SMTP/Argon2 boundaries. They cover credential outcomes, approval and expiry, OTP failure/resend/approval/rejection, callback authorization/replay, cancellation, and session access. They do not replace PostgreSQL concurrency/migration tests or live provider delivery tests.
