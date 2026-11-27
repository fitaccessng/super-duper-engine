export function sessionExpiry(
  now: Date,
  rememberMe: boolean,
  shortSessionHours: number,
  rememberedSessionDays: number
): Date {
  const durationMs = rememberMe
    ? rememberedSessionDays * 24 * 60 * 60 * 1000
    : shortSessionHours * 60 * 60 * 1000;
  return new Date(now.getTime() + durationMs);
}
