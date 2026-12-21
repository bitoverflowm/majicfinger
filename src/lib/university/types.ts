export type UniversityLesson = {
  slug: string;
  href: string;
  title: string;
  description: string;
  publishedAt: string;
  author: string;
  readingTime?: string;
  lesson: number;
  /** Lowercase topic cluster, e.g. "predictions". */
  cluster: string;
  clusterLabel: string;
  /** All filter tags for this lesson (primary cluster first). */
  clusters: string[];
  /** Labels for `clusters`, same order. */
  clusterLabels: string[];
  image?: string;
  featured: boolean;
  videoUrl?: string;
  videoDuration?: string;
};
