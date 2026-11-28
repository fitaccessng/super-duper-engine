import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, Eye, FilePlus2, LogOut, Save, Send } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { getApiErrorMessage } from "../services/api";
import { blogApi } from "../services/blogApi";
import type { BlogPost, BlogPostInput } from "../types/blog";
import { MarkdownArticle } from "./PublicBlogPages";

const blankPost: BlogPostInput = {
  title: "",
  slug: "",
  excerpt: "",
  bodyMarkdown: "",
  seoTitle: "",
  seoDescription: "",
  status: "draft",
};

function makeSlug(value: string) {
  return value.toLowerCase().trim().normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 100);
}

function AdminBrand() {
  return (
    <header className="blog-header">
      <Link to="/admin/posts" className="blog-brand" aria-label="Netx Journal admin">
        <span className="blog-brand-mark">N</span><span>NETX <b>360+</b><small>JOURNAL / STUDIO</small></span>
      </Link>
      <Link className="blog-admin-link" to="/blog">View journal <Eye aria-hidden="true" /></Link>
    </header>
  );
}

export function BlogAdminLoginPage({ signup = false }: { signup?: boolean }) {
  const navigate = useNavigate();
  const [values, setValues] = useState({ email: "", displayName: "", password: "", inviteCode: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (signup) {
        await blogApi.signup(values);
      }
      await blogApi.login(values.email, values.password);
      navigate("/admin/posts", { replace: true });
    } catch (reason) {
      setError(getApiErrorMessage(reason, signup ? "Admin account couldn't be created." : "Admin sign-in failed."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="blog-shell blog-admin-auth-shell">
      <AdminBrand />
      <main className="blog-admin-auth">
        <Link className="blog-back-link" to="/blog"><ArrowLeft aria-hidden="true" /> Back to journal</Link>
        <p className="blog-eyebrow"><span /> RESTRICTED EDITOR ACCESS</p>
        <h1>{signup ? "Create your editor account." : "Welcome back, editor."}</h1>
        <p className="blog-lede">{signup ? "Admin access requires a one-time invitation from the site operator." : "Sign in to draft and publish journal stories."}</p>
        <form className="blog-admin-form" onSubmit={(event) => void submit(event)}>
          {signup && <label>Display name<input value={values.displayName} onChange={(event) => setValues({ ...values, displayName: event.target.value })} autoComplete="name" required maxLength={80} /></label>}
          <label>Email address<input type="email" value={values.email} onChange={(event) => setValues({ ...values, email: event.target.value })} autoComplete="username" required maxLength={254} /></label>
          <label>Password<input type="password" value={values.password} onChange={(event) => setValues({ ...values, password: event.target.value })} autoComplete={signup ? "new-password" : "current-password"} required minLength={12} maxLength={128} /></label>
          {signup && <label>One-time invite code<input value={values.inviteCode} onChange={(event) => setValues({ ...values, inviteCode: event.target.value })} autoComplete="one-time-code" required maxLength={128} /></label>}
          {error && <p className="blog-form-error" role="alert">{error}</p>}
          <button className="blog-primary-button" disabled={busy}>{busy ? "Working…" : signup ? "Create admin account" : "Sign in"} <Send aria-hidden="true" /></button>
        </form>
        <p className="blog-auth-switch">{signup ? "Already an editor?" : "Have an invite?"} <Link to={signup ? "/admin/login" : "/admin/signup"}>{signup ? "Sign in" : "Create admin account"}</Link></p>
      </main>
      <p className="blog-admin-footnote">Admin access is private. Public readers can browse the journal without an account.</p>
    </div>
  );
}

export function BlogAdminPage() {
  const navigate = useNavigate();
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [postId, setPostId] = useState<string | null>(null);
  const [form, setForm] = useState<BlogPostInput>(blankPost);
  const [slugEdited, setSlugEdited] = useState(false);
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([blogApi.me(), blogApi.listAdminPosts()]).then(([, result]) => setPosts(result.posts))
      .catch(() => navigate("/admin/login", { replace: true }))
      .finally(() => setBusy(false));
  }, [navigate]);

  function editPost(post: BlogPost) {
    setPostId(post.id);
    setForm({
      title: post.title,
      slug: post.slug,
      excerpt: post.excerpt,
      bodyMarkdown: post.bodyMarkdown,
      seoTitle: post.seoTitle ?? "",
      seoDescription: post.seoDescription ?? "",
      status: post.status,
    });
    setSlugEdited(true);
    setPreview(false);
    setSaved(false);
    setError(null);
  }

  function newPost() {
    setPostId(null);
    setForm(blankPost);
    setSlugEdited(false);
    setPreview(false);
    setSaved(false);
    setError(null);
  }

  async function savePost(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const requestedStatus = submitter instanceof HTMLButtonElement && submitter.value === "draft"
      ? "draft"
      : form.status;
    const payload = { ...form, status: requestedStatus };
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const result = postId
        ? await blogApi.updatePost(postId, payload)
        : await blogApi.createPost(payload);
      setPostId(result.post.id);
      setPosts((current) => [result.post, ...current.filter((post) => post.id !== result.post.id)]);
      setSaved(true);
    } catch (reason) {
      setError(getApiErrorMessage(reason, "The story couldn't be saved. Check the fields and try again."));
    } finally {
      setSaving(false);
    }
  }

  async function logout() {
    setLogoutError(null);
    try {
      await blogApi.logout();
      navigate("/admin/login", { replace: true });
    } catch (reason) {
      setLogoutError(getApiErrorMessage(reason, "Could not sign out. Please try again."));
    }
  }

  return (
    <div className="blog-shell">
      <AdminBrand />
      <main className="blog-studio">
        <aside className="blog-studio-sidebar">
          <div className="blog-studio-sidebar-head"><div><p className="blog-eyebrow">YOUR WORKSPACE</p><h1>Stories</h1></div><button className="blog-icon-button" onClick={newPost} aria-label="Create new post"><FilePlus2 /></button></div>
          <button className={`blog-post-list-item${!postId ? " active" : ""}`} onClick={newPost}><span>＋</span> New story</button>
          {busy ? <p className="blog-sidebar-empty">Loading stories…</p> : posts.map((post) => (
            <button className={`blog-post-list-item${post.id === postId ? " active" : ""}`} key={post.id} onClick={() => editPost(post)}>
              <span className={`blog-status-dot ${post.status}`} />
              <span className="blog-post-list-copy"><strong>{post.title || "Untitled story"}</strong><small>{post.status === "published" ? "Published" : "Draft"}</small></span>
            </button>
          ))}
          {!busy && posts.length === 0 && <p className="blog-sidebar-empty">Your drafts and published stories will appear here.</p>}
          {logoutError && <p className="blog-form-error" role="alert">{logoutError}</p>}
          <button className="blog-logout-button" onClick={() => void logout()}><LogOut aria-hidden="true" /> Sign out</button>
        </aside>

        <section className="blog-editor-panel">
          <div className="blog-editor-topline"><div><p className="blog-eyebrow">{postId ? "EDITING STORY" : "NEW STORY"}</p><p className="blog-editor-hint">Write in Markdown. Preview before you publish.</p></div><button className="blog-preview-toggle" type="button" onClick={() => setPreview(!preview)}><Eye aria-hidden="true" /> {preview ? "Edit story" : "Preview"}</button></div>
          {preview ? (
            <article className="blog-editor-preview">
              <p className="blog-eyebrow">PREVIEW / {form.slug || "your-story"}</p>
              <h1>{form.title || "Your story title"}</h1>
              <p className="blog-article-excerpt">{form.excerpt || "Your short introduction appears here."}</p>
              <MarkdownArticle markdown={form.bodyMarkdown || "Your story content will appear here."} />
            </article>
          ) : (
            <form className="blog-editor-form" onSubmit={(event) => void savePost(event)}>
              <label>Story title<input value={form.title} onChange={(event) => {
                const title = event.target.value;
                setForm((current) => ({ ...current, title, ...(slugEdited ? {} : { slug: makeSlug(title) }) }));
              }} maxLength={180} required placeholder="A clear, memorable headline" /></label>
              <div className="blog-editor-split">
                <label>URL slug<input value={form.slug} onChange={(event) => {
                  setSlugEdited(true);
                  setForm((current) => ({ ...current, slug: makeSlug(event.target.value) }));
                }} maxLength={100} required placeholder="your-story-slug" /></label>
                <label>Publish state<select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value as BlogPostInput["status"] })}><option value="draft">Draft — private</option><option value="published">Published — public</option></select></label>
              </div>
              <label>Short introduction<textarea value={form.excerpt} onChange={(event) => setForm({ ...form, excerpt: event.target.value })} rows={3} maxLength={320} required placeholder="A concise summary for readers and search previews." /></label>
              <label>Story content <span className="blog-label-note">Markdown supported</span><textarea className="blog-markdown-input" value={form.bodyMarkdown} onChange={(event) => setForm({ ...form, bodyMarkdown: event.target.value })} rows={18} maxLength={50000} required placeholder={"# Section heading\n\nWrite your story here. Use **bold**, *italics*, lists, links, blockquotes, and fenced code blocks."} /></label>
              <fieldset className="blog-seo-fields"><legend>Search appearance</legend><p>Optional metadata helps search engines understand and display this article.</p>
                <label>SEO title<input value={form.seoTitle} onChange={(event) => setForm({ ...form, seoTitle: event.target.value })} maxLength={70} placeholder={form.title || "Uses your story title by default"} /><small>{form.seoTitle.length}/70</small></label>
                <label>SEO description<textarea value={form.seoDescription} onChange={(event) => setForm({ ...form, seoDescription: event.target.value })} rows={2} maxLength={180} placeholder={form.excerpt || "Uses your introduction by default"} /><small>{form.seoDescription.length}/180</small></label>
              </fieldset>
              {error && <p className="blog-form-error" role="alert">{error}</p>}
              {saved && <p className="blog-form-success" role="status">Story saved successfully.</p>}
              <div className="blog-editor-actions"><button type="submit" value="draft" className="blog-secondary-button" disabled={saving}><Save aria-hidden="true" /> Save as draft</button><button type="submit" className="blog-primary-button" disabled={saving}>{saving ? "Saving…" : form.status === "published" ? "Publish story" : "Save story"} <Send aria-hidden="true" /></button></div>
            </form>
          )}
        </section>
      </main>
    </div>
  );
}
