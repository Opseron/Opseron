import { defineCollection, z } from "astro:content";
import { glob } from "astro/loaders";

const blog = defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./src/content/blog" }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    pubDate: z.date(),
    lang: z.enum(["en", "fr", "de", "es", "zh", "ar"]),
    /** Translation twin key: posts sharing a key are the same article in different languages */
    slugKey: z.string(),
    category: z.string(),
    tags: z.array(z.string()).default([]),
    readTime: z.string(),
  }),
});

export const collections = { blog };
