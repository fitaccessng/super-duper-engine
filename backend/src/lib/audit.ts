type AuditFields = Record<string, string | number | boolean | null>;

export function audit(event: string, fields: AuditFields = {}): void {
  process.stdout.write(`${JSON.stringify({
    type: "audit",
    event,
    timestamp: new Date().toISOString(),
    ...fields
  })}\n`);
}

