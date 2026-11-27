import { env } from "../config/env.js";

type InlineButton = { text: string; callback_data: string };
type TelegramResponse<T> = { ok: boolean; result?: T; description?: string };

async function telegramCall<T>(method: string, body: Record<string, unknown>): Promise<T> {
  const response = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8_000)
  });
  if (!response.ok) {
    throw new Error(`Telegram API request failed with status ${response.status}`);
  }
  const data = await response.json() as TelegramResponse<T>;
  if (!data.ok || data.result === undefined) {
    throw new Error("Telegram API rejected the request");
  }
  return data.result;
}

export async function sendApprovalMessage(
  kind: "login" | "otp",
  publicId: string,
  userId: string,
  createdAt = new Date()
): Promise<void> {
  const prefix = kind === "login" ? "la" : "oa";
  const buttons: InlineButton[][] = [[
    { text: "APPROVE", callback_data: `${prefix}:a:${publicId}` },
    { text: "DISAPPROVE", callback_data: `${prefix}:r:${publicId}` }
  ]];
  await telegramCall("sendMessage", {
    chat_id: env.TELEGRAM_CHAT_ID,
    text: `${kind === "login" ? "LOGIN APPROVAL REQUEST" : "OTP VERIFICATION APPROVAL"}\n\n` +
      `${kind === "login" ? "A user is requesting access." : "A user has successfully completed OTP verification."}\n\n` +
      `User ID: ${userId}\nRequest ID: ${publicId}\nTime (UTC): ${createdAt.toISOString()}\n` +
      `${kind === "otp" ? "OTP validation result: Valid\n" : ""}Status: Pending approval`,
    reply_markup: { inline_keyboard: buttons }
  });
}

export async function answerCallback(callbackQueryId: string, text: string): Promise<void> {
  await telegramCall("answerCallbackQuery", {
    callback_query_id: callbackQueryId,
    text,
    show_alert: false
  });
}

export async function registerWebhook(): Promise<void> {
  await telegramCall("setWebhook", {
    url: env.TELEGRAM_WEBHOOK_URL,
    secret_token: env.TELEGRAM_WEBHOOK_SECRET,
    allowed_updates: ["callback_query"],
    drop_pending_updates: false
  });
}
