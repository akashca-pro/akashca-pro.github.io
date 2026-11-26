import { site } from '../site.config';

/** The profiles set in site.config.ts, for the About page and the footer. One with an empty URL is left out. */
export const socialLinks = [
  { label: 'github', href: site.social.github },
  { label: 'linkedin', href: site.social.linkedin },
].filter((link) => link.href !== '');
