/**
 * Canonical publish settings, matching the publish API rather than the MCP helper.
 * Existing password, SEO, labels, images, and tab selection stay unless the
 * command names those fields.
 */

import {
  PUBLISH_CATEGORIES,
  PUBLISH_LIMITS,
  PUBLISH_MODES,
  PUBLISH_VISIBILITY,
  cleanPublishList,
  fallbackPublishDescription,
  normalizePublishSlug,
  publishSlugProblem,
} from "@/lib/workspacePublish";
import { hashPublishPassword } from "@/lib/publishPassword";
import { publishedContent } from "@/lib/server/workspacePublication";
import { safePlainText } from "./safeText.js";

export function previewPublication({ project, existing, args, handle }) {
  const built = buildPublicationSet({ project, existing, args, handle, confirm: false });
  if (built.error) return built;
  return {
    preview: publicPublicationView(built.set, existing),
    preservesPassword: existing?.password_on ? built.set.password_on === true && !built.passwordChanged : true,
  };
}

export function applyCanonicalPublish({ project, existing, args, handle }) {
  return buildPublicationSet({ project, existing, args, handle, confirm: true });
}

function buildPublicationSet({ project, existing, args = {}, handle }) {
  const slug = normalizePublishSlug(args.slug || existing?.slug || project.name || "research");
  const slugProblem = publishSlugProblem(slug);
  if (slugProblem) return { error: slugProblem, code: "SLUG_INVALID" };

  const projectTabs = Array.isArray(project.tabs) ? project.tabs : [];
  const known = new Set(projectTabs.map((tab) => String(tab?.id)));
  const requestedTabs = Array.isArray(args.tabs) ? args.tabs.map(String).filter((id) => known.has(id)) : null;
  const tabs = requestedTabs && requestedTabs.length
    ? requestedTabs
    : Array.isArray(existing?.tabs) && existing.tabs.length
      ? existing.tabs.filter((id) => known.has(String(id)))
      : [...known];
  if (!tabs.length) return { error: "Pick at least one tab to show.", code: "NO_TABS" };

  const mode = PUBLISH_MODES.includes(args.mode) ? args.mode : existing?.mode || "live";
  const visibility = PUBLISH_VISIBILITY.includes(args.visibility)
    ? args.visibility
    : existing?.visibility || "unlisted";
  const category = PUBLISH_CATEGORIES.includes(args.category) ? args.category : existing?.category || "";

  let passwordOn = existing ? !!existing.password_on : false;
  let passwordChanged = false;
  let passwordHash = existing?.password_hash || "";
  if (Object.prototype.hasOwnProperty.call(args, "passwordOn")) {
    passwordOn = !!args.passwordOn;
    passwordChanged = true;
    if (!passwordOn) passwordHash = "";
  }
  if (typeof args.password === "string" && args.password) {
    if (args.password.length < PUBLISH_LIMITS.passwordMin || args.password.length > PUBLISH_LIMITS.passwordMax) {
      return { error: `Use a password of at least ${PUBLISH_LIMITS.passwordMin} characters.`, code: "PASSWORD_INVALID" };
    }
    passwordOn = true;
    passwordChanged = true;
    passwordHash = hashPublishPassword(args.password);
  }

  const now = new Date().toISOString();
  const set = {
    project_id: project.projectId || existing?.project_id,
    slug,
    published: true,
    published_at: now,
    first_published_at: existing?.first_published_at || now,
    mode,
    visibility,
    tabs,
    title: safePlainText(args.title ?? existing?.title ?? project.name ?? "Untitled", PUBLISH_LIMITS.title) || "Untitled",
    description: safePlainText(
      args.description ?? existing?.description ?? fallbackPublishDescription({ title: project.name, tabs: project.tabs }),
      PUBLISH_LIMITS.description,
    ),
    seo_title: args.seoTitle != null ? safePlainText(args.seoTitle, PUBLISH_LIMITS.seoTitle) : existing?.seo_title || "",
    seo_description: args.seoDescription != null
      ? safePlainText(args.seoDescription, PUBLISH_LIMITS.seoDescription)
      : existing?.seo_description || "",
    keywords: args.keywords != null
      ? cleanPublishList(args.keywords, { max: PUBLISH_LIMITS.keywords, each: PUBLISH_LIMITS.keyword })
      : existing?.keywords || [],
    labels: args.labels != null
      ? cleanPublishList(args.labels, { max: PUBLISH_LIMITS.labels, each: PUBLISH_LIMITS.label })
      : existing?.labels || [],
    category,
    password_on: passwordOn,
    password_hash: passwordHash,
    snapshot: publishedContent(
      {
        name: project.name || "Untitled",
        document_revision: project.document_revision || project.revision || null,
        active_tab_id: project.active_tab_id,
        tabs: project.tabs,
        blocks: project.blocks,
        tables: project.tables,
      },
      tabs,
    ),
    snapshot_at: now,
    handle: handle || existing?.handle || "",
  };
  return { set, passwordChanged };
}

export function unpublishPublication(existing) {
  if (!existing) return null;
  return { ...existing, published: false };
}

export function publicPublicationView(row, existing) {
  if (!row) return null;
  return {
    slug: row.slug,
    published: !!row.published,
    mode: row.mode,
    visibility: row.visibility,
    tabs: row.tabs || [],
    title: row.title,
    description: row.description,
    seoTitle: row.seo_title,
    seoDescription: row.seo_description,
    keywords: row.keywords || [],
    labels: row.labels || [],
    category: row.category,
    passwordOn: !!row.password_on,
    passwordPreserved: existing?.password_on ? !!row.password_on && row.password_hash === existing.password_hash : true,
  };
}
