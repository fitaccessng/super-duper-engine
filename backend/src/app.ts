import express, { type ErrorRequestHandler, type RequestHandler } from "express";
import cookieParser from "cookie-parser";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { env, isProduction } from "./config/env.js";
import { audit } from "./lib/audit.js";
import { HttpError } from "./lib/http.js";
import authRouter from "./routes/auth.js";
import telegramRouter from "./routes/telegram.js";
import blogRouter from "./routes/blog.js";
import { robotsHandler, sitemapHandler } from "./routes/blog-public.js";
import blogHtmlRouter from "./routes/blog-html.js";

export const app = express();
const helmetModule: unknown = createRequire(import.meta.url)("helmet");
function isHelmetFactory(value: unknown): value is () => RequestHandler {
  return typeof value === "function";
}
if (!isHelmetFactory(helmetModule)) {
  throw new TypeError("Helmet did not export a middleware factory.");
}
const helmet = helmetModule;

if (env.TRUST_PROXY_HOPS !== undefined) {
  app.set("trust proxy", env.TRUST_PROXY_HOPS);
} else if (env.TRUSTED_PROXIES) {
  const proxies = env.TRUSTED_PROXIES.split(",").map((entry) => entry.trim()).filter(Boolean);
  app.set("trust proxy", proxies);
}

app.disable("x-powered-by");
app.use(helmet());
app.get("/healthz", (_req, res) => {
  res.json({ status: "ok" });
});
app.use((req, _res, next) => {
  if (isProduction && !req.secure) {
    next(new HttpError(426, "HTTPS is required."));
    return;
  }
  next();
});
app.use(express.json({ limit: "128kb", strict: true }));
app.use(cookieParser());

app.get("/robots.txt", robotsHandler);
app.get("/sitemap.xml", sitemapHandler);
app.use("/api/auth", authRouter);
app.use("/api/telegram", telegramRouter);
app.use("/api/blog", blogRouter);
app.use(blogHtmlRouter);

if (isProduction && process.env.VERCEL !== "1") {
  const frontendDist = resolve(dirname(fileURLToPath(import.meta.url)), "../../frontend/dist");
  app.use(express.static(frontendDist, { index: false, maxAge: "1h" }));
  app.use((req, res, next) => {
    if (req.method !== "GET" || req.path === "/api" || req.path.startsWith("/api/")) {
      next();
      return;
    }
    res.sendFile(resolve(frontendDist, "index.html"), (error) => {
      if (error) next(error);
    });
  });
}

app.use((_req, res) => {
  res.status(404).json({ error: "Not found." });
});

const errorHandler: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
  if (error instanceof HttpError) {
    res.status(error.status).json({ error: error.message });
    return;
  }
  if (
    typeof error === "object" &&
    error !== null &&
    "type" in error &&
    error.type === "entity.parse.failed"
  ) {
    res.status(400).json({ error: "Invalid request." });
    return;
  }
  audit("http.request_failed");
  res.status(500).json({ error: "Internal server error." });
};
app.use(errorHandler);
