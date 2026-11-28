import { Router } from "express";
import { env } from "../config/env.js";
import { prisma } from "../lib/prisma.js";
import { renderBlogHtml, renderSafeMarkdown } from "../services/blog-html.js";

const router = Router();

router.get("/blog", async (_req, res) => {
  const posts = await prisma.blogPost.findMany({
    where: { publishedAt: { not: null } },
    orderBy: [{ publishedAt: "desc" }, { createdAt: "desc" }],
    take: 100,
    select: {
      title: true,
      slug: true,
      excerpt: true,
      seoTitle: true,
      seoDescription: true,
      publishedAt: true,
      authorDisplayName: true
    }
  });
  const list = posts.length
    ? `<ul>${posts.map((post) => {
      const title = post.seoTitle ?? post.title;
      const description = post.seoDescription ?? post.excerpt;
      return `<li><article><h2><a href="/blog/${encodeURIComponent(post.slug)}">${escapeHtml(title)}</a></h2><p>${escapeHtml(description)}</p><p>By ${escapeHtml(post.authorDisplayName)}${post.publishedAt ? ` · <time datetime="${post.publishedAt.toISOString()}">${post.publishedAt.toISOString().slice(0, 10)}</time>` : ""}</p></article></li>`;
    }).join("")}</ul>`
    : "<p>New articles are coming soon.</p>";
  const html = renderBlogHtml({
    title: "Journal | Netx 360+",
    description: "Articles and updates from Netx 360+.",
    canonicalUrl: `${env.APP_ORIGIN}/blog`,
    contentHtml: `<section><h1>Journal</h1><p>Articles and updates from Netx 360+.</p>${list}</section>`
  });
  res.type("html").set("Cache-Control", "public, max-age=60").send(html);
});

router.get("/blog/:slug", async (req, res) => {
  const slug = req.params.slug;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    res.status(404).type("html").send(renderBlogHtml({
      title: "Article not found | Netx 360+",
      description: "This article could not be found.",
      canonicalUrl: `${env.APP_ORIGIN}/blog`,
      contentHtml: "<h1>Article not found</h1>",
      indexable: false
    }));
    return;
  }
  const post = await prisma.blogPost.findFirst({
    where: { slug, publishedAt: { not: null } },
    select: {
      title: true,
      slug: true,
      excerpt: true,
      bodyMarkdown: true,
      seoTitle: true,
      seoDescription: true,
      publishedAt: true,
      authorDisplayName: true
    }
  });
  if (!post || !post.publishedAt) {
    res.status(404).type("html").send(renderBlogHtml({
      title: "Article not found | Netx 360+",
      description: "This article could not be found.",
      canonicalUrl: `${env.APP_ORIGIN}/blog`,
      contentHtml: "<h1>Article not found</h1>",
      indexable: false
    }));
    return;
  }

  const title = post.seoTitle ?? post.title;
  const description = post.seoDescription ?? post.excerpt;
  const url = `${env.APP_ORIGIN}/blog/${encodeURIComponent(post.slug)}`;
  const structuredData = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    description,
    datePublished: post.publishedAt.toISOString(),
    author: { "@type": "Person", name: post.authorDisplayName },
    mainEntityOfPage: url
  };
  const content = `<article><header><p><a href="/blog">Journal</a></p><h1>${escapeHtml(post.title)}</h1><p>${escapeHtml(post.excerpt)}</p><p>By ${escapeHtml(post.authorDisplayName)} · <time datetime="${post.publishedAt.toISOString()}">${post.publishedAt.toISOString().slice(0, 10)}</time></p></header><div class="article-body">${renderSafeMarkdown(post.bodyMarkdown)}</div></article>`;
  res.type("html").set("Cache-Control", "public, max-age=60").send(renderBlogHtml({
    title,
    description,
    canonicalUrl: url,
    contentHtml: content,
    pageType: "article",
    publishedAt: post.publishedAt,
    authorName: post.authorDisplayName,
    structuredData
  }));
});

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;"
  })[character]!);
}

export default router;
