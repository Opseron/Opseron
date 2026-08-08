# @Opseron/frontend-website — Public Marketing Website

## 1. App Name & Purpose

**@Opseron/frontend-website** is the static, SEO-native public website for Opseron (`https://opseron.com`). It is a fully static Astro build with 6 locales — English (default, served at the root), French, German, Spanish, Chinese and Arabic (RTL). It exists to convert visitors: product pages, pricing, solutions, security, about, contact and a blog — all with localized content, hreflang, JSON-LD, OG images and a sitemap out of the box.

---

## 2. Tech Stack

| Layer | Technology |
|-------|-----------|
| Framework | Astro 7 (static output, Content Layer collections) |
| Language | TypeScript 5 (zero `tsconfig.json` in the package — CI typecheck auto-skips) |
| Styling | Design tokens in `src/styles/tokens.css` (single hex source) + `global.css` (var-only) |
| i18n | Hand-rolled typed content module (`src/i18n/*`) — no runtime dependency |
| Fonts | @fontsource (Bricolage Grotesque, Schibsted Grotesk, Instrument Serif, IBM Plex Mono, Noto Sans Arabic/SC) |
| Social images | `satori` + `sharp` (script `gen-og.mjs`) |
| RSS/sitemap | `@astrojs/rss`, `@astrojs/sitemap` |

---

## 3. Architecture Overview

The site is a **static multi-page site**. Every page exists in two files:

- `src/pages/<page>.astro` → the **English** version, served at `/` (or `/about`, etc.)
- `src/pages/[locale]/<page>.astro` → the **other 5 locales**, served at `/<locale>/...` via `getStaticPaths` (Astro i18n `prefixDefaultLocale: false`)
- `src/pages/[locale]/solutions/[id].astro` and `src/pages/solutions/[id].astro` → the 4 solution pages
- `src/pages/blog/[slug].astro` and `src/pages/[locale]/blog/[slug].astro` → blog posts from the `blog` content collection

Each page is a thin wrapper: it resolves the locale, looks up content via `contentFor(locale)`, then renders a shared `PageShell` + a `pages/*Body.astro` component. All page bodies live in `src/components/pages/` and receive `{ locale, content }` (or `{ id }` for solutions), so every page is defined once and localized in 6 places with no duplicated markup.

### i18n flow

```
src/i18n/locales.ts          → Locale union, LOCALES, SITE config (url, emails, repo)
src/i18n/types.ts            → SiteContent interfaces (strongly typed per page)
src/i18n/ui.ts               → UI strings (nav, footer, modules, common)
src/i18n/content/{en|fr|de|es|zh|ar}.ts → per-page content for all 6 locales
src/i18n/content/index.ts    → contentFor(locale) assembles ui + content (falls back to en)
```

Content is translated by hand in each of the 6 `content/*.ts` files. The English file is the source of truth.

---

## 4. Folder Structure

```
frontend/website/
├── astro.config.mjs          # site, i18n routing, sitemap
├── package.json
├── nginx.conf                # static serve + trailing-slash redirect + 404
├── public/
│   ├── favicon.svg
│   ├── robots.txt
│   ├── llms.txt
│   └── og/{en,fr,de,es,zh,ar}/home.png, og/en/logo.png   # generated
├── scripts/
│   ├── gen-og.mjs            # satori+sharp social image generator (`pnpm run og`)
│   └── fonts/                # static fonts for the OG generator (Barlow, Instrument Serif)
├── src/
│   ├── content.config.ts     # Astro Content Layer config (blog collection)
│   ├── content/blog/         # Markdown posts (4 EN + 4 FR, `lang` in frontmatter)
│   ├── i18n/                 # locales.ts, types.ts, ui.ts, content/{6}.ts, content/index.ts
│   ├── layouts/Base.astro    # html shell: SEO meta, hreflang, JSON-LD, header, footer, reveal script
│   ├── components/           # shared UI (Header, Footer, Ticker, ModuleGrid, CompareTable, ...)
│   ├── components/pages/     # one Body component per page + PageShell wrapper
│   └── pages/                # route files (EN root + `[locale]/` variants)
```

---

## 5. Pages & Routes

| Route (EN) | Other locales | Content |
|-----------|---------------|---------|
| `/` | `/{locale}/` | Home — hero, ticker, problem, chain, modules, dark cards, compare, quotes, blog CTAs |
| `/platform` | `/{locale}/platform/` | Architecture, pillars, real-time, modules, global |
| `/features` | `/{locale}/features/` | Feature groups (anchor IDs per group) |
| `/pricing` | `/{locale}/pricing/` | Tiers, comparison table, FAQ |
| `/solutions/{manufacturing\|distribution\|services\|retail}` | `/{locale}/solutions/<id>/` | Pain, how-it-works, outcomes, stats, other solutions |
| `/security` | `/{locale}/security/` | Pillars, operations, compliance |
| `/about` | `/{locale}/about/` | Story, numbers, values, principles |
| `/contact` | `/{locale}/contact/` | Mailto form (client-side validation), info, response times |
| `/blog` | `/{locale}/blog/` | Blog index filtered by locale |
| `/blog/<slug>` | `/{locale}/blog/<slug>/` | Blog post |
| `/404` | — | Custom 404 (English only, static) |
| `/rss.xml`, `/robots.txt`, `/llms.txt`, `/sitemap-index.xml` | — | SEO artifacts |

---

## 6. Design System

- **Tokens**: `--op-*` CSS custom properties defined in `src/styles/tokens.css` — the **only** file with raw hex values (allowlisted in `scripts/check-token-usage.mjs`). No hex anywhere else.
- **Palette**: cream `#f2efe9`, ink `#121212`, accent `#ff3e1a`, gold `#f5b942`; dark section variants included.
- **Fonts**: Bricolage Grotesque (display), Schibsted Grotesk (body), Instrument Serif (italic accent), IBM Plex Mono (labels/FIG captions), Noto Sans Arabic/SC (locales).
- **Motifs**: crosshair grid, numbered FIG captions, hairline rules, `data-reveal` scroll animations (IntersectionObserver, `prefers-reduced-motion` respected), RTL via `[dir="rtl"]`.
- **CI guard**: `scripts/check-token-usage.mjs` (repo root) scans `.ts/.tsx/.js/.jsx/.css` only — `.astro` files are not scanned, but the same discipline applies.

---

## 7. How to Run

### Prerequisites
- Node.js 20+, `pnpm` (or `npx astro`)

### Development
```bash
cd frontend/website
npm install
npm run dev      # astro dev, port 4321
```

### Production Build
```bash
npm run build    # astro build → dist/
npm run preview  # serve dist on port 4321
```

### Regenerate Social Images (requires static fonts in scripts/fonts/)
```bash
npm run og       # writes public/og/{locale}/home.png + public/og/en/logo.png
```

### Local i18n typecheck (temporary config, not used by CI)
```bash
npx tsc --noEmit -p tsconfig.typecheck.json
```

> The package intentionally has **no** `tsconfig.json` — the repo-wide CI typecheck
> (`scripts/typecheck-frontend.mjs`) only scans packages with `tsconfig.json`, so the
> website is auto-skipped. Run the typecheck above locally and delete
> `tsconfig.typecheck.json` before finishing if in doubt.

---

## 8. Deployment

Served via nginx (`nginx.conf`): static files, immutable caching for hashed assets,
no-cache for HTML, trailing-slash redirects, and a 404 fallback to `/404.html`. No SPA
fallback — every route is a real static file.