/** Site-wide text and links. The site URL lives in astro.config.mjs (`site`). */
export const site = {
  /** Shown in the header, the footer and every page title. */
  name: 'Akash C A',
  /** Not shown on a page. Search engines, link previews and the RSS feed use it. */
  description: 'The blog of Akash C A, DevOps Engineer.',
  author: 'Akash C A',
  /** Shown under the author's name on the About page. */
  role: 'DevOps Engineer',
  /** The About page's "email me" button writes to this address. Empty hides the button. */
  email: 'akashca656@gmail.com',
  /** Shown on the About page and in the footer. A link with an empty URL is not shown. */
  social: {
    github: 'https://github.com/akashca-pro',
    linkedin: 'https://www.linkedin.com/in/akash-c-a-133524330',
  },
  postsPerPage: 10,
};
