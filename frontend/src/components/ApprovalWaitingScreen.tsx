import { useEffect, useState } from "react";
import { Clock3, ShieldCheck } from "lucide-react";
import { LoadingSpinner } from "./LoadingSpinner";

export function ApprovalWaitingScreen({
  title,
  message,
  expiresAt,
  onCancel,
  cancelBusy = false,
  statusError,
  onRetry,
}: {
  title: string;
  message: string;
  expiresAt: string;
  onCancel: () => void;
  cancelBusy?: boolean;
  statusError?: string | null;
  onRetry?: () => void;
}) {
  const [secondsLeft, setSecondsLeft] = useState(() => Math.max(0, Math.ceil((Date.parse(expiresAt) - Date.now()) / 1000)));

  useEffect(() => {
    const timer = window.setInterval(() => {
      setSecondsLeft(Math.max(0, Math.ceil((Date.parse(expiresAt) - Date.now()) / 1000)));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [expiresAt]);

  const minutes = Math.floor(secondsLeft / 60).toString().padStart(2, "0");
  const seconds = (secondsLeft % 60).toString().padStart(2, "0");

  return (
    <div className="state-card">
      <div className="waiting-orbit">
        <span className="orbit-ring" />
        <span className="orbit-dot" />
        <span className="waiting-icon"><ShieldCheck aria-hidden="true" className="size-8" /></span>
      </div>
      <p className="eyebrow">SECURE REVIEW</p>
      <h2>{title}</h2>
      <p className="muted-copy">{message}</p>
      {statusError && (
        <div className="approval-status-error" role="alert">
          <p>{statusError}</p>
          {onRetry && <button type="button" onClick={onRetry}>Check approval again</button>}
        </div>
      )}
      <div className="pending-indicator"><span className="pulse-dot" /><LoadingSpinner label="Checking for a decision" small /></div>
      <div className="expiry-chip"><Clock3 className="size-4" /> Expires in <strong>{minutes}:{seconds}</strong></div>
      <button className="text-button mt-5" onClick={onCancel} disabled={cancelBusy}>
        {cancelBusy ? "Cancelling…" : "Cancel this request"}
      </button>
    </div>
  );
}
