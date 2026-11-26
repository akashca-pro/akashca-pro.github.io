import rss from '@astrojs/rss';
import type { APIContext } from 'astro';
import { getPosts } from '../lib/get-posts';
import { site } from '../site.config';

export async function GET(context: APIContext) {
  if (!context.site) throw new Error('`site` is not set in astro.config.mjs');
  const posts = await getPosts();
  return rss({
    title: site.name,
    description: site.description,
    site: context.site,
    items: posts.map((post) => ({
      title: post.data.title,
      description: post.data.description,
      pubDate: post.data.pubDate,
      link: `/blog/${post.id}/`,
    })),
  });
}
