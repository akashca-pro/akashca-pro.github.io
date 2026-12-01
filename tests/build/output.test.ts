// Acceptance tests for the production build in dist/. Run `npm run build` first.
//
// No test names a particular post. What to expect is worked out from the posts in
// src/content/blog, so adding, editing or deleting a post never breaks a test.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import config from '../../astro.config.mjs';
import { COMMENTS_ANCHOR, resolveFirebaseConfig } from '../../src/lib/comments';
import { formatDate } from '../../src/lib/format';
import { adjacentPosts, chunk, collectTags, sortPosts } from '../../src/lib/posts';
import { site } from '../../src/site.config';

const root = process.cwd();
const dist = join(root, 'dist');
const blogDir = join(root, 'src', 'content', 'blog');
const origin = String(config.site).replace(/\/$/, '');

const exists = (path: string) => existsSync(join(dist, path));
const read = (path: string) => readFileSync(join(dist, path), 'utf8');

interface SourcePost {
  id: string;
  data: { pubDate: Date; draft: boolean; tags: string[] };
  hasCover: boolean;
  hasCode: boolean;
}

/** A frontmatter value without its quotes or a trailing `# comment`. */
function scalar(value: string): string {
  const trimmed = value.trim();
  const quoted = /^(['"])(.*?)\1/.exec(trimmed);
  return quoted ? (quoted[2] ?? '') : trimmed.replace(/(^|\s)#.*$/, '');
}

/**
 * Reads the frontmatter fields the tests need. It understands one value per line,
 * with or without quotes or a trailing comment, and tags as `[a, b]` on one line or
 * as a dashed list. That covers how posts are written here; it is not a YAML parser.
 */
function readSourcePosts(): SourcePost[] {
  return readdirSync(blogDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(blogDir, entry.name, 'index.md')))
    .map((entry) => {
      const text = readFileSync(join(blogDir, entry.name, 'index.md'), 'utf8').replace(/\r\n/g, '\n');
      const end = text.indexOf('\n---', 3);
      const frontmatter = text.slice(0, end);
      const body = text.slice(end + 4);
      const field = (name: string) =>
        scalar(new RegExp(`^${name}:[ \\t]*(.*)$`, 'm').exec(frontmatter)?.[1] ?? '');
      const dashed = /^tags:[ \t]*(?:#.*)?\n((?:[ \t]*-[ \t]*.+\n?)+)/m.exec(frontmatter)?.[1];
      const tags = dashed
        ? dashed.split('\n').map((line) => line.replace(/^[ \t]*-/, ''))
        : field('tags').replace(/^\[|\]$/g, '').split(',');
      return {
        id: entry.name,
        data: {
          pubDate: new Date(field('pubDate')),
          draft: field('draft') === 'true',
          tags: tags.map(scalar).filter(Boolean),
        },
        hasCover: field('cover') !== '',
        hasCode: /^```/m.test(body),
      };
    });
}

const sourcePosts = readSourcePosts();
// Read straight from the frontmatter, not through isPublished(), so a bug there cannot hide here.
const published = sortPosts(sourcePosts.filter((post) => !post.data.draft));
const drafts = sourcePosts.filter((post) => post.data.draft);
const listPages = chunk(published, site.postsPerPage);
const ids = (posts: SourcePost[]) => posts.map((post) => post.id);
const postHtml = (post: SourcePost) => read(`blog/${post.id}/index.html`);

/** The posts a page links to, in page order, each once. */
function linkedPosts(html: string): string[] {
  const slugs = [...html.matchAll(/href="\/blog\/([^"/]+)\/"/g)].map((match) => match[1] ?? '');
  return slugs.filter((slug, index) => slugs.indexOf(slug) === index);
}

/** The markup of one post's card on a listing page. */
function card(html: string, post: SourcePost): string {
  return html.split('<article').find((part) => part.includes(`href="/blog/${post.id}/"`)) ?? '';
}

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });
}

/** Every built file except Pagefind's own, relative to dist/ with forward slashes. */
function siteFiles(): string[] {
  return walk(dist)
    .map((file) => relative(dist, file).split(sep).join('/'))
    .filter((file) => !file.startsWith('pagefind/'));
}

beforeAll(() => {
  if (!existsSync(dist)) throw new Error('dist/ does not exist. Run `npm run build` first.');
});

describe('layout', () => {
  it('sets the theme with a plain inline script in the head', () => {
    const html = read('index.html');
    const head = html.slice(0, html.indexOf('</head>'));
    // No attributes on the tag: a module or deferred script would run after first paint.
    expect(head).toMatch(/<script>[^<]*localStorage\.getItem\('theme'\)/);
  });

  it('renders the theme toggle hidden until its script runs', () => {
    expect(read('index.html')).toMatch(/<button id="theme-toggle"[^>]*\shidden[\s>]/);
  });

  it('has a canonical URL, a feed link and the favicon', () => {
    const html = read('index.html');
    expect(html).toContain(`<link rel="canonical" href="${origin}/">`);
    expect(html).toContain('href="/rss.xml"');
    expect(exists('favicon.svg')).toBe(true);
  });

  it('links the site name to the about page and the menu to the post list', () => {
    const html = read('index.html');
    const header = html.slice(html.indexOf('<header'), html.indexOf('</header>'));
    const beforeMenu = header.slice(0, header.indexOf('<nav'));
    const menu = header.slice(header.indexOf('<nav'));
    expect(beforeMenu).toMatch(/<a[^>]*href="\/about\/"[^>]*>[^<]+<\/a>/);
    // The name no longer leads home, so the menu has to.
    expect(menu).toMatch(/<a[^>]*href="\/"[^>]*>[^<]+<\/a>/);
  });
});

describe('home page', () => {
  it('has exactly one top-level heading', () => {
    expect([...read('index.html').matchAll(/<h1[\s>]/g)]).toHaveLength(1);
  });

  it('lists the newest posts, newest first', () => {
    expect(linkedPosts(read('index.html'))).toEqual(ids(listPages[0] ?? []));
  });

  it('says so only when there are no posts', () => {
    expect(read('index.html').includes('No posts yet.')).toBe(published.length === 0);
  });

  it('shows a cover image or a text tile on every card', () => {
    const html = read('index.html');
    for (const post of listPages[0] ?? []) {
      if (post.hasCover) {
        expect(card(html, post), post.id).toMatch(/<img[^>]+src="\/_astro\/[^"]+"/);
      } else {
        expect(card(html, post), post.id).toContain('class="tile"');
      }
    }
  });

  it('shows the date and reading time on every card', () => {
    const html = read('index.html');
    for (const post of listPages[0] ?? []) {
      expect(card(html, post), post.id).toContain(`${formatDate(post.data.pubDate)}</time> · `);
      expect(card(html, post), post.id).toMatch(/ · \d+ min read/);
    }
  });

  it('puts older posts on /page/N/ and builds no page beyond the last', () => {
    listPages.slice(1).forEach((posts, index) => {
      expect(linkedPosts(read(`page/${index + 2}/index.html`))).toEqual(ids(posts));
    });
    expect(exists(`page/${Math.max(listPages.length, 1) + 1}/index.html`)).toBe(false);
  });
});

describe('post page', () => {
  it('exists for every published post', () => {
    for (const post of published) {
      expect(exists(`blog/${post.id}/index.html`), post.id).toBe(true);
    }
  });

  it('gives a post with a cover a processed image and an absolute social preview', () => {
    for (const post of published) {
      const html = postHtml(post);
      if (post.hasCover) {
        expect(html, post.id).toMatch(/<img[^>]+src="\/_astro\/[^"]+"[^>]+class="cover"/);
        expect(html, post.id).toContain(`<meta property="og:image" content="${origin}/_astro/`);
      } else {
        expect(html, post.id).not.toContain('og:image');
      }
    }
  });

  it('marks every article for the search index', () => {
    for (const post of published) {
      expect(postHtml(post), post.id).toContain('data-pagefind-body');
    }
  });

  it('highlights code with both themes', () => {
    for (const post of published.filter((candidate) => candidate.hasCode)) {
      expect(postHtml(post), post.id).toContain('--shiki-light:');
      expect(postHtml(post), post.id).toContain('--shiki-dark:');
    }
  });

  it('links every post to its older and newer neighbour', () => {
    for (const post of published) {
      const { newer, older } = adjacentPosts(published, post.id);
      for (const neighbour of [newer, older]) {
        if (neighbour) expect(postHtml(post), post.id).toContain(`href="/blog/${neighbour.id}/"`);
      }
    }
  });
});

describe('tag pages', () => {
  it('lists exactly the tags of published posts, each with its post count', () => {
    const html = read('tags/index.html');
    const tags = collectTags(published);
    expect(html.includes('No tags yet.')).toBe(tags.length === 0);
    const listed = [...html.matchAll(/href="\/tags\/([^"/]+)\/"/g)].map((match) => match[1]);
    expect(listed).toEqual(tags.map(({ tag }) => tag));
    for (const { tag, count } of tags) {
      expect(html).toMatch(new RegExp(`href="/tags/${tag}/"[^>]*>#${tag}</a> <span[^>]*>\\(${count}\\)</span>`));
    }
  });

  it('builds no page for a tag that only drafts use', () => {
    const publishedTags = new Set(collectTags(published).map(({ tag }) => tag));
    const draftOnly = collectTags(drafts).filter(({ tag }) => !publishedTags.has(tag));
    for (const { tag } of draftOnly) {
      expect(exists(`tags/${tag}/index.html`), tag).toBe(false);
    }
  });

  it('has a page per tag that lists exactly its posts', () => {
    for (const { tag } of collectTags(published)) {
      const tagged = published.filter((post) => post.data.tags.includes(tag));
      expect(linkedPosts(read(`tags/${tag}/index.html`)), tag).toEqual(ids(tagged));
    }
  });
});

describe('static pages', () => {
  // Checks structure and the settings in site.config.ts, never fixed wording, so
  // changing a name, a link or the email there never fails this.
  it('has an about page with one top-level heading and the links from the site settings', () => {
    const html = read('about/index.html');
    expect(html).toMatch(/<title>[^<]+<\/title>/);
    expect([...html.matchAll(/<h1[\s>]/g)]).toHaveLength(1);
    // Only <main>: the footer repeats the social links on every page.
    const main = html.slice(html.indexOf('<main'), html.indexOf('</main>'));
    for (const href of [site.social.github, site.social.linkedin].filter((url) => url !== '')) {
      expect(main).toContain(`href="${href}"`);
    }
    // The email button is there exactly when an address is set.
    expect(main.includes('href="mailto:')).toBe(site.email !== '');
    if (site.email !== '') expect(main).toContain(`href="mailto:${site.email}"`);
  });

  it('has a 404 page that says so, links back and stays out of search engines', () => {
    const html = read('404.html');
    expect(html).toMatch(/<h1[^>]*>404<\/h1>/);
    expect(html).toContain('Go to the home page');
    expect(html).toContain('<meta name="robots" content="noindex">');
  });
});

describe('search', () => {
  it('has a search page that loads the Pagefind components', () => {
    const html = read('search/index.html');
    expect(html).toContain('<pagefind-input');
    expect(html).toContain('src="/pagefind/pagefind-component-ui.js"');
  });

  it('indexes the published posts and nothing else', () => {
    expect(exists('pagefind/pagefind.js')).toBe(true);
    expect(exists('pagefind/pagefind-component-ui.js')).toBe(true);
    expect(exists('pagefind/pagefind-component-ui.css')).toBe(true);
    if (published.length === 0) return;
    const entry = JSON.parse(read('pagefind/pagefind-entry.json')) as {
      languages: Record<string, { page_count: number }>;
    };
    const indexed = Object.values(entry.languages).reduce((sum, language) => sum + language.page_count, 0);
    expect(indexed).toBe(published.length);
  });
});

describe('feeds', () => {
  it('lists the published posts in the RSS feed, newest first', () => {
    const links = [...read('rss.xml').matchAll(/<link>([^<]+)<\/link>/g)].map((match) => match[1]);
    const postLinks = links.filter((link) => link?.includes('/blog/'));
    expect(postLinks).toEqual(published.map((post) => `${origin}/blog/${post.id}/`));
  });

  it('has a sitemap that robots.txt points to', () => {
    expect(exists('sitemap-index.xml')).toBe(true);
    expect(read('robots.txt')).toContain(`Sitemap: ${origin}/sitemap-index.xml`);
  });
});

describe('comments', () => {
  // The same decision src/lib/comments-config.ts makes for the build under test.
  const useEmulator = process.env.PUBLIC_COMMENTS_EMULATOR === 'true';
  const commentsOn = resolveFirebaseConfig(site.comments.firebase, useEmulator) !== null;
  const isPostPage = (file: string) => /^blog\/[^/]+\/index\.html$/.test(file);
  // The section's opening tag. A post cannot contain it: Markdown shows HTML in code as
  // text, and a heading called "Comments" gets an id, not this class.
  const SECTION = '<section class="post-comments"';
  // "identitytoolkit" is the address of Google's sign-in service, so it marks the Firebase code.
  const firebaseChunks = () =>
    siteFiles().filter((file) => file.endsWith('.js') && read(file).includes('identitytoolkit'));

  /** The scripts a page loads straight away, with everything they import statically. */
  function eagerScripts(html: string): string[] {
    const found = new Set<string>();
    const visit = (file: string) => {
      if (found.has(file) || !exists(file)) return;
      found.add(file);
      const folder = file.slice(0, file.lastIndexOf('/') + 1);
      // `import x from "./a.js"`, `import "./a.js"` and `export ... from "./a.js"`, but not `import("./a.js")`.
      for (const match of read(file).matchAll(/(?:\bfrom|\bimport)\s*["'](\.[^"']+)["']/g)) {
        visit(join('/', folder, match[1] ?? '').split(sep).join('/').replace(/^\//, ''));
      }
    };
    for (const match of html.matchAll(/<(?:script|link)[^>]+(?:src|href)="\/([^"]+\.js)"/g)) visit(match[1] ?? '');
    return [...found];
  }

  it('puts a comments section under every post exactly when a Firebase project is set', () => {
    for (const post of published) {
      const html = postHtml(post);
      expect(html.includes(SECTION), post.id).toBe(commentsOn);
      if (commentsOn) expect(html, post.id).toContain(`data-post-id="${post.id}"`);
    }
  });

  it('has no comments section on any other page', () => {
    const others = siteFiles().filter((file) => file.endsWith('.html') && !isPostPage(file));
    expect(others.filter((file) => read(file).includes(SECTION))).toEqual([]);
  });

  it('keeps the comments section outside the part of the post that search indexes', () => {
    if (!commentsOn) return;
    for (const post of published) {
      const html = postHtml(post);
      expect(html.indexOf(SECTION), post.id).toBeGreaterThan(html.lastIndexOf('</article>'));
    }
  });

  // A heading's id is made from its text and never has a dot; COMMENTS_ANCHOR does.
  it('gives the section an id no post heading can have, and nothing inside it an id', () => {
    if (!commentsOn) return;
    for (const post of published) {
      const html = postHtml(post);
      const section = html.slice(html.indexOf(SECTION), html.indexOf('</section>', html.indexOf(SECTION)));
      const ids = [...section.matchAll(/\sid="([^"]*)"/g)].map((match) => match[1]);
      expect(ids, post.id).toEqual([COMMENTS_ANCHOR]);
    }
  });

  it('links to the comments from under the title of every post, exactly when they are on', () => {
    for (const post of published) {
      const html = postHtml(post);
      const start = html.indexOf('<article');
      const header = html.slice(start, html.indexOf('</header>', start));
      expect(header.includes(`href="#${COMMENTS_ANCHOR}"`), post.id).toBe(commentsOn);
    }
  });

  it('loads the Firebase code only on demand, never with the page', () => {
    const chunks = firebaseChunks();
    if (commentsOn) expect(chunks.length).toBeGreaterThan(0);
    for (const page of siteFiles().filter((file) => file.endsWith('.html'))) {
      const eager = eagerScripts(read(page));
      expect(eager.filter((file) => chunks.includes(file)), page).toEqual([]);
    }
  });

  it('waits for the reader to get near the comments before fetching that code', () => {
    if (!commentsOn) return;
    const chunks = firebaseChunks();
    for (const post of published) {
      const eager = eagerScripts(postHtml(post)).map((file) => read(file));
      // The script that comes with the page holds the gate and the on-demand import.
      const loader = eager.find((source) => chunks.some((chunk) => source.includes(chunk.split('/').pop() ?? chunk)));
      expect(loader, post.id).toBeDefined();
      expect(loader, post.id).toContain('IntersectionObserver');
    }
  });
});

describe('drafts', () => {
  // Passes with nothing to check when no post is a draft.
  it('leaves every draft out of the pages, feed and sitemap', () => {
    const pages = siteFiles().filter((file) => /\.(html|xml)$/.test(file));
    for (const draft of drafts) {
      expect(exists(`blog/${draft.id}`), draft.id).toBe(false);
      const leaks = pages.filter((file) => read(file).includes(`/blog/${draft.id}/`));
      expect(leaks, draft.id).toEqual([]);
    }
  });
});

describe('motion', () => {
  it('ships no transitions or animations in the site stylesheets', () => {
    const motion = /\b(transition|animation)(-[a-z-]+)?\s*:|@keyframes|scroll-behavior/;
    const offenders = siteFiles().filter((file) => {
      if (file.endsWith('.css')) return motion.test(read(file));
      if (file.endsWith('.html')) {
        // Only real <style> blocks: a post that shows CSS in a code sample is not an offender.
        const styles = [...read(file).matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)];
        return styles.some((match) => motion.test(match[1] ?? ''));
      }
      return false;
    });
    expect(offenders).toEqual([]);
  });
});
