import "dotenv/config";
import { z } from "zod";

const booleanFromString = z
  .enum(["true", "false"])
  .default("false")
  .transform((value) => value === "true");
const optionalNonEmptyString = z.preprocess(
  (value) => value === "" ? undefined : value,
  z.string().min(1).optional()
);
const optionalPort = z.preprocess(
  (value) => value === "" ? undefined : value,
  z.coerce.number().int().min(1).max(65535).optional()
);

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  APP_ORIGIN: z.string().url().refine((value) => new URL(value).origin === value, "Must be an origin without a path."),
  DATABASE_URL: z.string().min(1),
  APP_SECRET: z.string().min(32).refine(
    (value) => value !== "replace-with-at-least-32-random-characters",
    "Set a unique random secret."
  ),
  SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(720).default(12),
  REMEMBER_SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
  LOGIN_APPROVAL_TTL_MINUTES: z.coerce.number().int().min(1).max(60).default(10),
  OTP_TTL_MINUTES: z.coerce.number().int().min(1).max(15).default(5),
  OTP_APPROVAL_TTL_MINUTES: z.coerce.number().int().min(1).max(60).default(10),
  OTP_RESEND_COOLDOWN_SECONDS: z.coerce.number().int().min(1).max(3600).default(30),
  DEMO_TELEGRAM_ONLY_AUTH: booleanFromString,
  TELEGRAM_BOT_TOKEN: z.string().min(1),
  TELEGRAM_CHAT_ID: z.string().regex(/^-?\d+$/),
  TELEGRAM_ADMIN_USER_ID: z.string().regex(/^\d+$/),
  TELEGRAM_WEBHOOK_SECRET: z.string().regex(/^[A-Za-z0-9_-]{32,256}$/),
  TELEGRAM_WEBHOOK_URL: z.string().url()
    .refine((value) => value.startsWith("https://"))
    .refine((value) => !new URL(value).hostname.endsWith(".example.com") && new URL(value).hostname !== "example.com"),
  TELEGRAM_SETUP_TOKEN: z.string().min(32),
  SMTP_HOST: optionalNonEmptyString,
  SMTP_PORT: optionalPort,
  SMTP_SECURE: z.preprocess((value) => value === "" ? undefined : value, booleanFromString),
  SMTP_USER: optionalNonEmptyString,
  SMTP_PASSWORD: optionalNonEmptyString,
  SMTP_FROM: z.preprocess((value) => value === "" ? undefined : value, z.string().min(3).optional()),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(1).max(10).optional(),
  TRUSTED_PROXIES: z.string().optional()
}).superRefine((values, ctx) => {
  if (!values.DEMO_TELEGRAM_ONLY_AUTH) {
    for (const key of ["SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASSWORD", "SMTP_FROM"] as const) {
      if (values[key] === undefined) {
        ctx.addIssue({
          code: "custom",
          path: [key],
          message: "Required unless DEMO_TELEGRAM_ONLY_AUTH=true."
        });
      }
    }
  }
  if (values.NODE_ENV === "production" && !values.APP_ORIGIN.startsWith("https://")) {
    ctx.addIssue({
      code: "custom",
      path: ["APP_ORIGIN"],
      message: "Production origin must use HTTPS."
    });
  }
});

export const env = schema.parse(process.env);
export const isProduction = env.NODE_ENV === "production";
