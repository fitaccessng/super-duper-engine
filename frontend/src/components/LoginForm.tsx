import { useState, type FormEvent } from "react";
import { Eye, EyeOff, KeyRound, UserRound } from "lucide-react";
import { LoadingSpinner } from "./LoadingSpinner";

const supportEmail = import.meta.env.VITE_SUPPORT_EMAIL || "support@example.com";

export interface LoginCredentials {
  userId: string;
  password: string;
  rememberMe: boolean;
}

export function LoginForm({
  onSubmit,
  busy,
  error,
}: {
  onSubmit: (credentials: LoginCredentials) => Promise<void>;
  busy: boolean;
  error: string | null;
}) {
  const [userId, setUserId] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const [passwordVisible, setPasswordVisible] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await onSubmit({ userId: userId.trim(), password, rememberMe });
  }

  return (
    <form className="auth-form" onSubmit={handleSubmit}>
      <label className="field-label" htmlFor="userId">User ID</label>
      <div className="input-wrap">
        <UserRound aria-hidden="true" className="input-icon" />
        <input
          id="userId"
          name="username"
          autoComplete="username"
          value={userId}
          onChange={(event) => setUserId(event.target.value)}
          placeholder="Your unique user ID"
          required
          maxLength={80}
          disabled={busy}
        />
      </div>

      <div className="field-row">
        <label className="field-label" htmlFor="password">Password</label>
        <a className="subtle-link" href={`mailto:${supportEmail}?subject=Password%20reset`}>Forgot password?</a>
      </div>
      <div className="input-wrap">
        <KeyRound aria-hidden="true" className="input-icon" />
        <input
          id="password"
          name="password"
          type={passwordVisible ? "text" : "password"}
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder="Enter your password"
          required
          maxLength={256}
          disabled={busy}
        />
        <button
          className="password-toggle"
          type="button"
          aria-label={passwordVisible ? "Hide password" : "Show password"}
          aria-pressed={passwordVisible}
          onClick={() => setPasswordVisible((visible) => !visible)}
        >
          {passwordVisible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
        </button>
      </div>

      <label className="remember-row">
        <input type="checkbox" checked={rememberMe} onChange={(event) => setRememberMe(event.target.checked)} />
        <span>Remember this device for 30 days</span>
      </label>

      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="button button-primary login-submit" type="submit" disabled={busy}>
        {busy ? <LoadingSpinner label="Signing in" /> : <>Continue securely <span aria-hidden="true">→</span></>}
      </button>
      <p className="form-footnote">Access is protected by administrator review and email verification.</p>
    </form>
  );
}
