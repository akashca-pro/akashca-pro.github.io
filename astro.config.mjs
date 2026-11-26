// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

// https://astro.build/config
export default defineConfig({
  site: 'https://akashca-pro.github.io',
  integrations: [sitemap()],
  markdown: {
    shikiConfig: {
      // Both themes are emitted as CSS variables; prose.css picks one per color scheme.
      themes: { light: 'github-light-default', dark: 'github-dark-default' },
      defaultColor: false,
    },
  },
  vite: {
    server: {
      // Set in compose.yaml. In Docker on Windows the container gets no file-change
      // events for the mounted project folder, so the dev server has to poll.
      watch: process.env.WATCH_POLLING === 'true' ? { usePolling: true, interval: 300 } : {},
    },
  },
});
