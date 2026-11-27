import { useEffect } from "react";
import { CircleCheck, CircleX, Info, X } from "lucide-react";

type ToastTone = "success" | "error" | "info";

const icons = {
  success: CircleCheck,
  error: CircleX,
  info: Info,
};

export function ToastNotification({
  message,
  tone = "info",
  onClose,
}: {
  message: string;
  tone?: ToastTone;
  onClose: () => void;
}) {
  const Icon = icons[tone];

  useEffect(() => {
    const timer = window.setTimeout(onClose, 4500);
    return () => window.clearTimeout(timer);
  }, [message, onClose]);

  return (
    <div className={`toast toast-${tone}`} role={tone === "error" ? "alert" : "status"}>
      <Icon aria-hidden="true" className="size-5 shrink-0" />
      <span>{message}</span>
      <button className="icon-button ml-auto" onClick={onClose} aria-label="Dismiss notification">
        <X className="size-4" />
      </button>
    </div>
  );
}
