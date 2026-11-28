import assert from "node:assert/strict";
import test from "node:test";
import { createBlogPostSchema, editBlogPostSchema, blogPaginationSchema } from "./blog-schemas.js";
import { escapeXml, generateBlogInviteCode, hashBlogInviteCode } from "./blog-security.js";

test("blog invite codes are high-entropy opaque values and only their hash is stored", () => {
  const code = generateBlogInviteCode();
  assert.match(code, /^binv_[A-Za-z0-9_-]{43}$/);
  assert.match(hashBlogInviteCode(code), /^[a-f0-9]{64}$/);
  assert.notEqual(hashBlogInviteCode(code), code);
  assert.equal(hashBlogInviteCode(code), hashBlogInviteCode(code));
});

test("blog post input enforces safe slug format and bounded Markdown/SEO fields", () => {
  const valid = {
    title: "A post",
    slug: "a-post",
    excerpt: "Summary",
    bodyMarkdown: "<script>alert(1)</script>",
    seoTitle: null,
    seoDescription: "Description"
  };
  assert.equal(createBlogPostSchema.safeParse(valid).success, true);
  assert.equal(createBlogPostSchema.safeParse({ ...valid, slug: "../admin" }).success, false);
  assert.equal(createBlogPostSchema.safeParse({ ...valid, bodyMarkdown: "x".repeat(100_001) }).success, false);
  assert.equal(editBlogPostSchema.safeParse({}).success, false);
  assert.equal(editBlogPostSchema.parse({ title: "Updated" }).status, undefined);
  assert.equal(createBlogPostSchema.parse(valid).status, "draft");
});

test("pagination is bounded and XML output escapes special characters", () => {
  assert.deepEqual(blogPaginationSchema.parse({}), { page: 1, limit: 20 });
  assert.equal(blogPaginationSchema.safeParse({ limit: 500 }).success, false);
  assert.equal(escapeXml(`<a&"'`), "&lt;a&amp;&quot;&apos;");
});
