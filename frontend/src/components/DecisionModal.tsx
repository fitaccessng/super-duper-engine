import { AlertTriangle, Check } from "lucide-react";

function DecisionModal({
  kind,
  title,
  message,
  actionLabel,
  onAction,
}: {
  kind: "success" | "error";
  title: string;
  message: string;
  actionLabel: string;
  onAction: () => void;
}) {
  const Icon = kind === "success" ? Check : AlertTriangle;
  return (
    <div className="modal-backdrop" role="presentation">
      <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <div className={`modal-icon ${kind}`}><Icon aria-hidden="true" /></div>
        <p className="eyebrow">{kind === "success" ? "ACCESS CONFIRMED" : "REQUEST CLOSED"}</p>
        <h2 id="modal-title">{title}</h2>
        <p className="muted-copy">{message}</p>
        <button className="button button-primary w-full" onClick={onAction}>{actionLabel}</button>
      </section>
    </div>
  );
}

export function SuccessModal(props: Omit<Parameters<typeof DecisionModal>[0], "kind">) {
  return <DecisionModal {...props} kind="success" />;
}

export function ErrorModal(props: Omit<Parameters<typeof DecisionModal>[0], "kind">) {
  return <DecisionModal {...props} kind="error" />;
}
