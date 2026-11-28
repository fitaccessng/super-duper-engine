import { Router } from "express";
import type { Prisma } from "@prisma/client";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { authenticateBlogAdmin } from "../middleware/authenticate-blog-admin.js";
import { HttpError, requireSameOrigin } from "../lib/http.js";
import { prisma } from "../lib/prisma.js";
import { validateBody } from "../lib/validation.js";
import { adminBlogPaginationSchema, createBlogPostSchema, editBlogPostSchema } from "../lib/blog-schemas.js";

const postIdSchema = z.string().uuid();

export const blogAdminRouter = Router();
const writeLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 60, standardHeaders: true, legacyHeaders: false });

blogAdminRouter.use(authenticateBlogAdmin);

blogAdminRouter.get("/posts", async (req, res) => {
  const parsed = adminBlogPaginationSchema.safeParse(req.query);
  if (!parsed.success) throw new HttpError(400, "Invalid pagination.");
  const { page, limit, status } = parsed.data;
  const where = status === "draft"
    ? { publishedAt: null }
    : status === "published"
      ? { publishedAt: { not: null } }
      : {};
  const [posts, total] = await Promise.all([
    prisma.blogPost.findMany({
      where,
      orderBy: [{ updatedAt: "desc" }],
      skip: (page - 1) * limit,
      take: limit,
      select: {
        id: true,
        title: true,
        slug: true,
        excerpt: true,
        bodyMarkdown: true,
        seoTitle: true,
        seoDescription: true,
        authorDisplayName: true,
        createdAt: true,
        updatedAt: true,
        publishedAt: true
      }
    }),
    prisma.blogPost.count({ where })
  ]);
  res.json({
    posts: posts.map((post) => ({ ...post, status: post.publishedAt ? "published" : "draft" })),
    pagination: { page, limit, total, pages: Math.ceil(total / limit) }
  });
});

blogAdminRouter.get("/posts/:id", async (req, res) => {
  const id = postIdSchema.safeParse(req.params.id);
  if (!id.success) throw new HttpError(404, "Post not found.");
  const post = await prisma.blogPost.findUnique({
    where: { id: id.data },
    select: {
      id: true,
      title: true,
      slug: true,
      excerpt: true,
      bodyMarkdown: true,
      seoTitle: true,
      seoDescription: true,
      authorDisplayName: true,
      createdAt: true,
      updatedAt: true,
      publishedAt: true
    }
  });
  if (!post) throw new HttpError(404, "Post not found.");
  res.json({ post: { ...post, status: post.publishedAt ? "published" : "draft" } });
});

blogAdminRouter.post("/posts", writeLimit, requireSameOrigin, validateBody(createBlogPostSchema), async (req, res) => {
  const data = req.body as z.infer<typeof createBlogPostSchema>;
  const createData: Prisma.BlogPostUncheckedCreateInput = {
    authorId: req.blogAdminAuth!.adminId,
    authorDisplayName: req.blogAdminAuth!.displayName,
    title: data.title,
    slug: data.slug,
    excerpt: data.excerpt,
    bodyMarkdown: data.bodyMarkdown,
    ...(data.seoTitle !== undefined ? { seoTitle: data.seoTitle } : {}),
    ...(data.seoDescription !== undefined ? { seoDescription: data.seoDescription } : {}),
    publishedAt: data.status === "published" ? new Date() : null
  };
  try {
    const post = await prisma.blogPost.create({
      data: createData,
      select: {
        id: true,
        title: true,
        slug: true,
        excerpt: true,
        bodyMarkdown: true,
        seoTitle: true,
        seoDescription: true,
        authorDisplayName: true,
        createdAt: true,
        updatedAt: true,
        publishedAt: true
      }
    });
    res.status(201).json({ post: { ...post, status: post.publishedAt ? "published" : "draft" } });
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
      throw new HttpError(409, "A post with that slug already exists.");
    }
    throw error;
  }
});

blogAdminRouter.patch("/posts/:id", writeLimit, requireSameOrigin, validateBody(editBlogPostSchema), async (req, res) => {
  const id = postIdSchema.safeParse(req.params.id);
  if (!id.success) throw new HttpError(404, "Post not found.");
  const data = req.body as z.infer<typeof editBlogPostSchema>;
  const { status, ...fields } = data;
  const fieldsToUpdate = Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined));
  const exists = await prisma.blogPost.findUnique({
    where: { id: id.data },
    select: { id: true, publishedAt: true }
  });
  if (!exists) throw new HttpError(404, "Post not found.");
  const updateData = {
    ...fieldsToUpdate,
    ...(status !== undefined
      ? { publishedAt: status === "published" ? exists.publishedAt ?? new Date() : null }
      : {})
  } as Prisma.BlogPostUpdateInput;
  try {
    const post = await prisma.blogPost.update({
      where: { id: id.data },
      data: updateData,
      select: {
        id: true,
        title: true,
        slug: true,
        excerpt: true,
        bodyMarkdown: true,
        seoTitle: true,
        seoDescription: true,
        authorDisplayName: true,
        createdAt: true,
        updatedAt: true,
        publishedAt: true
      }
    });
    res.json({ post: { ...post, status: post.publishedAt ? "published" : "draft" } });
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
      throw new HttpError(409, "A post with that slug already exists.");
    }
    throw error;
  }
});

blogAdminRouter.post("/posts/:id/publish", writeLimit, requireSameOrigin, async (req, res) => {
  const id = postIdSchema.safeParse(req.params.id);
  if (!id.success) throw new HttpError(404, "Post not found.");
  const existing = await prisma.blogPost.findUnique({
    where: { id: id.data },
    select: { id: true, publishedAt: true }
  });
  if (!existing) throw new HttpError(404, "Post not found.");
  const post = await prisma.blogPost.update({
    where: { id: id.data },
    data: { publishedAt: existing.publishedAt ?? new Date() },
    select: {
      id: true,
      title: true,
      slug: true,
      excerpt: true,
      bodyMarkdown: true,
      seoTitle: true,
      seoDescription: true,
      authorDisplayName: true,
      createdAt: true,
      updatedAt: true,
      publishedAt: true
    }
  });
  res.json({ post: { ...post, status: "published" as const } });
});

blogAdminRouter.post("/posts/:id/unpublish", writeLimit, requireSameOrigin, async (req, res) => {
  const id = postIdSchema.safeParse(req.params.id);
  if (!id.success) throw new HttpError(404, "Post not found.");
  const result = await prisma.blogPost.updateMany({
    where: { id: id.data },
    data: { publishedAt: null }
  });
  if (!result.count) throw new HttpError(404, "Post not found.");
  res.json({ unpublished: true });
});
