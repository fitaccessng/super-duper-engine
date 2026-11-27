import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft, KeyRound } from "lucide-react";
import { AuthLayout } from "../components/AuthLayout";
import { ErrorModal } from "../components/DecisionModal";
import { FullScreenLoading } from "../components/FullScreenLoading";
import { LoadingSpinner } from "../components/LoadingSpinner";
import { authApi, getApiErrorMessage } from "../services/api";
import type { ApprovalStatus, OtpResponse } from "../types";

function formatTime(seconds: number) {
  return `${Math.floor(seconds / 60).toString().padStart(2, "0")}:${(seconds % 60).toString().padStart(2, "0")}`;
}

export function OTPVerificationPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const loginRequestId = (location.state as { loginRequestId?: string } | null)?.loginRequestId;
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [request, setRequest] = useState<OtpResponse | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(30);
  const [terminalStatus, setTerminalStatus] = useState<ApprovalStatus | null>(null);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);

  const checkStatus = useCallback(async (otpRequest: OtpResponse) => {
    try {
      const result = await authApi.otpStatus(otpRequest.requestId);
      setStatusError(null);
      if (result.status === "approved") navigate("/success", { replace: true });
      else if (result.status === "rejected" || result.status === "expired" || result.status === "cancelled") setTerminalStatus(result.status);
      else if (Date.now() >= Date.parse(result.expiresAt)) setTerminalStatus("expired");
    } catch (reason) {
      if (Date.now() >= Date.parse(otpRequest.expiresAt)) {
        setTerminalStatus("expired");
      } else {
        setStatusError(getApiErrorMessage(reason, "We can't reach the approval service right now. We'll keep checking automatically."));
      }
    }
  }, [navigate]);

  useEffect(() => {
    if (!loginRequestId) navigate("/login", { replace: true });
  }, [loginRequestId, navigate]);

  useEffect(() => {
    if (!request || terminalStatus) return;
    const poll = window.setInterval(() => void checkStatus(request), 1000);
    void checkStatus(request);
    return () => window.clearInterval(poll);
  }, [request, terminalStatus, checkStatus]);

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = window.setTimeout(() => setSecondsLeft((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [secondsLeft]);

  async function verifyCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!loginRequestId || code.length !== 6) return;
    setBusy(true);
    setSubmitting(true);
    setError(null);
    try {
      const approval = await authApi.verifyOtp(loginRequestId, code);
      setRequest(approval);
      setStatusError(null);
      setExpiresAt(approval.expiresAt);
    } catch (error) {
      setError(getApiErrorMessage(error, "That code could not be verified. Please try again."));
      setCode("");
    } finally {
      setBusy(false);
      setSubmitting(false);
    }
  }

  async function resendCode() {
    if (!loginRequestId || secondsLeft > 0) return;
    setBusy(true);
    setError(null);
    try {
      const result = await authApi.resendOtp(loginRequestId);
      setSecondsLeft(result.resendAvailableAt
        ? Math.max(0, Math.ceil((Date.parse(result.resendAvailableAt) - Date.now()) / 1000))
        : 30);
      setCode("");
    } catch (error) {
      setError(getApiErrorMessage(error, "A new code couldn't be sent yet."));
    } finally {
      setBusy(false);
    }
  }

  function restart(cancelRequest = true) {
    if (cancelRequest && loginRequestId) {
      const cancellation = request
        ? authApi.cancelOtp(request.requestId)
        : authApi.cancelLogin(loginRequestId);
      void cancellation.catch((reason: unknown) => {
        navigate("/login", {
          replace: true,
          state: { cancelWarning: getApiErrorMessage(reason, "We couldn't cancel the previous request. It may remain active until it expires.") },
        });
      });
    }
    setTerminalStatus(null);
    navigate("/login", { replace: true });
  }

  return (
    <AuthLayout>
      <div className="w-full max-w-[440px] mb-2.5 select-none">
        <span className="text-[26px] font-normal tracking-tight text-white">
          netx <span className="font-light">360</span>
          <sup className="text-sm font-semibold ml-0.5">+</sup>
        </span>
      </div>
      <div className="otp-page-card">
        {!request && (
          <>
            <button className="otp-back-link" onClick={() => void restart()} disabled={busy}>
              <ArrowLeft aria-hidden="true" /> Back to sign in
            </button>
            <h1 className="otp-page-title">Verify your identity to continue</h1>
            <p className="otp-page-intro">Follow the prompts below to continue.</p>
            <p className="otp-delivery-note">Enter the six-digit code sent to your verified email address.</p>
            <form className="otp-form" onSubmit={verifyCode}>
              <label className="field-label" htmlFor="verification-code">Verification code</label>
              <div className="input-wrap">
                <KeyRound aria-hidden="true" className="input-icon" />
                <input
                  id="verification-code"
                  name="one-time-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  placeholder="Enter your 6-digit code"
                  value={code}
                  onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                  disabled={busy}
                  required
                />
              </div>
              {error && <p className="form-error" role="alert">{error}</p>}
              <button className="button button-primary login-submit otp-submit" disabled={busy || code.length !== 6}>
                {busy ? <LoadingSpinner label="Verifying identity" /> : <>Verify identity <span aria-hidden="true">→</span></>}
              </button>
            </form>
            <p className="otp-resend-copy">Didn't receive a code?{" "}
              <button className="otp-resend-link" disabled={secondsLeft > 0 || busy} onClick={() => void resendCode()}>
                {secondsLeft > 0 ? `Resend in ${formatTime(secondsLeft)}` : "Send a new code"}
              </button>
            </p>
          </>
        )}
      </div>
      {submitting && !request && (
        <FullScreenLoading message="Verifying your code securely…" />
      )}
      {request && !terminalStatus && (
        <FullScreenLoading
          message="Your code is verified. Please wait while your request is being reviewed."
          expiresAt={request.expiresAt}
          statusError={statusError}
          onRetry={() => void checkStatus(request)}
          onCancel={() => void restart()}
        />
      )}
      {terminalStatus && (
        <ErrorModal
          title={terminalStatus === "rejected" ? "Verification not approved." : terminalStatus === "cancelled" ? "This verification was cancelled." : "This verification has expired."}
          message={terminalStatus === "rejected"
            ? "Your verification wasn't approved. You can restart sign-in to submit a new request."
            : terminalStatus === "cancelled"
              ? "This verification is no longer active. Restart sign-in for a fresh request."
              : "The approval window has expired. Restart sign-in for a fresh verification."}
          actionLabel="Restart sign-in"
          onAction={() => void restart(false)}
        />
      )}
      {expiresAt && Date.now() >= Date.parse(expiresAt) && !terminalStatus && (
        <ErrorModal title="This request has expired." message="Start a fresh sign-in request to protect your account." actionLabel="Restart sign-in" onAction={() => void restart(false)} />
      )}
    </AuthLayout>
  );
}
