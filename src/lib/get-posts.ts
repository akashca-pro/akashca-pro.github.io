import { getCollection } from 'astro:content';
import { isPublished, sortPosts } from './posts';

/** Every post that should be visible in this build, newest first. */
export async function getPosts() {
  const all = await getCollection('blog');
  return sortPosts(all.filter((post) => isPublished(post, import.meta.env.PROD)));
}
