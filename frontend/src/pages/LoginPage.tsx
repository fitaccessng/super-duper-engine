import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { AuthLayout } from "../components/AuthLayout";
import { ErrorModal } from "../components/DecisionModal";
import { FullScreenLoading } from "../components/FullScreenLoading";
import { LoginForm, type LoginCredentials } from "../components/LoginForm";
import { authApi, getApiErrorMessage } from "../services/api";
import type { ApprovalStatus, LoginResponse } from "../types";

type LoginStep = { kind: "form" } | { kind: "waiting"; request: LoginResponse };

export function LoginPage() {
  const location = useLocation();
  const [step, setStep] = useState<LoginStep>({ kind: "form" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [terminalStatus, setTerminalStatus] = useState<ApprovalStatus | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    const warning = (location.state as { cancelWarning?: string } | null)?.cancelWarning;
    if (!warning) return;
    setCancelError(warning);
    navigate("/login", { replace: true, state: null });
  }, [location.state, navigate]);

  const startLogin = async ({ userId, password, rememberMe }: LoginCredentials) => {
    setBusy(true);
    setError(null);
    setCancelError(null);
    try {
      const request = await authApi.login(userId, password, rememberMe);
      setStep({ kind: "waiting", request });
    } catch (err) {
      setError(getApiErrorMessage(err, "We couldn't sign you in. Check your details and try again."));
    } finally {
      setBusy(false);
    }
  };

  const checkStatus = useCallback(
    async (request: LoginResponse) => {
      try {
        const result = await authApi.loginStatus(request.requestId);
        setStatusError(null);
        if (result.status === "approved") {
          if (result.sessionEstablished) {
            navigate("/success", { state: { telegramOnlyDemo: !request.otpRequired }, replace: true });
          } else if (request.otpRequired) {
            navigate("/verify", { state: { loginRequestId: request.requestId }, replace: true });
          }
        } else if (result.status === "rejected" || result.status === "expired" || result.status === "cancelled") {
          setTerminalStatus(result.status);
        } else if (Date.now() >= Date.parse(result.expiresAt)) {
          setTerminalStatus("expired");
        }
      } catch (reason) {
        if (Date.now() >= Date.parse(request.expiresAt)) {
          setTerminalStatus("expired");
        } else {
          setStatusError(getApiErrorMessage(reason, "We can't reach the approval service right now. We'll keep checking automatically."));
        }
      }
    },
    [navigate]
  );

  useEffect(() => {
    if (step.kind !== "waiting" || terminalStatus) return;
    const poll = window.setInterval(() => void checkStatus(step.request), 1000);
    void checkStatus(step.request);
    return () => window.clearInterval(poll);
  }, [checkStatus, step, terminalStatus]);

  function reset(cancelRequest = false) {
    if (cancelRequest && step.kind === "waiting") {
      const requestId = step.request.requestId;
      setStep({ kind: "form" });
      setTerminalStatus(null);
      setCancelError(null);
      void authApi.cancelLogin(requestId).catch((reason: unknown) => {
        setCancelError(getApiErrorMessage(reason, "We couldn't cancel this request. Please try again."));
      });
      return;
    }
    setTerminalStatus(null);
    setStep({ kind: "form" });
  }

  return (
    <AuthLayout>
      {/* Brand Wordmark directly above the white card */}
      <div className="w-full max-w-[440px] mb-2.5 select-none">
        <span className="text-[26px] font-normal tracking-tight text-white">
          netx <span className="font-light">360</span>
          <sup className="text-sm font-semibold ml-0.5">+</sup>
        </span>
      </div>

      {/* Main White Card Container */}
      <div className="w-full max-w-[440px] bg-white px-9 py-10 shadow-xl">
        {step.kind === "form" ? (
          <>
            {cancelError && (
              <p className="mb-4 text-xs font-medium text-amber-700" role="status">
                {cancelError}
              </p>
            )}
            <LoginForm onSubmit={startLogin} busy={busy} error={error} />
          </>
        ) : null}
      </div>

      {busy && step.kind === "form" && (
        <FullScreenLoading message="Checking your sign-in details…" />
      )}
      {step.kind === "waiting" && !terminalStatus && (
        <FullScreenLoading
          message="Please wait while your login request is being reviewed."
          expiresAt={step.request.expiresAt}
          statusError={statusError}
          onRetry={() => void checkStatus(step.request)}
          onCancel={() => reset(true)}
        />
      )}
      {step.kind === "waiting" && cancelError && (
        <p className="fixed bottom-6 left-1/2 z-[60] -translate-x-1/2 rounded-md bg-white px-4 py-3 text-xs font-medium text-red-600 shadow-lg" role="alert">
          {cancelError}
        </p>
      )}
      {terminalStatus && (
        <ErrorModal
          title={terminalStatus === "rejected" ? "This request wasn't approved." : terminalStatus === "cancelled" ? "This request was cancelled." : "This request has expired."}
          message={terminalStatus === "rejected"
            ? "For your security, the administrator declined this sign-in. You can try again when you're ready."
            : terminalStatus === "cancelled"
              ? "This sign-in request is no longer active. Start a fresh request to continue."
              : "The approval window has closed. Start a fresh sign-in request to continue."}
          actionLabel="Try again"
          onAction={() => void reset()}
        />
      )}
    </AuthLayout>
  );
}