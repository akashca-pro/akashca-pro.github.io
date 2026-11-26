import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const blog = defineCollection({
  // One folder per post: src/content/blog/<slug>/index.md. The folder name is the id
  // and becomes the URL, so it must be safe to use in one.
  loader: glob({
    base: './src/content/blog',
    pattern: '*/index.md',
    generateId: ({ entry }) => {
      const slug = entry.split('/')[0]!;
      if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) {
        throw new Error(
          `Post folder "${slug}" must use lowercase letters, digits and hyphens only, because it becomes the URL.`,
        );
      }
      return slug;
    },
  }),
  schema: ({ image }) =>
    z.object({
      title: z.string().max(120),
      description: z.string().max(200),
      pubDate: z.coerce.date(),
      updatedDate: z.coerce.date().optional(),
      tags: z.array(z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)).default([]),
      cover: image().optional(),
      coverAlt: z.string().default(''),
      draft: z.boolean().default(false),
    }),
});

export const collections = { blog };
