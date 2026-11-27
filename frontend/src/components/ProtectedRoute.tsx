import { useEffect, useState, type ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { authApi } from "../services/api";

export function ProtectedRoute({ children }: { children: ReactNode }) {
  const [state, setState] = useState<"checking" | "allowed" | "denied">("checking");

  useEffect(() => {
    let active = true;
    authApi.me().then(
      () => { if (active) setState("allowed"); },
      () => { if (active) setState("denied"); },
    );
    return () => { active = false; };
  }, []);

  if (state === "checking") return <main className="full-page-loading"><span className="spinner-large" />Checking your session…</main>;
  if (state === "denied") return <Navigate to="/unauthorized" replace />;
  return children;
}
