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

## Comments

Each post has a comments section. Readers sign in with Google to comment. Firebase, on its free plan, handles the sign-in and stores the comments, so the blog still has no server of its own.

- **Settings:** `comments` in `src/site.config.ts`. While the `firebase` values there are empty, posts show no comments section.
- **What readers can do:** anyone can read. A signed-in reader can post plain text of up to 2,000 characters, once every 30 seconds, and delete their own comments. Nobody can edit a comment.
- **Moderating:** sign in under any post with the author's Google account (`authorEmail` in the settings). A delete link then shows on every comment. You can also delete in the Firebase console under Firestore Database, in `posts/<post>/comments`.
- **New comments:** nothing notifies you. Look under the posts or in the Firebase console.
- **Emails:** the blog shows only a commenter's name. Their email address is visible to you in the Firebase console under Authentication.

The rules for who may read and write are in `firestore.rules`, and Firebase enforces them on its side. Pushing to `main` does not publish them: after changing that file, run the rules tests, then paste the file into the Firebase console under Firestore Database, Rules, and publish.

### One-time Firebase setup

Use the Google account that owns the blog.

1. At https://console.firebase.google.com create a project. Google Analytics is not needed.
2. Under Build, Authentication, Sign-in method, enable Google.
3. Under Authentication, Settings, Authorized domains, add `akashca-pro.github.io`.
4. Under Build, Firestore Database, create a database: Standard edition, production mode.
5. Under Firestore Database, Rules, replace the text with the contents of `firestore.rules` and publish.
6. Under Project settings, Your apps, add a Web app (without Hosting) and copy `apiKey`, `authDomain`, `projectId` and `appId` into `src/site.config.ts`. These identify the project and are not secrets.

### Working on comments

| Command | What it does |
|---|---|
| `docker compose run --rm emulators npm run test:rules` | Tests `firestore.rules` against a local Firestore emulator. The first run builds the emulator image, which takes a few minutes. |
| `$env:PUBLIC_COMMENTS_EMULATOR = 'true'; docker compose --profile emulators up` | Dev server plus local emulators. Comments then use a throwaway local database and a fake Google sign-in, never the real project. |

## Deploying

Pushing to `main` runs `.github/workflows/deploy.yml`, which runs `npm run verify` and publishes the result to GitHub Pages. If verification fails, the live site stays as it was.

One-time setup on GitHub: the repository must be named `akashca-pro.github.io` and be public, and under Settings, Pages, the Source must be "GitHub Actions".
