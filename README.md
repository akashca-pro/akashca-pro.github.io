# blog

Personal blog at https://akashca-pro.github.io. Built with Astro and hosted on GitHub Pages.

All Node tooling runs in Docker. Do not run `npm` or `node` on the host.

## Commands

| Command | What it does |
|---|---|
| `docker compose run --rm site npm install` | Install dependencies. Run once, and again after `package.json` changes. |
| `docker compose up` | Dev server at http://localhost:4321. Drafts are visible. Ctrl+C stops it. |
| `docker compose run --rm site npm run verify` | Type-check, unit tests, production build and build tests. Run before pushing. |
| `docker compose run --rm --service-ports site npm run preview -- --host 0.0.0.0` | Serve the last production build at http://localhost:4321. Run it after `verify`, and stop the dev server first because both use port 4321. Search works here, not on the dev server. |

## Writing a post

1. Create a folder `src/content/blog/<slug>/`. The folder name becomes the URL `/blog/<slug>/`, so use lowercase letters, digits and hyphens only.
2. Add `index.md` to it:

   ```md
   ---
   title: Post title
   description: One or two sentences. Shown on the card and in link previews.
   pubDate: 2026-12-01
   tags: [aws, networking]
   cover: ./cover.png
   coverAlt: What the cover shows
   draft: true
   ---

   The post, in Markdown.
   ```

3. The cover is optional. To use one, put the image next to `index.md`, ideally 1600x900. To go without, delete the `cover` and `coverAlt` lines; the card then shows the first tag as text. A `cover` line that points to a missing file fails the build.
4. Preview with `docker compose up`. Drafts show there with a `draft` label.
5. To publish, remove `draft: true`, commit and push to `main`.

Frontmatter rules: `title` (max 120 characters), `description` (max 200) and `pubDate` are required. Tags use lowercase letters and digits, with hyphens between words, such as `aws`, `k8s` or `site-reliability`. A mistake fails the build and names the file and field. To show an "updated" date on a post, add a line such as `updatedDate: 2026-12-15`.

`src/content/blog/markdown-style-guide/` is a draft that shows every supported Markdown element.

## Site settings

The site name, description, author, role, contact email and social links are in `src/site.config.ts`. The About page (`src/pages/about.astro`) shows the author, role, an "email me" button and the social links from there; the site name in the header links to it. Colors and font stacks are in `src/styles/tokens.css`; the font files themselves are imported at the top of `src/layouts/BaseLayout.astro`. The site URL is in `astro.config.mjs` and `public/robots.txt`.

## Deploying

Pushing to `main` runs `.github/workflows/deploy.yml`, which runs `npm run verify` and publishes the result to GitHub Pages. If verification fails, the live site stays as it was.

One-time setup on GitHub: the repository must be named `akashca-pro.github.io` and be public, and under Settings, Pages, the Source must be "GitHub Actions".
