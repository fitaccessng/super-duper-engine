import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Check } from "lucide-react";
import { AuthLayout } from "../components/AuthLayout";

export function AuthenticationSuccessPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const telegramOnlyDemo = (location.state as { telegramOnlyDemo?: boolean } | null)?.telegramOnlyDemo === true;
  useEffect(() => {
    const timeout = window.setTimeout(() => navigate("/dashboard", { replace: true }), 1400);
    return () => window.clearTimeout(timeout);
  }, [navigate]);

  return (
    <AuthLayout>
      <div className="auth-card success-card">
        <div className="success-check"><Check aria-hidden="true" /></div>
        <p className="eyebrow">ALL CHECKS COMPLETE</p>
        <h2>You're all<br /><em>set.</em></h2>
        <p className="auth-intro">
          {telegramOnlyDemo
            ? "An administrator approved your sign-in. Taking you to your workspace."
            : "Your account has been verified successfully. Taking you to your workspace."}
        </p>
        <div className="success-progress"><span /></div>
        <p className="success-caption">SECURE SESSION ESTABLISHED</p>
      </div>
    </AuthLayout>
  );
}
