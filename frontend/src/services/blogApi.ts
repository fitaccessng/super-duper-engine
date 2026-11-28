import { api } from "./api";
import type { BlogAdmin, BlogPost, BlogPostInput, BlogPostSummary, PublishedBlogArticle } from "../types/blog";

function normalizePostInput(input: BlogPostInput) {
  return {
    ...input,
    seoTitle: input.seoTitle.trim() || null,
    seoDescription: input.seoDescription.trim() || null,
  };
}

export const blogApi = {
  listPublished: async () => (await api.get<{ posts: BlogPostSummary[] }>("/api/blog/posts")).data,
  getPublished: async (slug: string) =>
    (await api.get<{ post: PublishedBlogArticle }>(`/api/blog/posts/${encodeURIComponent(slug)}`)).data,
  signup: async (input: { email: string; displayName: string; password: string; inviteCode: string }) =>
    (await api.post<{ admin: BlogAdmin }>("/api/blog/admin/signup", input)).data,
  login: async (email: string, password: string) =>
    (await api.post<{ admin: BlogAdmin }>("/api/blog/admin/login", { email, password })).data,
  me: async () => (await api.get<{ admin: BlogAdmin }>("/api/blog/admin/me")).data,
  logout: async () => api.post("/api/blog/admin/logout"),
  listAdminPosts: async () => (await api.get<{ posts: BlogPost[] }>("/api/blog/admin/posts")).data,
  createPost: async (input: BlogPostInput) =>
    (await api.post<{ post: BlogPost }>("/api/blog/admin/posts", normalizePostInput(input))).data,
  updatePost: async (id: string, input: BlogPostInput) =>
    (await api.patch<{ post: BlogPost }>(`/api/blog/admin/posts/${encodeURIComponent(id)}`, normalizePostInput(input))).data,
};
