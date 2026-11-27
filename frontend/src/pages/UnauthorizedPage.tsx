import { Link } from "react-router-dom";
import { AuthLayout } from "../components/AuthLayout";

export function UnauthorizedPage() {
  return (
    <AuthLayout>
      <div className="auth-card">
        <p className="eyebrow">SESSION REQUIRED / 401</p>
        <h2>This space<br /><em>is private.</em></h2>
        <p className="auth-intro">Sign in and complete verification before accessing your workspace.</p>
        <Link className="button button-primary login-submit" to="/login">Return to sign in <span aria-hidden="true">→</span></Link>
      </div>
    </AuthLayout>
  );
}
