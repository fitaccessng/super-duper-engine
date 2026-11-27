import axios from "axios";
import type {
  ApprovalResponse,
  ApiErrorBody,
  LoginResponse,
  OtpResponse,
  UserProfile,
} from "../types";

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL ?? "",
  withCredentials: true,
  timeout: 12_000,
  headers: { "Content-Type": "application/json" },
});

export const authApi = {
  login: async (userId: string, password: string, rememberMe: boolean) =>
    (await api.post<LoginResponse>("/api/auth/login", { userId, password, rememberMe })).data,
  loginStatus: async (requestId: string) =>
    (await api.get<ApprovalResponse>(`/api/auth/login-status/${encodeURIComponent(requestId)}`)).data,
  cancelLogin: async (requestId: string) => api.post("/api/auth/login/cancel", { requestId }),
  verifyOtp: async (requestId: string, code: string) =>
    (await api.post<OtpResponse>("/api/auth/otp/verify", { requestId, code })).data,
  resendOtp: async (requestId: string) =>
    (await api.post<{ status: "sent"; expiresAt: string; resendAvailableAt: string }>("/api/auth/otp/resend", { requestId })).data,
  otpStatus: async (requestId: string) =>
    (await api.get<ApprovalResponse>(`/api/auth/otp-status/${encodeURIComponent(requestId)}`)).data,
  cancelOtp: async (requestId: string) => api.post("/api/auth/otp/cancel", { requestId }),
  me: async () => (await api.get<UserProfile>("/api/auth/me")).data,
  logout: async () => api.post("/api/auth/logout"),
};

export function getApiErrorMessage(error: unknown, fallback: string) {
  if (axios.isAxiosError<ApiErrorBody>(error)) {
    return error.response?.data?.error ?? error.response?.data?.message ?? fallback;
  }
  return fallback;
}
