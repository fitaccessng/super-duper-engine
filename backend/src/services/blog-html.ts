function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;"
  })[character]!);
}

function safeHref(rawHref: string): string | null {
  const href = rawHref.trim();
  if (!href || href.length > 2_000 || /[\u0000-\u0020\\]/.test(href) || href.startsWith("//")) return null;
  if (/^(https?:|mailto:)/i.test(href)) {
    try {
      const parsed = new URL(href);
      if (parsed.protocol === "https:" || parsed.protocol === "http:" || parsed.protocol === "mailto:") return href;
    } catch {
      return null;
    }
    return null;
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(href)) return null;
  return href;
}

function renderInline(markdown: string): string {
  const pattern = /`([^`\n]+)`|\[([^\]]+)\]\(([^)\s]+)\)|\*\*(.+?)\*\*|\*(.+?)\*/g;
  let html = "";
  let cursor = 0;
  for (const match of markdown.matchAll(pattern)) {
    const index = match.index ?? 0;
    html += escapeHtml(markdown.slice(cursor, index));
    const [whole, code, label, href, bold, italic] = match;
    if (code !== undefined) {
      html += `<code>${escapeHtml(code)}</code>`;
    } else if (label !== undefined && href !== undefined) {
      const safe = safeHref(href);
      html += safe
        ? `<a href="${escapeHtml(safe)}" rel="nofollow noopener noreferrer">${escapeHtml(label)}</a>`
        : escapeHtml(label);
    } else if (bold !== undefined) {
      html += `<strong>${escapeHtml(bold)}</strong>`;
    } else if (italic !== undefined) {
      html += `<em>${escapeHtml(italic)}</em>`;
    } else {
      html += escapeHtml(whole);
    }
    cursor = index + whole.length;
  }
  return html + escapeHtml(markdown.slice(cursor));
}

/** Render a deliberately small, HTML-disabled Markdown subset for crawler-visible HTML. */
export function renderSafeMarkdown(markdown: string): string {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  const blocks: string[] = [];
  let paragraph: string[] = [];
  let code: string[] | null = null;
  let index = 0;
  const flushParagraph = () => {
    if (paragraph.length) {
      blocks.push(`<p>${paragraph.map(renderInline).join("<br>")}</p>`);
      paragraph = [];
    }
  };

  while (index < lines.length) {
    const line = lines[index]!;
    if (line.trimStart().startsWith("```")) {
      if (code === null) {
        flushParagraph();
        code = [];
      } else {
        blocks.push(`<pre><code>${escapeHtml(code.join("\n"))}</code></pre>`);
        code = null;
      }
      index += 1;
      continue;
    }
    if (code !== null) {
      code.push(line);
      index += 1;
      continue;
    }
    if (!line.trim()) {
      flushParagraph();
      index += 1;
      continue;
    }
    const heading = /^(#{1,6})\s+(.+)$/.exec(line);
    if (heading) {
      flushParagraph();
      const level = Math.min(heading[1]!.length + 1, 6);
      blocks.push(`<h${level}>${renderInline(heading[2]!)}</h${level}>`);
      index += 1;
      continue;
    }
    if (/^\s*[-*+]\s+/.test(line) || /^\s*\d+\.\s+/.test(line)) {
      flushParagraph();
      const ordered = /^\s*\d+\.\s+/.test(line);
      const tag = ordered ? "ol" : "ul";
      const items: string[] = [];
      while (index < lines.length && (ordered ? /^\s*\d+\.\s+/ : /^\s*[-*+]\s+/).test(lines[index]!)) {
        items.push(`<li>${renderInline(lines[index]!.replace(/^\s*(?:[-*+]|\d+\.)\s+/, ""))}</li>`);
        index += 1;
      }
      blocks.push(`<${tag}>${items.join("")}</${tag}>`);
      continue;
    }
    if (/^\s*&gt;\s?/.test(line) || /^\s*>\s?/.test(line)) {
      flushParagraph();
      blocks.push(`<blockquote><p>${renderInline(line.replace(/^\s*>\s?/, ""))}</p></blockquote>`);
      index += 1;
      continue;
    }
    paragraph.push(line);
    index += 1;
  }
  if (code !== null) blocks.push(`<pre><code>${escapeHtml(code.join("\n"))}</code></pre>`);
  flushParagraph();
  return blocks.join("\n");
}

function meta(name: string, value: string, attribute: "name" | "property" = "name"): string {
  return `<meta ${attribute}="${escapeHtml(name)}" content="${escapeHtml(value)}">`;
}

export interface BlogHtmlPage {
  title: string;
  description: string;
  canonicalUrl: string;
  contentHtml: string;
  pageType?: "website" | "article";
  publishedAt?: Date;
  authorName?: string;
  structuredData?: Record<string, unknown>;
  indexable?: boolean;
}

export function renderBlogHtml(page: BlogHtmlPage): string {
  const robots = page.indexable === false ? "noindex, nofollow, noarchive" : "index, follow";
  const pageType = page.pageType ?? "website";
  const structuredData = page.structuredData
    ? `<script type="application/ld+json">${JSON.stringify(page.structuredData).replace(/</g, "\\u003c")}</script>`
    : "";
  const articleMeta = page.publishedAt
    ? `${meta("article:published_time", page.publishedAt.toISOString(), "property")}${meta("article:author", page.authorName ?? "", "property")}`
    : "";
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="/api/blog/styles.css">
${meta("description", page.description)}
${meta("robots", robots)}
${meta("googlebot", robots)}
<link rel="canonical" href="${escapeHtml(page.canonicalUrl)}">
${meta("og:type", pageType, "property")}
${meta("og:site_name", "Netx 360+", "property")}
${meta("og:title", page.title, "property")}
${meta("og:description", page.description, "property")}
${meta("og:url", page.canonicalUrl, "property")}
${meta("twitter:card", "summary", "name")}
${meta("twitter:title", page.title, "name")}
${meta("twitter:description", page.description, "name")}
${articleMeta}
<title>${escapeHtml(page.title)}</title>
${structuredData}
</head><body>
<header><a href="/">Netx 360+</a> <nav><a href="/blog">Journal</a></nav></header>
<main>${page.contentHtml}</main>
<footer><a href="/blog">All articles</a></footer>
</body></html>`;
}
