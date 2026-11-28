import { useEffect, useState } from "react";
import { ArrowUpRight, LogOut, ShieldCheck, Sparkles } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { ToastNotification } from "../components/ToastNotification";
import { authApi, getApiErrorMessage } from "../services/api";
import type { UserProfile } from "../types";

export function DashboardPage() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    authApi.me().then(setUser, () => navigate("/unauthorized", { replace: true }));
  }, [navigate]);

  async function signOut() {
    setBusy(true);
    try {
      await authApi.logout();
      navigate("/login", { replace: true });
    } catch (error) {
      setNotice(getApiErrorMessage(error, "Sign out couldn't be completed. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="dashboard-shell">
      <header className="dashboard-nav">
        <a className="brand-lockup dashboard-brand" href="/dashboard"><span className="dashboard-wordmark">NETX <span>360</span><sup>+</sup></span></a>
        <button className="button button-quiet" onClick={() => void signOut()} disabled={busy}><LogOut className="size-4" /> Sign out</button>
      </header>
      <section className="dashboard-content">
        <div className="dashboard-badge"><ShieldCheck aria-hidden="true" /> VERIFIED SESSION</div>
        <p className="eyebrow">YOUR NETX 360+</p>
        <h1>Welcome in{user ? <>, <em>{user.userId}</em></> : "."}</h1>
        <p className="dashboard-lede">Your account has passed every security check. Your session is private and protected.</p>
        <div className="dashboard-grid">
          <article className="dashboard-tile">
            <span className="tile-index">01 / IDENTITY</span>
            <ShieldCheck className="tile-icon" />
            <h2>Verified, by design.</h2>
            <p>Your password and administrator review protect every new sign-in.</p>
            <span className="tile-link">Security status <ArrowUpRight /></span>
          </article>
          <article className="dashboard-tile tile-dark">
            <span className="tile-index">02 / ACCOUNT</span>
            <Sparkles className="tile-icon" />
            <h2>A quieter kind of secure.</h2>
            <p>We never store your password in plain text or share private verification details.</p>
            <span className="tile-link">Privacy principles <ArrowUpRight /></span>
          </article>
        </div>
      </section>
      {notice && <ToastNotification message={notice} tone="error" onClose={() => setNotice(null)} />}
    </main>
  );
}
