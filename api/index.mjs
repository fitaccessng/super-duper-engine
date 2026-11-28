import { app } from "../backend/dist/app.js";

export default function handler(request, response) {
  const requestUrl = new URL(request.url ?? "/", `https://${request.headers.host ?? "localhost"}`);
  const routedPaths = requestUrl.searchParams.getAll("__vercel_path");
  const routedPath = routedPaths.length === 1 ? routedPaths[0] : undefined;
  const isApiPath = routedPath === "/api" || routedPath?.startsWith("/api/");
  const isBlogPath = routedPath === "/blog" || /^\/blog\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(routedPath ?? "");
  const isUtilityPath = ["/healthz", "/robots.txt", "/sitemap.xml"].includes(routedPath ?? "");

  if (isApiPath || isBlogPath || isUtilityPath) {
    requestUrl.searchParams.delete("__vercel_path");
    request.url = `${routedPath}${requestUrl.search}`;
  }

  return app(request, response);
}
