// Runs against the production build in dist/. Run `npm run build` first.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

const dist = join(process.cwd(), 'dist');
const exists = (path: string) => existsSync(join(dist, path));
const read = (path: string) => readFileSync(join(dist, path), 'utf8');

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

describe('layout', () => {
  it('sets the theme before first paint', () => {
    const html = read('index.html');
    const head = html.slice(0, html.indexOf('</head>'));
    expect(head).toContain("localStorage.getItem('theme')");
  });

  it('renders the theme toggle hidden until its script runs', () => {
    expect(read('index.html')).toMatch(/<button id="theme-toggle"[^>]* hidden/);
  });

  it('has a canonical URL, a feed link and the favicon', () => {
    const html = read('index.html');
    expect(html).toContain('<link rel="canonical" href="https://akashca-pro.github.io/">');
    expect(html).toContain('href="/rss.xml"');
    expect(exists('favicon.svg')).toBe(true);
  });
});

describe('home page', () => {
  it('lists the hello-world post', () => {
    expect(read('index.html')).toContain('href="/blog/hello-world/"');
  });

  it('shows the cover as an optimized image', () => {
    expect(read('index.html')).toMatch(/<img[^>]+src="\/_astro\/cover\.[^"]+\.webp"/);
  });

  it('shows the date and reading time', () => {
    expect(read('index.html')).toMatch(/25 Nov 2026<\/time> · 1 min read/);
  });
});

describe('post page', () => {
  it('exists for hello-world', () => {
    expect(exists('blog/hello-world/index.html')).toBe(true);
  });

  it('serves the cover as an optimized image', () => {
    expect(read('blog/hello-world/index.html')).toMatch(/<img[^>]+src="\/_astro\/cover\.[^"]+\.webp"/);
  });

  it('has an absolute social preview image', () => {
    expect(read('blog/hello-world/index.html')).toMatch(
      /<meta property="og:image" content="https:\/\/akashca-pro\.github\.io\/_astro\/cover\.[^"]+\.jpe?g">/,
    );
  });

  it('marks the article for indexing', () => {
    expect(read('blog/hello-world/index.html')).toContain('data-pagefind-body');
  });

  it('highlights code with both themes', () => {
    const html = read('blog/hello-world/index.html');
    expect(html).toContain('--shiki-light:');
    expect(html).toContain('--shiki-dark:');
  });
});

describe('tag pages', () => {
  it('lists every tag with its count', () => {
    expect(read('tags/index.html')).toMatch(/href="\/tags\/meta\/"[^>]*>#meta<\/a> <span[^>]*>\(1\)<\/span>/);
  });

  it('has a page per tag that lists its posts', () => {
    expect(read('tags/meta/index.html')).toContain('href="/blog/hello-world/"');
  });
});

describe('static pages', () => {
  it('has an about page', () => {
    expect(read('about/index.html')).toContain('<title>About · akashca</title>');
  });

  it('has a 404 page that links home', () => {
    expect(read('404.html')).toContain('href="/"');
  });
});

describe('search', () => {
  it('has a search page that loads the Pagefind components', () => {
    const html = read('search/index.html');
    expect(html).toContain('<pagefind-input');
    expect(html).toContain('src="/pagefind/pagefind-component-ui.js"');
  });

  it('builds the search index', () => {
    expect(exists('pagefind/pagefind.js')).toBe(true);
    expect(exists('pagefind/pagefind-component-ui.js')).toBe(true);
    expect(exists('pagefind/pagefind-component-ui.css')).toBe(true);
  });
});

describe('feeds', () => {
  it('includes the hello-world post in the RSS feed', () => {
    expect(read('rss.xml')).toContain('https://akashca-pro.github.io/blog/hello-world/');
  });

  it('has a sitemap that robots.txt points to', () => {
    expect(exists('sitemap-index.xml')).toBe(true);
    expect(read('robots.txt')).toContain('Sitemap: https://akashca-pro.github.io/sitemap-index.xml');
  });
});

describe('drafts', () => {
  it('leaves the draft post out of every page and feed', () => {
    expect(exists('blog/markdown-style-guide')).toBe(false);
    const leaks = siteFiles()
      .filter((file) => /\.(html|xml)$/.test(file))
      .filter((file) => read(file).includes('markdown-style-guide'));
    expect(leaks).toEqual([]);
  });
});

describe('motion', () => {
  it('ships no transitions or animations in the site styles', () => {
    const motion = /\b(transition|animation)(-[a-z-]+)?\s*:|@keyframes|scroll-behavior/;
    const offenders = siteFiles().filter((file) => {
      if (file.endsWith('.css')) return motion.test(read(file));
      if (file.endsWith('.html')) {
        const styles = [...read(file).matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)];
        return styles.some((match) => motion.test(match[1] ?? ''));
      }
      return false;
    });
    expect(offenders).toEqual([]);
  });
});
