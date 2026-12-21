/**
 * Base content type for all Lychee knowledge engine content.
 * All guides, integrations, concepts, and playbooks extend this.
 */
/** Matches Next.js / Twitter card values we emit in metadata. */
export type TwitterCardType =
  | "summary"
  | "summary_large_image"
  | "player"
  | "app";

export type BaseContent = {
  title: string;
  description: string;
  /** Some MDX uses `summary` instead of `description` for cards. */
  summary?: string;
  /** Editorial grouping e.g. feature-releases. */
  section?: string;
  publishedAt: string;
  updatedAt?: string;
  author: string;
  coverImage?: string;
  /** Card image alias used in some content. */
  image?: string;
  ogImage?: string;
  /** Preferred canonical URL (frontmatter may use `canonical` — normalized in loader). */
  canonicalUrl?: string;
  /** Shorter or keyword-tuned title for `<title>`, Open Graph, and Twitter. */
  seoTitle?: string;
  /** Social-card overrides; fall back to the SEO title and description. */
  ogTitle?: string;
  ogDescription?: string;
  /** Human-readable e.g. `8 min`; also used for meta + schema.org timeRequired when parsable. */
  readingTime?: string;
  twitterCard?: TwitterCardType;
  /** Optional editorial slug from MDX (path segment only; route slug still comes from the filename). */
  slug?: string;
  keywords?: string[];
  tags?: string[];
  integration?: string[];
  topics?: string[];
  featured?: boolean;
  /** Editorial taxonomy — optional MDX frontmatter (content organization UI). */
  contentType?: string;
  cluster?: string;
  /** Extra university filter tags; primary `cluster` still drives the lesson kicker. */
  clusters?: string[];
  intent?: string;
  difficulty?: string;
  /** University lesson number. Lesson 1 is the start of the course. */
  lesson?: number;
  /** Optional lesson video. Rendered only when a real URL exists. */
  videoUrl?: string;
  videoDuration?: string;
};

export type ContentType = "guides" | "integrations" | "concepts" | "playbooks" | "blog" | "university";

export type GuideContent = BaseContent & {
  integration: string[];
  topics: string[];
};

export type IntegrationContent = BaseContent & {
  integration: string[];
};

export type ConceptContent = BaseContent & {
  topics?: string[];
};

export type PlaybookContent = BaseContent & {
  integration?: string[];
  topics?: string[];
};

export type ContentItem = {
  slug: string;
  contentType: ContentType;
  frontmatter: BaseContent;
  excerpt?: string;
};
