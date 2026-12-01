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
  /** The comments section under each post. See "Comments" in the README. */
  comments: {
    /**
     * The Firebase project that stores comments and handles Google sign-in. Copy the
     * values from the Firebase console (Project settings, Your apps). They identify the
     * project and are not secrets. While any of them is empty, posts show no comments.
     */
    firebase: {
      apiKey: 'AIzaSyB5UvV-CdjRnzh7KzFDZ7BazQ5Lp6La4bo',
      authDomain: 'personalblog-6848b.firebaseapp.com',
      projectId: 'personalblog-6848b',
      appId: '1:838306039680:web:8b2687a22971f99b3da365',
    },
    /**
     * The Google account that is the blog's author: it can delete any comment, and its
     * own comments are marked "author". firestore.rules must name the same address.
     */
    authorEmail: 'akashca656@gmail.com',
  },
};
