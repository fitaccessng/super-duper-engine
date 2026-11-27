# Netx 360+ Approval Authentication

A production-style authentication application with a React/Vite/TypeScript frontend and an Express/TypeScript API. Sign-in requires a registered account, Telegram administrator approval, email OTP verification, and a second Telegram approval before the server creates an HttpOnly session. Public registration is intentionally disabled; user accounts are provisioned by an operator.

## Requirements

- Node.js 20+
- PostgreSQL
- A Telegram bot and an administrator Telegram account
- SMTP credentials for delivery to each provisioned user's verified email address

## Local setup

1. Copy `backend/.env.example` to `backend/.env` (or copy the root `.env.example` there) and fill the required database, Telegram, and SMTP settings. Generate unique random values for `APP_SECRET`, `TELEGRAM_WEBHOOK_SECRET`, and `TELEGRAM_SETUP_TOKEN`. Never commit `.env` files.
2. Create the PostgreSQL database and apply migrations:

   ```sh
   cd backend
   npm ci
   npm run db:migrate
   ```

3. Provision a user only after verifying that the email address belongs to the account holder. The CLI asks for the password twice without echoing it; user IDs may contain ASCII letters, digits, `.`, `_`, `@`, and `-`. Never pass passwords as command-line arguments:

   ```sh
   npm run user:create -- --user-id=alice --email=alice@example.com --confirm-email-verified
   ```

4. Start the API in one terminal:

   ```sh
   cd backend
   npm run dev
   ```

5. In another terminal, install and start the frontend:

   ```sh
   cd frontend
   npm ci
   npm run dev
   ```

The Vite development server proxies `/api` to `http://localhost:3000`. The browser API base defaults to the current origin; serve the frontend and API on the same origin in production and leave `VITE_API_BASE_URL` empty. Configure `VITE_SUPPORT_EMAIL` with your actual support contact before deployment.

## Telegram setup

Set `TELEGRAM_BOT_TOKEN` to the bot token and `TELEGRAM_CHAT_ID` to the private chat or controlled group where approval messages should appear. Configure `TELEGRAM_ADMIN_USER_ID` separately with the administrator's numeric Telegram user ID; every callback is checked against the callback sender, not just the destination chat. The administrator must have opened the bot, or joined the configured group, before notifications can be delivered.

For a deployed service, set `TELEGRAM_WEBHOOK_URL` to the public HTTPS URL ending in `/api/telegram/webhook`. Keep `TELEGRAM_WEBHOOK_SECRET` and `TELEGRAM_SETUP_TOKEN` private. From a trusted operator environment, call `POST /api/telegram/set-webhook` with the `X-Telegram-Setup-Token` header. The webhook validates Telegram's `X-Telegram-Bot-Api-Secret-Token` header, authorized administrator identity, request expiry, pending state, and replayed update IDs before it changes approval state.

## API outline

All routes are served under `/api`. Request IDs are random opaque public identifiers, distinct from database IDs.

| Method and path | Purpose |
|---|---|
| `POST /api/auth/login` | Validate credentials and create a pending Telegram login approval |
| `GET /api/auth/login-status/:requestId` | Poll login approval |
| `POST /api/auth/login/cancel` | Cancel a pending or first-stage-approved login |
| `POST /api/auth/otp/verify` | Validate the email OTP and create a pending final approval |
| `POST /api/auth/otp/resend` | Resend an OTP with server-enforced cooldown and rate limits |
| `POST /api/auth/otp/cancel` | Cancel a pending final approval |
| `GET /api/auth/otp-status/:requestId` | Poll final approval; creates the session cookie after approval |
| `GET /api/auth/me` | Return the authenticated user's profile |
| `POST /api/auth/logout` | Revoke the current session |
| `POST /api/telegram/webhook` | Receive Telegram callback updates |
| `POST /api/telegram/set-webhook` | Register the configured Telegram webhook (operator secret required) |

See [backend/README.md](./backend/README.md) for request/response details, environment configuration, expiry behavior, and security notes.

## Search and link previews

The frontend sets page-specific titles and descriptions and provides Open Graph and Twitter card metadata. Since this application contains private authentication flows rather than public content, all routes are marked `noindex` and `robots.txt` disallows crawling. Do not remove these privacy directives unless the app is intentionally redesigned to include public, indexable pages.

## Scripts and validation

```sh
cd backend
npm run dev
npm run build
npm run typecheck
npm test
npm run db:migrate

cd ../frontend
npm run dev
npm run build
npm run typecheck
```

Backend tests exercise the HTTP workflow with an in-memory Prisma-compatible fake and mocked Argon2/SMTP/Telegram boundaries. They do not substitute for running PostgreSQL locking and migrations or verifying live provider delivery. Configure PostgreSQL, Telegram, SMTP, a public HTTPS webhook URL, and production HTTPS before deployment. For production, serve the SPA and API on the same origin, set `APP_ORIGIN` to that HTTPS origin, and configure `TRUSTED_PROXIES` only for known reverse-proxy IPs.

## Security notes

- Argon2id hashes are used for passwords and OTPs. OTPs are sent only by SMTP and are never logged or sent to Telegram.
- Session secrets are random, stored server-side only as keyed hashes, and transported in `HttpOnly`, `SameSite=Strict` cookies (`Secure` in production).
- Login, OTP, and approval requests expire. OTP verification attempts and resend frequency are limited; Telegram callbacks are authorized and atomically transitioned.
- Do not enable public registration or expose the Telegram setup token. Configure secrets through your deployment secret manager rather than source control.
