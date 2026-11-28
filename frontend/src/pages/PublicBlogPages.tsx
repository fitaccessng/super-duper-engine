import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowUpRight, BookOpen, CalendarDays, ChevronRight } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { setDocumentMetadata } from "../components/SeoMetadata";
import { blogApi } from "../services/blogApi";
import type { BlogPostSummary, PublishedBlogArticle } from "../types/blog";

function InlineMarkdown({ text }: { text: string }) {
  const tokenPattern = /(\[([^\]]+)\]\(([^)]+)\)|\*\*([^*]+)\*\*|`([^`]+)`|\*([^*]+)\*)/g;
  const parts: ReactNode[] = [];
  let cursor = 0;
  let match: RegExpExecArray | null;
  while ((match = tokenPattern.exec(text))) {
    if (match.index > cursor) parts.push(text.slice(cursor, match.index));
    if (match[2] && match[3]) {
      const href = match[3].trim();
      const safe = href.startsWith("/") || /^https?:\/\//i.test(href);
      parts.push(safe
        ? <a key={match.index} href={href} {...(/^https?:\/\//i.test(href) ? { target: "_blank", rel: "noreferrer" } : {})}>{match[2]}</a>
        : match[2]);
    } else if (match[4]) parts.push(<strong key={match.index}>{match[4]}</strong>);
    else if (match[5]) parts.push(<code key={match.index}>{match[5]}</code>);
    else if (match[6]) parts.push(<em key={match.index}>{match[6]}</em>);
    cursor = match.index + match[0].length;
  }
  if (cursor < text.length) parts.push(text.slice(cursor));
  return <>{parts}</>;
}

export function MarkdownArticle({ markdown }: { markdown: string }) {
  const blocks = useMemo(() => {
    const lines = markdown.replace(/\r\n/g, "\n").split("\n");
    const result: Array<{ type: string; text: string }> = [];
    let paragraph: string[] = [];
    let code: string[] = [];
    let inCode = false;
    const flushParagraph = () => {
      if (paragraph.length) result.push({ type: "p", text: paragraph.join(" ") });
      paragraph = [];
    };
    for (const line of lines) {
      if (line.trim().startsWith("```")) {
        flushParagraph();
        if (inCode) result.push({ type: "pre", text: code.join("\n") });
        code = [];
        inCode = !inCode;
        continue;
      }
      if (inCode) {
        code.push(line);
        continue;
      }
      const trimmed = line.trim();
      if (!trimmed) {
        flushParagraph();
      } else if (/^#{1,4}\s/.test(trimmed)) {
        flushParagraph();
        const depth = trimmed.match(/^#+/)?.[0].length ?? 2;
        result.push({ type: `h${depth}`, text: trimmed.replace(/^#{1,4}\s+/, "") });
      } else if (/^>\s?/.test(trimmed)) {
        flushParagraph();
        result.push({ type: "blockquote", text: trimmed.replace(/^>\s?/, "") });
      } else if (/^[-*]\s/.test(trimmed)) {
        flushParagraph();
        result.push({ type: "li", text: trimmed.replace(/^[-*]\s+/, "") });
      } else {
        paragraph.push(trimmed);
      }
    }
    flushParagraph();
    if (code.length) result.push({ type: "pre", text: code.join("\n") });
    return result;
  }, [markdown]);

  return (
    <div className="blog-prose">
      {blocks.map((block, index) => {
        const key = `${block.type}-${index}`;
        if (block.type === "pre") return <pre key={key}><code>{block.text}</code></pre>;
        if (block.type === "blockquote") return <blockquote key={key}><InlineMarkdown text={block.text} /></blockquote>;
        if (block.type === "li") return <ul key={key}><li><InlineMarkdown text={block.text} /></li></ul>;
        if (block.type === "h1") return <h2 key={key}><InlineMarkdown text={block.text} /></h2>;
        if (block.type === "h2") return <h2 key={key}><InlineMarkdown text={block.text} /></h2>;
        if (block.type === "h3") return <h3 key={key}><InlineMarkdown text={block.text} /></h3>;
        if (block.type === "h4") return <h4 key={key}><InlineMarkdown text={block.text} /></h4>;
        return <p key={key}><InlineMarkdown text={block.text} /></p>;
      })}
    </div>
  );
}

function BlogHeader() {
  return (
    <header className="blog-header">
      <Link to="/blog" className="blog-brand" aria-label="Netx 360+ Journal home">
        <span className="blog-brand-mark">N</span>
        <span>NETX <b>360+</b><small>JOURNAL</small></span>
      </Link>
      <nav aria-label="Blog navigation">
        <Link to="/blog">Stories</Link>
        <Link className="blog-admin-link" to="/admin/login">Admin <ArrowUpRight aria-hidden="true" /></Link>
      </nav>
    </header>
  );
}

export function BlogIndexPage() {
  const [posts, setPosts] = useState<BlogPostSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    blogApi.listPublished().then((result) => setPosts(result.posts))
      .catch(() => setError("Stories couldn't be loaded right now. Please try again later."))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="blog-shell">
      <BlogHeader />
      <main className="blog-index">
        <section className="blog-masthead">
          <p className="blog-eyebrow"><span /> THE NETX JOURNAL</p>
          <h1>Ideas for a<br /><em>more secure</em> world.</h1>
          <p className="blog-lede">Notes, perspectives, and practical guides on building trust in a connected world.</p>
        </section>
        <section className="blog-list-section" aria-labelledby="latest-stories">
          <div className="blog-section-heading">
            <div><p className="blog-eyebrow">READ, REFLECT, RETURN</p><h2 id="latest-stories">Latest stories</h2></div>
            <span className="blog-count">{posts.length.toString().padStart(2, "0")} ARTICLES</span>
          </div>
          {loading && <p className="blog-state">Gathering the latest stories…</p>}
          {error && <p className="blog-state blog-state-error" role="alert">{error}</p>}
          {!loading && !error && posts.length === 0 && (
            <div className="blog-empty"><BookOpen aria-hidden="true" /><h3>Stories are on their way.</h3><p>Check back soon for the first article.</p></div>
          )}
          <div className="blog-card-grid">
            {posts.map((post, index) => (
              <article className={`blog-card${index === 0 ? " blog-card-featured" : ""}`} key={post.slug}>
                <p className="blog-card-index">FIELD NOTE / {String(index + 1).padStart(2, "0")}</p>
                <h3><Link to={`/blog/${encodeURIComponent(post.slug)}`}>{post.title}</Link></h3>
                <p className="blog-card-excerpt">{post.excerpt}</p>
                <div className="blog-card-meta">
                  <span>{post.authorDisplayName}</span>
                  {post.publishedAt && <time dateTime={post.publishedAt}>{new Date(post.publishedAt).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })}</time>}
                </div>
                <Link className="blog-read-link" to={`/blog/${encodeURIComponent(post.slug)}`}>Read story <ChevronRight aria-hidden="true" /></Link>
              </article>
            ))}
          </div>
        </section>
      </main>
      <BlogFooter />
    </div>
  );
}

function BlogFooter() {
  return <footer className="blog-footer"><span>NETX 360+ JOURNAL</span><span>Thoughtful security, one story at a time.</span><Link to="/login">Account sign in <ArrowUpRight aria-hidden="true" /></Link></footer>;
}

export function BlogArticlePage() {
  const { slug = "" } = useParams();
  const [post, setPost] = useState<PublishedBlogArticle | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    setPost(null);
    setError(false);
    blogApi.getPublished(slug).then(({ post: loaded }) => {
      if (active) setPost(loaded);
    }).catch(() => {
      if (active) {
        setError(true);
        setDocumentMetadata({
          title: "Story unavailable | Netx 360+ Journal",
          description: "This story could not be found or is no longer published.",
          robots: "noindex, nofollow, noarchive",
        });
      }
    });
    return () => { active = false; };
  }, [slug]);

  useEffect(() => {
    if (!post) return;
    const description = post.seoDescription || post.excerpt;
    const title = post.seoTitle || `${post.title} | Netx 360+ Journal`;
    const canonical = new URL(`/blog/${encodeURIComponent(post.slug)}`, window.location.origin).toString();
    setDocumentMetadata({
      title,
      description,
      robots: "index, follow, max-image-preview:large",
      canonical,
      ogType: "article",
      publishedAt: post.publishedAt ?? undefined,
    });
    const structuredData = {
      "@context": "https://schema.org",
      "@type": "BlogPosting",
      headline: post.title,
      description,
      datePublished: post.publishedAt,
      dateModified: post.updatedAt,
      author: { "@type": "Person", name: post.authorDisplayName },
      mainEntityOfPage: canonical,
      url: canonical,
    };
    let script = document.head.querySelector<HTMLScriptElement>("#blog-post-structured-data");
    if (!script) {
      script = document.createElement("script");
      script.id = "blog-post-structured-data";
      script.type = "application/ld+json";
      document.head.append(script);
    }
    script.textContent = JSON.stringify(structuredData).replace(/</g, "\\u003c");
    return () => script?.remove();
  }, [post]);

  return (
    <div className="blog-shell">
      <BlogHeader />
      <main className="blog-article-layout">
        <Link className="blog-back-link" to="/blog"><ArrowLeft aria-hidden="true" /> All stories</Link>
        {error && <section className="blog-article-error"><p className="blog-eyebrow">STORY UNAVAILABLE</p><h1>We couldn't find that story.</h1><p>It may have moved or is no longer published.</p><Link className="blog-read-link" to="/blog">Browse the journal <ChevronRight /></Link></section>}
        {!error && !post && <p className="blog-state">Loading story…</p>}
        {post && (
          <article>
            <header className="blog-article-head">
              <p className="blog-eyebrow"><span /> NETX JOURNAL / FIELD NOTES</p>
              <h1>{post.title}</h1>
              <p className="blog-article-excerpt">{post.excerpt}</p>
              <div className="blog-article-meta">
                <span>By {post.authorDisplayName}</span>
                {post.publishedAt && <time dateTime={post.publishedAt}><CalendarDays aria-hidden="true" />{new Date(post.publishedAt).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" })}</time>}
              </div>
            </header>
            <MarkdownArticle markdown={post.bodyMarkdown} />
          </article>
        )}
      </main>
      <BlogFooter />
    </div>
  );
}
