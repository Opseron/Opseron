import rss from "@astrojs/rss";
import { getCollection } from "astro:content";
import { SITE } from "../i18n/locales";
import type { APIContext } from "astro";

export async function GET(context: APIContext) {
  const posts = (await getCollection("blog")).sort(
    (a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf()
  );
  return rss({
    title: `${SITE.name} — Blog`,
    description: "Opseron engineering, product and strategy notes.",
    site: context.site ?? SITE.url,
    items: posts.map((post) => ({
      title: post.data.title,
      description: post.data.description,
      pubDate: post.data.pubDate,
      link: post.data.lang === "en"
        ? `/blog/${post.id}/`
        : `/${post.data.lang}/blog/${post.id}/`,
      categories: [post.data.category],
    })),
  });
}
