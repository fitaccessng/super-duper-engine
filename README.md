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

## Journal and publishing

- Read public articles at `/blog`; article pages use their own SEO title and description, canonical URL, Open Graph/Twitter metadata, and BlogPosting structured data.
- Admins sign in at `/admin/login`. Admin registration at `/admin/signup` requires a single-use invitation created by an operator; public visitors cannot self-assign admin access.
- The publishing studio supports Markdown editing and preview, drafts, publishing, and editable search metadata. Drafts remain private.
- See [backend/README.md](./backend/README.md) for creating administrator invitations and configuring the public sitemap and robots directives.

Authentication and administrator routes remain `noindex`; public journal pages are server-rendered with indexable metadata and article text. The backend serves crawler-ready HTML for `GET /blog` and `GET /blog/:slug`, including canonical, robots, Open Graph/Twitter metadata, safe Markdown-derived article HTML, and BlogPosting structured data. It returns published content only; missing/draft articles return `404` and `noindex`.

The frontend `index.html` intentionally has a site-wide `noindex` tag. The production Docker image serves the frontend SPA, API, and crawler-rendered blog pages from one Express origin, with `/blog`, `/blog/*`, `/robots.txt`, and `/sitemap.xml` handled before the SPA fallback. If you deploy the frontend and backend separately, your reverse proxy/CDN must preserve this routing order; otherwise crawlers will see the noindex SPA shell instead of article HTML.

Example Nginx routing (replace `backend:3000` with the private backend upstream; HTTPS should terminate at the trusted proxy):

```nginx
location = /blog {
    proxy_pass http://backend:3000/blog;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
}
location ^~ /blog/ {
    proxy_pass http://backend:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
}
location = /robots.txt {
    proxy_pass http://backend:3000/robots.txt;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
}
location = /sitemap.xml {
    proxy_pass http://backend:3000/sitemap.xml;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
}
location ^~ /api/ {
    proxy_pass http://backend:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
}
location / {
    try_files $uri $uri/ /index.html;
}
```

Set backend `TRUSTED_PROXIES` only to the actual reverse-proxy IPs and `APP_ORIGIN` to the canonical public HTTPS origin. For local crawler/HTML checks, request `http://localhost:3000/blog` directly; Vite's existing dev proxy only forwards `/api`. The frontend can continue using the blog APIs for interactive/admin features, while these backend HTML routes are the canonical crawlable public pages.

## Deploying with DockHive Drone

Connect this repository in DockHive and ask Drone to deploy the root `Dockerfile`. It builds both apps into one service: Express serves the Vite SPA, API, and indexable blog pages on port `3000`. Container startup applies committed Prisma migrations before starting the API. Configure DockHive's service port as `3000` and use the generated public HTTPS origin for `APP_ORIGIN`.

If DockHive reports that a region is not accepting new apps, select `global-1` for the new app. For the CLI, set it as the default with `hivepod config set region global-1`, or pass `--region global-1` to `hivepod deploy`. This CLI setting does not change an existing app's region; in the DockHive dashboard, choose `global-1` in the deployment's region selector.

Add these values in DockHive's encrypted app environment settings; do not commit them or copy local `.env` files into the deployment:

- `APP_ORIGIN`: the exact public origin, for example `https://your-app.dockhive.app` (no path or trailing slash).
- `DATABASE_URL`: the production PostgreSQL URL; rotate any database password previously shared in chat.
- `APP_SECRET`: unique random secret of at least 32 characters.
- `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `TELEGRAM_ADMIN_USER_ID`.
- `TELEGRAM_WEBHOOK_SECRET`: random value matching `[A-Za-z0-9_-]`, at least 32 characters.
- `TELEGRAM_WEBHOOK_URL`: `${APP_ORIGIN}/api/telegram/webhook`.
- `TELEGRAM_SETUP_TOKEN`: separate random secret of at least 32 characters.
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`.
- `PORT=3000` if DockHive does not inject the service port automatically.
- `TRUSTED_PROXIES`: only the actual DockHive ingress/proxy IPs if it terminates HTTPS before forwarding to the container; obtain the values from DockHive rather than trusting arbitrary forwarded headers.

The Docker build accepts `VITE_SUPPORT_EMAIL` as a build argument (defaults to `support@example.com`). After Drone deploys and provides the public URL, configure the Telegram webhook by calling `POST /api/telegram/set-webhook` with the `X-Telegram-Setup-Token` header from a trusted operator environment. Do not place that token in a URL or browser code.

Before deploying, ensure the database password and any previously disclosed bot token have been rotated. The container applies database migrations on startup; keep production backups and avoid running multiple application versions with incompatible schema changes concurrently.

## Deploying on Railway

Deploy the repository root using the included `Dockerfile` (Railway detects it automatically). The container builds and serves both frontend and backend, applies Prisma migrations before server startup, and uses Railway's injected `PORT`. The Railway health check is configured at `/healthz`; that lightweight endpoint is intentionally available before the HTTPS-forwarding check.

Set the same required backend environment variables listed above in Railway's service Variables. Also set `TRUST_PROXY_HOPS=1` so Express recognizes Railway's single trusted ingress proxy and sees the original HTTPS scheme. Do not set `TRUSTED_PROXIES` at the same time. Set `APP_ORIGIN` to the exact Railway public HTTPS origin and `TELEGRAM_WEBHOOK_URL` to `${APP_ORIGIN}/api/telegram/webhook`. Keep `DATABASE_URL` reachable from Railway and rotate credentials previously shared in chat.

If Railway still shows “Application failed to respond”, inspect the deployment's **Build Logs** and **Deploy Logs**. Startup validates all required variables before it binds the port, then runs `prisma migrate deploy`; a missing environment variable or an unreachable PostgreSQL server will cause startup to exit. Confirm the logs show `server.started`, the service is listening on Railway's injected `PORT`, and the `/healthz` check returns HTTP 200. Never paste secret values when sharing logs.

## Deploying on Vercel

The root `vercel.json` builds the Vite frontend as static output and routes `/api/*`, crawler-facing blog pages, `robots.txt`, `sitemap.xml`, and `/healthz` to one Express serverless function. Other client routes fall back to the SPA. The function skips Express static-file serving because Vercel serves `frontend/dist` directly.

From the project root, authenticate and link the project in your own Vercel account:

```sh
npx vercel login
npx vercel link
```

In the linked Vercel project's encrypted Environment Variables, configure `NODE_ENV=production`, `APP_ORIGIN`, `DATABASE_URL`, `APP_SECRET`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `TELEGRAM_ADMIN_USER_ID`, `TELEGRAM_WEBHOOK_SECRET`, `TELEGRAM_WEBHOOK_URL`, `TELEGRAM_SETUP_TOKEN`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, and `SMTP_FROM`. Also set `TRUST_PROXY_HOPS=1`; do not set `TRUSTED_PROXIES`. Set `APP_ORIGIN` to the exact public HTTPS origin assigned to the Vercel project and `TELEGRAM_WEBHOOK_URL` to `${APP_ORIGIN}/api/telegram/webhook`. Keep all credentials in Vercel's environment settings; `.vercelignore` excludes local `.env` files.

Deploy from your authenticated terminal after setting the variables:

```sh
npx vercel deploy --prod
```

The production PostgreSQL database must already have the Prisma migrations applied; migrations must not run on serverless cold starts. Run future migrations once as a release operation from a trusted environment. After deployment, verify `/healthz`, `/api/auth/me`, `/blog`, `/robots.txt`, and `/sitemap.xml`. If a function fails, inspect Vercel Function Logs for missing runtime variables or database connectivity and redact secrets before sharing logs.

## Telegram-only demo authentication

Production/default authentication remains unchanged: a valid password starts a Telegram administrator review; after approval, the user must verify an email OTP and receive a second Telegram approval before a session is issued. SMTP configuration remains required in this mode.

For a demo only, set `DEMO_TELEGRAM_ONLY_AUTH=true`. A valid password login still requires approval from the configured Telegram administrator; that approval becomes the final step, and the browser receives its session while polling the approved login. Do not configure SMTP in this mode. The database, `APP_ORIGIN`, `APP_SECRET`, Telegram bot/chat/admin IDs, webhook secret, webhook URL, and setup token remain required and validated at startup. The flag defaults to `false`; remove or set it to `false` to restore the production flow.

This mode intentionally removes email OTP as an independent verification step and is less secure than the default. Use it only for controlled demos—not production or accounts requiring production-grade multi-factor authentication. OTP API endpoints return HTTP 409 while the demo flag is enabled; old email-OTP approvals cannot be completed in demo mode.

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
