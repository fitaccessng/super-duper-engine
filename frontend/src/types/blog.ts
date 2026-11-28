export type BlogPostStatus = "draft" | "published";

export interface BlogPostSummary {
  title: string;
  slug: string;
  excerpt: string;
  seoTitle: string | null;
  seoDescription: string | null;
  authorDisplayName: string;
  publishedAt: string | null;
  updatedAt?: string;
}

export interface BlogPost extends BlogPostSummary {
  id: string;
  bodyMarkdown: string;
  status: BlogPostStatus;
  createdAt: string;
  updatedAt: string;
}

export interface PublishedBlogArticle extends BlogPostSummary {
  bodyMarkdown: string;
  status: "published";
  createdAt: string;
}

export interface BlogAdmin {
  email: string;
  displayName: string;
}

export interface BlogPostInput {
  title: string;
  slug: string;
  excerpt: string;
  bodyMarkdown: string;
  seoTitle: string;
  seoDescription: string;
  status: BlogPostStatus;
}
