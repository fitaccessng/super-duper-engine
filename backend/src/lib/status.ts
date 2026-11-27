import type { ApprovalStatus } from "@prisma/client";

export function publicStatus(
  status: ApprovalStatus
): "pending" | "approved" | "rejected" | "expired" | "cancelled" {
  return status.toLowerCase() as "pending" | "approved" | "rejected" | "expired" | "cancelled";
}
