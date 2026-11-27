import { Link } from "react-router-dom";
import { AuthLayout } from "../components/AuthLayout";

export function NotFoundPage() {
  return (
    <AuthLayout>
      <div className="auth-card">
        <p className="eyebrow">NOT FOUND / 404</p>
        <h2>Nothing<br /><em>out here.</em></h2>
        <p className="auth-intro">The page you're looking for may have moved or never existed.</p>
        <Link className="button button-primary login-submit" to="/login">Back to Netx 360+ <span aria-hidden="true">→</span></Link>
      </div>
    </AuthLayout>
  );
}
