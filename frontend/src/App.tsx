import { useEffect, useState } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { StartupLoader } from "./components/StartupLoader";
import { SeoMetadata } from "./components/SeoMetadata";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { AuthenticationSuccessPage } from "./pages/AuthenticationSuccessPage";
import { DashboardPage } from "./pages/DashboardPage";
import { BlogAdminLoginPage, BlogAdminPage } from "./pages/BlogAdminPages";
import { LoginPage } from "./pages/LoginPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { OTPVerificationPage } from "./pages/OTPVerificationPage";
import { BlogArticlePage, BlogIndexPage } from "./pages/PublicBlogPages";
import { UnauthorizedPage } from "./pages/UnauthorizedPage";

export default function App() {
  const [isStarting, setIsStarting] = useState(true);

  useEffect(() => {
    const timeout = window.setTimeout(() => setIsStarting(false), 1600);
    return () => window.clearTimeout(timeout);
  }, []);

  if (isStarting) return <StartupLoader />;

  return (
    <>
      <SeoMetadata />
      <Routes>
        <Route path="/" element={<Navigate to="/login" replace />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/verify" element={<OTPVerificationPage />} />
        <Route path="/success" element={<AuthenticationSuccessPage />} />
        <Route path="/dashboard" element={<ProtectedRoute><DashboardPage /></ProtectedRoute>} />
        <Route path="/unauthorized" element={<UnauthorizedPage />} />
        <Route path="/blog" element={<BlogIndexPage />} />
        <Route path="/blog/:slug" element={<BlogArticlePage />} />
        <Route path="/admin/signup" element={<BlogAdminLoginPage signup />} />
        <Route path="/admin/login" element={<BlogAdminLoginPage />} />
        <Route path="/admin/posts" element={<BlogAdminPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </>
  );
}
