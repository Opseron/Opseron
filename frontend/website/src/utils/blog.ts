import { getCollection } from "astro:content";
import type { Locale } from "../i18n/locales";
import { LOCALES } from "../i18n/locales";
import { canonicalUrl } from "./url";

export interface BlogAlternate {
  code: Locale;
  href: string;
}

/** hreflang alternates for a post: every locale that has the same article (slugKey twin). */
export async function blogAlternates(postId: string): Promise<BlogAlternate[]> {
  const posts = await getCollection("blog");
  const post = posts.find((p) => p.id === postId);
  if (!post) return [];
  const links: BlogAlternate[] = [];
  for (const l of LOCALES) {
    const twin = posts.find((p) => p.data.slugKey === post.data.slugKey && p.data.lang === l.code);
    if (twin) links.push({ code: l.code, href: canonicalUrl(l.code, `/blog/${twin.id}`) });
  }
  return links;
}