import express, { type ErrorRequestHandler } from "express";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import { env, isProduction } from "./config/env.js";
import { audit } from "./lib/audit.js";
import { HttpError } from "./lib/http.js";
import authRouter from "./routes/auth.js";
import telegramRouter from "./routes/telegram.js";

export const app = express();

if (env.TRUSTED_PROXIES) {
  const proxies = env.TRUSTED_PROXIES.split(",").map((entry) => entry.trim()).filter(Boolean);
  app.set("trust proxy", proxies);
}

app.disable("x-powered-by");
app.use(helmet());
app.use((req, _res, next) => {
  if (isProduction && !req.secure) {
    next(new HttpError(426, "HTTPS is required."));
    return;
  }
  next();
});
app.use(express.json({ limit: "16kb", strict: true }));
app.use(cookieParser());

app.get("/healthz", (_req, res) => {
  res.json({ status: "ok" });
});
app.use("/api/auth", authRouter);
app.use("/api/telegram", telegramRouter);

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
