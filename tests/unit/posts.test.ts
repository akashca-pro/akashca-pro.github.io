import { describe, expect, it } from 'vitest';
import {
  adjacentPosts,
  chunk,
  collectTags,
  isPublished,
  pageHref,
  postHref,
  postsWithTag,
  readingTime,
  sortPosts,
  tagHref,
  type PostLike,
} from '../../src/lib/posts';

function post(id: string, date: string, opts: { draft?: boolean; tags?: string[] } = {}): PostLike {
  return {
    id,
    data: { pubDate: new Date(date), draft: opts.draft ?? false, tags: opts.tags ?? [] },
  };
}

describe('isPublished', () => {
  it('hides a draft in production', () => {
    expect(isPublished(post('a', '2026-01-01', { draft: true }), true)).toBe(false);
  });

  it('shows a draft in development', () => {
    expect(isPublished(post('a', '2026-01-01', { draft: true }), false)).toBe(true);
  });

  it('shows a non-draft in production and development', () => {
    expect(isPublished(post('a', '2026-01-01'), true)).toBe(true);
    expect(isPublished(post('a', '2026-01-01'), false)).toBe(true);
  });

  it('does not hide a post dated in the future', () => {
    expect(isPublished(post('a', '2999-01-01'), true)).toBe(true);
  });
});

describe('sortPosts', () => {
  it('orders newest first', () => {
    const sorted = sortPosts([
      post('old', '2025-01-01'),
      post('new', '2026-06-01'),
      post('mid', '2026-01-01'),
    ]);
    expect(sorted.map((p) => p.id)).toEqual(['new', 'mid', 'old']);
  });

  it('breaks date ties by id, ascending', () => {
    const sorted = sortPosts([post('b', '2026-01-01'), post('a', '2026-01-01')]);
    expect(sorted.map((p) => p.id)).toEqual(['a', 'b']);
  });

  it('does not mutate its input', () => {
    const input = [post('old', '2025-01-01'), post('new', '2026-01-01')];
    sortPosts(input);
    expect(input.map((p) => p.id)).toEqual(['old', 'new']);
  });
});

describe('readingTime', () => {
  it('is 1 minute for empty text', () => {
    expect(readingTime('')).toBe(1);
  });

  it('is 1 minute for exactly 200 words', () => {
    expect(readingTime(Array(200).fill('word').join(' '))).toBe(1);
  });

  it('rounds up: 201 words is 2 minutes', () => {
    expect(readingTime(Array(201).fill('word').join(' '))).toBe(2);
  });

  it('counts words across newlines and repeated spaces', () => {
    expect(readingTime(Array(401).fill('word').join(' \n  '))).toBe(3);
  });
});

describe('collectTags', () => {
  it('counts posts per tag and sorts alphabetically', () => {
    const tags = collectTags([
      post('a', '2026-01-01', { tags: ['linux', 'aws'] }),
      post('b', '2026-01-02', { tags: ['aws'] }),
      post('c', '2026-01-03'),
    ]);
    expect(tags).toEqual([
      { tag: 'aws', count: 2 },
      { tag: 'linux', count: 1 },
    ]);
  });

  it('returns an empty list when there are no posts', () => {
    expect(collectTags([])).toEqual([]);
  });
});

describe('postsWithTag', () => {
  const posts = [
    post('a', '2026-03-01', { tags: ['aws', 'linux'] }),
    post('b', '2026-02-01', { tags: ['linux'] }),
    post('c', '2026-01-01', { tags: ['aws'] }),
  ];

  it('keeps the posts that carry the tag, in the order given', () => {
    expect(postsWithTag(posts, 'aws').map((p) => p.id)).toEqual(['a', 'c']);
  });

  it('matches whole tags only and returns nothing for an unused tag', () => {
    expect(postsWithTag(posts, 'lin')).toEqual([]);
    expect(postsWithTag(posts, 'docker')).toEqual([]);
  });
});

describe('adjacentPosts', () => {
  const sorted = [{ id: 'newest' }, { id: 'middle' }, { id: 'oldest' }];

  it('returns both neighbours for a post in the middle', () => {
    expect(adjacentPosts(sorted, 'middle')).toEqual({
      newer: { id: 'newest' },
      older: { id: 'oldest' },
    });
  });

  it('has no newer post for the newest', () => {
    expect(adjacentPosts(sorted, 'newest')).toEqual({ newer: undefined, older: { id: 'middle' } });
  });

  it('has no older post for the oldest', () => {
    expect(adjacentPosts(sorted, 'oldest')).toEqual({ newer: { id: 'middle' }, older: undefined });
  });

  it('returns nothing for an unknown id', () => {
    expect(adjacentPosts(sorted, 'missing')).toEqual({ newer: undefined, older: undefined });
  });
});

describe('chunk', () => {
  it('splits into pages of the given size, last page partial', () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });

  it('returns one page when everything fits', () => {
    expect(chunk([1, 2], 10)).toEqual([[1, 2]]);
  });

  it('returns no pages for an empty list', () => {
    expect(chunk([], 10)).toEqual([]);
  });

  it('rejects a page size below 1 instead of looping forever', () => {
    expect(() => chunk([1, 2], 0)).toThrow(RangeError);
    expect(() => chunk([1, 2], Number.NaN)).toThrow(RangeError);
  });
});

describe('pageHref', () => {
  it('is the home page for page 1', () => {
    expect(pageHref(1)).toBe('/');
  });

  it('is /page/N/ for later pages', () => {
    expect(pageHref(2)).toBe('/page/2/');
    expect(pageHref(13)).toBe('/page/13/');
  });
});

describe('postHref and tagHref', () => {
  it('build the post and tag URLs, each with a trailing slash', () => {
    expect(postHref('hello-world')).toBe('/blog/hello-world/');
    expect(tagHref('site-reliability')).toBe('/tags/site-reliability/');
  });
});
