/** The parts of a blog entry that the helpers below need. */
export interface PostLike {
  id: string;
  data: { pubDate: Date; draft: boolean; tags: string[] };
}

export interface TagCount {
  tag: string;
  count: number;
}

/** Drafts are visible on the dev server and excluded from production builds. */
export function isPublished(post: PostLike, isProd: boolean): boolean {
  return !isProd || !post.data.draft;
}

/** Newest first. Ties break by id, ascending, so the order is deterministic. */
export function sortPosts<T extends PostLike>(posts: T[]): T[] {
  return [...posts].sort(
    (a, b) => b.data.pubDate.getTime() - a.data.pubDate.getTime() || a.id.localeCompare(b.id),
  );
}

/**
 * Whole minutes at 200 words per minute, never less than 1. It counts every word of
 * the text it is given, so for raw Markdown that includes code blocks and URLs.
 */
export function readingTime(text: string): number {
  const words = text.split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 200));
}

/** Every tag with its post count, alphabetical. */
export function collectTags(posts: PostLike[]): TagCount[] {
  const counts = new Map<string, number>();
  for (const post of posts) {
    for (const tag of post.data.tags) {
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }
  return [...counts]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => a.tag.localeCompare(b.tag));
}

/** The posts that carry a tag, in the order given. */
export function postsWithTag<T extends PostLike>(posts: T[], tag: string): T[] {
  return posts.filter((post) => post.data.tags.includes(tag));
}

/** Neighbours of a post in a list that is already sorted newest first. */
export function adjacentPosts<T extends { id: string }>(
  sorted: T[],
  id: string,
): { newer: T | undefined; older: T | undefined } {
  const index = sorted.findIndex((post) => post.id === id);
  if (index === -1) return { newer: undefined, older: undefined };
  return { newer: sorted[index - 1], older: sorted[index + 1] };
}

/** Splits a list into pages of `size` items. An empty list has no pages. */
export function chunk<T>(items: T[], size: number): T[][] {
  // A size of 0 would loop forever, so fail with a clear message instead.
  if (!(size >= 1)) throw new RangeError(`Page size must be at least 1, got ${size}`);
  const pages: T[][] = [];
  for (let start = 0; start < items.length; start += size) {
    pages.push(items.slice(start, start + size));
  }
  return pages;
}

/** URL of a listing page. Page 1 is the home page. */
export function pageHref(page: number): string {
  return page === 1 ? '/' : `/page/${page}/`;
}

/** URL of a post page. The id is the post's folder name. */
export function postHref(id: string): string {
  return `/blog/${id}/`;
}

/** URL of the page that lists the posts with a tag. */
export function tagHref(tag: string): string {
  return `/tags/${tag}/`;
}
