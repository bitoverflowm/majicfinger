import { getAllContent } from "@/lib/content";
import type { UniversityLesson } from "@/lib/university/types";

export function clusterLabel(cluster: string): string {
  const clean = cluster.trim();
  if (!clean) return "General";
  return clean
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function normalizeClusters(primary: string, extra: unknown): string[] {
  const out: string[] = [];
  const push = (value: unknown) => {
    if (typeof value !== "string") return;
    const id = value.trim().toLowerCase();
    if (!id || out.includes(id)) return;
    out.push(id);
  };
  push(primary);
  if (Array.isArray(extra)) extra.forEach(push);
  else push(extra);
  return out.length ? out : ["general"];
}

/** Lessons in course order: lesson 1, then later lessons. */
export function listUniversityLessons(): UniversityLesson[] {
  return getAllContent("university")
    .map((item): UniversityLesson => {
      const fm = item.frontmatter;
      const cluster = (fm.cluster || "general").trim().toLowerCase();
      const clusters = normalizeClusters(cluster, fm.clusters);
      const image = fm.coverImage || fm.image || undefined;
      return {
        slug: item.slug,
        href: `/university/${item.slug}`,
        title: fm.title,
        description: fm.description || fm.summary || "",
        publishedAt: fm.publishedAt || "",
        author: fm.author || "Lychee",
        readingTime: fm.readingTime?.trim() || undefined,
        lesson: typeof fm.lesson === "number" ? fm.lesson : Number.MAX_SAFE_INTEGER,
        cluster,
        clusterLabel: clusterLabel(cluster),
        clusters,
        clusterLabels: clusters.map(clusterLabel),
        image,
        featured: Boolean(fm.featured),
        videoUrl: fm.videoUrl?.trim() || undefined,
        videoDuration: fm.videoDuration?.trim() || undefined,
      };
    })
    .sort((a, b) => a.lesson - b.lesson || a.publishedAt.localeCompare(b.publishedAt) || a.title.localeCompare(b.title));
}
