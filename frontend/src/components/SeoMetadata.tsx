import { useEffect } from "react";
import { useLocation } from "react-router-dom";

const pageMetadata: Record<string, { title: string; description: string }> = {
  "/": {
    title: "Secure sign-in | Netx 360+",
    description: "Sign in securely with administrator approval and verified email authentication.",
  },
  "/login": {
    title: "Sign in | Netx 360+",
    description: "Access your Netx 360+ account through secure sign-in and administrator review.",
  },
  "/verify": {
    title: "Verify your identity | Netx 360+",
    description: "Complete email verification to continue securely to your Netx 360+ account.",
  },
  "/success": {
    title: "Verification complete | Netx 360+",
    description: "Your identity has been verified and your secure session is ready.",
  },
  "/dashboard": {
    title: "Account dashboard | Netx 360+",
    description: "View your secure Netx 360+ account dashboard.",
  },
  "/unauthorized": {
    title: "Sign-in required | Netx 360+",
    description: "Sign in and complete verification before accessing your account.",
  },
};

const fallbackMetadata = {
  title: "Page not found | Netx 360+",
  description: "The requested Netx 360+ page could not be found.",
};

function setMetaContent(selector: string, attributes: Record<string, string>, content: string) {
  let element = document.head.querySelector<HTMLMetaElement>(selector);
  if (!element) {
    element = document.createElement("meta");
    for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
    document.head.append(element);
  }
  element.content = content;
}

export function SeoMetadata() {
  const { pathname } = useLocation();

  useEffect(() => {
    const metadata = pageMetadata[pathname] ?? fallbackMetadata;
    document.title = metadata.title;
    setMetaContent('meta[name="description"]', { name: "description" }, metadata.description);
    setMetaContent('meta[name="robots"]', { name: "robots" }, "noindex, nofollow, noarchive");
    setMetaContent('meta[name="googlebot"]', { name: "googlebot" }, "noindex, nofollow, noarchive");
    setMetaContent('meta[property="og:title"]', { property: "og:title" }, metadata.title);
    setMetaContent('meta[property="og:description"]', { property: "og:description" }, metadata.description);
    setMetaContent('meta[property="og:type"]', { property: "og:type" }, "website");
    setMetaContent('meta[property="og:site_name"]', { property: "og:site_name" }, "Netx 360+");
    setMetaContent('meta[name="twitter:card"]', { name: "twitter:card" }, "summary");
    setMetaContent('meta[name="twitter:title"]', { name: "twitter:title" }, metadata.title);
    setMetaContent('meta[name="twitter:description"]', { name: "twitter:description" }, metadata.description);
  }, [pathname]);

  return null;
}
