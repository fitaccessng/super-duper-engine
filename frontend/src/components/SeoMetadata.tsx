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
  "/blog": {
    title: "Journal | Netx 360+",
    description: "Notes, perspectives, and practical guides on building trust in a connected world.",
  },
  "/blog/:slug": {
    title: "Journal story | Netx 360+",
    description: "Read a story from the Netx 360+ Journal.",
  },
  "/admin/login": {
    title: "Editor sign in | Netx 360+ Journal",
    description: "Sign in to the private Netx 360+ Journal publishing studio.",
  },
  "/admin/signup": {
    title: "Editor invitation | Netx 360+ Journal",
    description: "Create an invited editor account for the Netx 360+ Journal.",
  },
  "/admin/posts": {
    title: "Publishing studio | Netx 360+ Journal",
    description: "Manage drafts and published Netx 360+ Journal stories.",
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

function setCanonical(url: string | null) {
  let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!url) {
    link?.remove();
    return;
  }
  if (!link) {
    link = document.createElement("link");
    link.rel = "canonical";
    document.head.append(link);
  }
  link.href = url;
}

export function setDocumentMetadata({
  title,
  description,
  robots = "noindex, nofollow, noarchive",
  canonical,
  ogType = "website",
  publishedAt,
}: {
  title: string;
  description: string;
  robots?: string;
  canonical?: string;
  ogType?: "website" | "article";
  publishedAt?: string;
}) {
  document.title = title;
  setMetaContent('meta[name="description"]', { name: "description" }, description);
  setMetaContent('meta[name="robots"]', { name: "robots" }, robots);
  setMetaContent('meta[name="googlebot"]', { name: "googlebot" }, robots);
  setMetaContent('meta[property="og:title"]', { property: "og:title" }, title);
  setMetaContent('meta[property="og:description"]', { property: "og:description" }, description);
  setMetaContent('meta[property="og:type"]', { property: "og:type" }, ogType);
  setMetaContent('meta[property="og:site_name"]', { property: "og:site_name" }, "Netx 360+ Journal");
  if (canonical) setMetaContent('meta[property="og:url"]', { property: "og:url" }, canonical);
  else document.head.querySelector('meta[property="og:url"]')?.remove();
  setMetaContent('meta[name="twitter:card"]', { name: "twitter:card" }, "summary");
  setMetaContent('meta[name="twitter:title"]', { name: "twitter:title" }, title);
  setMetaContent('meta[name="twitter:description"]', { name: "twitter:description" }, description);
  setCanonical(canonical ?? null);
  const publishedMeta = document.head.querySelector<HTMLMetaElement>('meta[property="article:published_time"]');
  if (publishedAt) {
    setMetaContent('meta[property="article:published_time"]', { property: "article:published_time" }, publishedAt);
  } else {
    publishedMeta?.remove();
  }
}

export function SeoMetadata() {
  const { pathname } = useLocation();

  useEffect(() => {
    const metadata = pageMetadata[pathname] ?? (pathname.startsWith("/blog/") ? pageMetadata["/blog/:slug"]! : fallbackMetadata);
    const isPublicBlog = pathname === "/blog" || pathname.startsWith("/blog/");
    const canonical = isPublicBlog ? new URL(pathname, window.location.origin).toString() : undefined;
    setDocumentMetadata({
      ...metadata,
      robots: isPublicBlog ? "index, follow, max-image-preview:large" : "noindex, nofollow, noarchive",
      canonical,
    });
  }, [pathname]);

  return null;
}
