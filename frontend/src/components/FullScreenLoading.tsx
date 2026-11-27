import { useEffect, useState } from "react";
import { Clock3, LoaderCircle } from "lucide-react";
import { createPortal } from "react-dom";

function formatTime(seconds: number) {
  return `${Math.floor(seconds / 60).toString().padStart(2, "0")}:${(seconds % 60).toString().padStart(2, "0")}`;
}

export function FullScreenLoading({
  message,
  expiresAt,
  statusError,
  onRetry,
  onCancel,
  cancelBusy = false,
}: {
  message: string;
  expiresAt?: string;
  statusError?: string | null;
  onRetry?: () => void;
  onCancel?: () => void;
  cancelBusy?: boolean;
}) {
  const [secondsLeft, setSecondsLeft] = useState(() =>
    expiresAt ? Math.max(0, Math.ceil((Date.parse(expiresAt) - Date.now()) / 1000)) : null,
  );

  useEffect(() => {
    if (!expiresAt) {
      setSecondsLeft(null);
      return;
    }

    const updateTime = () => setSecondsLeft(Math.max(0, Math.ceil((Date.parse(expiresAt) - Date.now()) / 1000)));
    updateTime();
    const timer = window.setInterval(updateTime, 1000);
    return () => window.clearInterval(timer);
  }, [expiresAt]);

  return createPortal(
    <div className="full-screen-loading" role="status" aria-live="polite">
      <section className="full-screen-loading-content" aria-label="Authentication in progress">
        <LoaderCircle aria-hidden="true" className="full-screen-loading-spinner" />
        <p className="full-screen-loading-message">{message}</p>
        <p className="full-screen-loading-detail">Keep this page open while we check the request.</p>
        {statusError && (
          <div className="full-screen-loading-error" role="alert">
            <p>{statusError}</p>
            {onRetry && <button type="button" onClick={onRetry}>Check again</button>}
          </div>
        )}
        {secondsLeft !== null && (
          <p className="full-screen-loading-expiry">
            <Clock3 aria-hidden="true" /> Request expires in <strong>{formatTime(secondsLeft)}</strong>
          </p>
        )}
        {onCancel && (
          <button className="full-screen-loading-cancel" type="button" onClick={onCancel} disabled={cancelBusy}>
            {cancelBusy ? "Cancelling…" : "Cancel request"}
          </button>
        )}
      </section>
    </div>,
    document.body,
  );
}
