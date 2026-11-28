import assert from "node:assert/strict";
import test from "node:test";
import { renderBlogHtml, renderSafeMarkdown } from "./blog-html.js";

test("crawler HTML includes indexable SEO metadata and escapes metadata values", () => {
  const html = renderBlogHtml({
    title: `Title </title><script>alert(1)</script>`,
    description: `Description "quoted"`,
    canonicalUrl: "https://example.test/blog/post",
    contentHtml: "<h1>Article</h1>"
  });
  assert.match(html, /name="robots" content="index, follow"/);
  assert.match(html, /name="googlebot" content="index, follow"/);
  assert.match(html, /href="\/api\/blog\/styles\.css"/);
  assert.match(html, /rel="canonical" href="https:\/\/example\.test\/blog\/post"/);
  assert.match(html, /property="og:title"/);
  assert.match(html, /name="twitter:description"/);
  assert.doesNotMatch(html, /<title>Title <\/title>/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
});

test("article Markdown is rendered as safe HTML with unsafe URLs and raw HTML inert", () => {
  const html = renderSafeMarkdown([
    "# A heading",
    "",
    "Text with **bold** and [unsafe](javascript:alert(1)) plus <img src=x onerror=alert(1)>.",
    "",
    "[safe](https://example.test/path)"
  ].join("\n"));
  assert.match(html, /<h2>A heading<\/h2>/);
  assert.match(html, /<strong>bold<\/strong>/);
  assert.match(html, /unsafe/);
  assert.doesNotMatch(html, /<a[^>]*>unsafe<\/a>/);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(html, /href="https:\/\/example\.test\/path"/);
  assert.doesNotMatch(html, /href="javascript:/i);
  assert.doesNotMatch(html, /<img\b/i);
});

test("private not-found HTML is explicitly noindex", () => {
  const html = renderBlogHtml({
    title: "Not found",
    description: "Not found",
    canonicalUrl: "https://example.test/blog",
    contentHtml: "<h1>Not found</h1>",
    indexable: false
  });
  assert.match(html, /name="robots" content="noindex, nofollow, noarchive"/);
});
