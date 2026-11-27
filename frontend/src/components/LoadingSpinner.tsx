import { LoaderCircle } from "lucide-react";

export function LoadingSpinner({ label = "Loading", small = false }: { label?: string; small?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2" role="status" aria-live="polite">
      <LoaderCircle aria-hidden="true" className={`animate-spin ${small ? "size-4" : "size-5"}`} />
      <span>{label}</span>
    </span>
  );
}
