import { z } from "zod";

const slugSchema = z.string().trim().min(1).max(180).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const postFields = {
  title: z.string().trim().min(1).max(200),
  slug: slugSchema,
  excerpt: z.string().trim().min(1).max(500),
  bodyMarkdown: z.string().min(1).max(100_000),
  seoTitle: z.string().trim().max(200).nullable().optional(),
  seoDescription: z.string().trim().max(320).nullable().optional()
};

export const createBlogPostSchema = z.object({
  ...postFields,
  status: z.enum(["draft", "published"]).default("draft")
}).strict();
export const editBlogPostSchema = z.object({
  ...postFields,
  status: z.enum(["draft", "published"]).optional()
}).partial().strict()
  .refine((value) => Object.keys(value).length > 0, "Provide at least one field to update.");
export const blogPaginationSchema = z.object({
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20)
});
export const adminBlogPaginationSchema = blogPaginationSchema.extend({
  status: z.enum(["all", "draft", "published"]).default("all")
});
