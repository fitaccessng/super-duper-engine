import { Router } from "express";
import type { RequestHandler } from "express";
import { z } from "zod";
import { env } from "../config/env.js";
import { HttpError } from "../lib/http.js";
import { escapeXml } from "../lib/blog-security.js";
import { prisma } from "../lib/prisma.js";
import { blogPaginationSchema } from "../lib/blog-schemas.js";

export const blogPublicRouter = Router();

const crawlerStyles = `
*{box-sizing:border-box}body{margin:0;background:#f7f8fb;color:#122347;font:16px Arial,Helvetica,sans-serif;line-height:1.6}
body>header,body>footer{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:20px max(24px,calc((100% - 1040px)/2));background:#fff;border-bottom:1px solid #e4e9f1}
body>header>a:first-child{color:#10244b;font-size:16px;font-weight:800;text-decoration:none}nav a,body>header nav a,body>footer a{color:#164c98;font-size:12px;font-weight:700;text-decoration:none}
body>main{width:min(100% - 48px,880px);min-height:calc(100vh - 128px);margin:0 auto;padding:68px 0 100px}
body>main>section>h1,article>header>h1{margin:0;color:#0e2248;font-size:clamp(38px,7vw,68px);font-weight:650;letter-spacing:-2.3px;line-height:1.08}
body>main>section>p,article>header>p{color:#64748d}
body>main>section>ul{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;margin:42px 0;padding:0;list-style:none}
body>main>section>ul>li:first-child{grid-column:span 2}
body>main>section>ul article{height:100%;padding:25px;border:1px solid #e0e6ef;border-radius:6px;background:#fff}
body>main>section>ul h2{margin:0;color:#14284d;font-size:22px;line-height:1.25}
body>main>section>ul h2 a{color:inherit;text-decoration:none}body>main>section>ul h2 a:hover{color:#b47300}
body>main>section>ul article p{color:#68768e;font-size:13px}
article>header{padding-bottom:30px;border-bottom:1px solid #dfe5ee}
article>header>p:nth-of-type(1){font-size:16px;line-height:1.65}
article>header>p:last-child{font-size:12px}
.article-body{padding-top:28px;color:#35445e;font-size:16px;line-height:1.85;overflow-wrap:anywhere}
.article-body h2,.article-body h3,.article-body h4,.article-body h5,.article-body h6{margin:1.7em 0 .55em;color:#14284d;line-height:1.3}
.article-body h2{font-size:28px}.article-body h3{font-size:23px}.article-body h4{font-size:19px}
.article-body a{color:#164c98;text-underline-offset:3px}.article-body blockquote{margin:24px 0;padding-left:18px;border-left:3px solid #e6a10a;color:#5e6f8c}
.article-body pre{overflow:auto;padding:17px;border-radius:5px;background:#0e2349;color:#f0f4fb;font-size:13px}
.article-body code{padding:.12em .3em;border-radius:3px;background:#edf1f7;font-size:.9em}.article-body pre code{padding:0;background:transparent}
@media(max-width:600px){body>header,body>footer{padding:16px 18px}body>main{width:calc(100% - 36px);padding:48px 0 70px}body>main>section>ul{grid-template-columns:1fr}body>main>section>ul>li:first-child{grid-column:auto}body>main>section>ul article{padding:20px}body>main>section>h1,article>header>h1{font-size:42px;letter-spacing:-1.6px}.article-body{font-size:15px}}
`;

export const blogStylesHandler: RequestHandler = (_req, res) => {
  res.type("text/css").set("Cache-Control", "public, max-age=3600").send(crawlerStyles);
};
blogPublicRouter.get("/styles.css", blogStylesHandler);

const publicListFields = {
  title: true,
  slug: true,
  excerpt: true,
  seoTitle: true,
  seoDescription: true,
  authorDisplayName: true,
  createdAt: true,
  publishedAt: true
} as const;

blogPublicRouter.get("/posts", async (req, res) => {
  const parsed = blogPaginationSchema.safeParse(req.query);
  if (!parsed.success) throw new HttpError(400, "Invalid pagination.");
  const { page, limit } = parsed.data;
  const where = { publishedAt: { not: null } };
  const [posts, total] = await Promise.all([
    prisma.blogPost.findMany({
      where,
      orderBy: [{ publishedAt: "desc" }, { createdAt: "desc" }],
      skip: (page - 1) * limit,
      take: limit,
      select: publicListFields
    }),
    prisma.blogPost.count({ where })
  ]);
  res.json({
    posts: posts.map((post) => ({ ...post, status: "published" as const })),
    pagination: { page, limit, total, pages: Math.ceil(total / limit) }
  });
});

blogPublicRouter.get("/posts/:slug", async (req, res) => {
  const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).safeParse(req.params.slug);
  if (!slug.success) throw new HttpError(404, "Post not found.");
  const post = await prisma.blogPost.findFirst({
    where: { slug: slug.data, publishedAt: { not: null } },
    select: {
      ...publicListFields,
      bodyMarkdown: true
    }
  });
  if (!post) throw new HttpError(404, "Post not found.");
  res.json({ post: { ...post, status: "published" as const } });
});

export const robotsHandler: RequestHandler = (_req, res) => {
  res.type("text/plain").send([
    "User-agent: *",
    "Allow: /blog",
    "Allow: /blog/",
    "Disallow: /admin",
    "Disallow: /login",
    "Disallow: /verify",
    "Disallow: /success",
    "Disallow: /dashboard",
    "Disallow: /unauthorized",
    "Disallow: /api/blog/admin/",
    "Disallow: /api/blog/auth/",
    "Disallow: /api/auth/",
    "Disallow: /api/telegram/",
    `Sitemap: ${env.APP_ORIGIN}/sitemap.xml`,
    ""
  ].join("\n"));
};
blogPublicRouter.get("/robots.txt", robotsHandler);

export const sitemapHandler: RequestHandler = async (_req, res) => {
  const posts = await prisma.blogPost.findMany({
    where: { publishedAt: { not: null } },
    orderBy: { publishedAt: "desc" },
    select: { slug: true, updatedAt: true }
  });
  const urls = posts.map((post) =>
    `<url><loc>${escapeXml(`${env.APP_ORIGIN}/blog/${post.slug}`)}</loc><lastmod>${post.updatedAt.toISOString()}</lastmod></url>`
  ).join("");
  res.type("application/xml").set("Cache-Control", "public, max-age=300").send(
    `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`
  );
};
blogPublicRouter.get("/sitemap.xml", sitemapHandler);
