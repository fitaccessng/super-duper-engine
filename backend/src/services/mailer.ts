import nodemailer from "nodemailer";
import { env } from "../config/env.js";

const transport = env.DEMO_TELEGRAM_ONLY_AUTH
  ? null
  : nodemailer.createTransport({
      host: env.SMTP_HOST!,
      port: env.SMTP_PORT!,
      secure: env.SMTP_SECURE,
      requireTLS: true,
      tls: { minVersion: "TLSv1.2" },
      auth: {
        user: env.SMTP_USER!,
        pass: env.SMTP_PASSWORD!
      },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
      disableFileAccess: true,
      disableUrlAccess: true
    });

export async function sendOtpEmail(to: string, code: string, expiresAt: Date): Promise<void> {
  if (!transport || !env.SMTP_FROM) {
    throw new Error("Email OTP is disabled in Telegram-only demo mode.");
  }
  await transport.sendMail({
    from: env.SMTP_FROM,
    to,
    subject: "Your sign-in verification code",
    text: `Your verification code is ${code}. It expires at ${expiresAt.toISOString()}. Do not share this code with anyone.`,
    disableFileAccess: true,
    disableUrlAccess: true
  });
}
