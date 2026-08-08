import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";

const LOCALES = ["en", "fr", "de", "es", "zh", "ar"];

// https://astro.build/config
export default defineConfig({
  site: "https://opseron.com",
  trailingSlash: "always",
  compressHTML: true,
  build: {
    inlineStylesheets: "auto",
  },
  i18n: {
    defaultLocale: "en",
    locales: LOCALES,
    routing: {
      prefixDefaultLocale: false,
    },
  },
  integrations: [
    sitemap({
      i18n: {
        defaultLocale: "en",
        locales: {
          en: "en",
          fr: "fr",
          de: "de",
          es: "es",
          zh: "zh",
          ar: "ar",
        },
      },
      filter: (page) => !page.includes("/404"),
    }),
  ],
});
