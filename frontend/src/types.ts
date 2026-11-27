export type ApprovalStatus = "pending" | "approved" | "rejected" | "expired" | "cancelled";

export interface ApprovalResponse {
  status: ApprovalStatus;
  expiresAt: string;
}

export interface LoginResponse {
  requestId: string;
  expiresAt: string;
}

export interface OtpResponse {
  requestId: string;
  expiresAt: string;
  resendAvailableAt?: string;
}

export interface UserProfile {
  userId: string;
}

export interface ApiErrorBody {
  error?: string;
  message?: string;
}
