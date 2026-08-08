import type { Locale } from "./locales";

export type { Locale };

// ── Shared building blocks ───────────────────────────────────────────────────
export interface CTA {
  label: string;
  href: string;
  variant?: "primary" | "ghost" | "gold";
}

export interface LinkItem {
  label: string;
  href: string;
}

export interface StatItem {
  value: string;
  unit?: string;
  label: string;
}

export interface ModuleDef {
  id: string;
  name: string;
  tag: string;
  desc: string;
}

// ── Page sections ────────────────────────────────────────────────────────────
export interface SeoMeta {
  /** <title> — aim ≤ 60 chars */
  title: string;
  /** meta description — aim 140–160 chars */
  description: string;
  ogTitle?: string;
  ogDesc?: string;
}

export interface HomeContent extends SeoMeta {
  hero: {
    kicker: string;
    titleA: string;
    titleEm: string;
    titleB: string;
    sub: string;
    ctas: CTA[];
    note: string;
    trust: string[];
  };
  console: {
    caption: string;
    label: string;
    statusLabel: string;
    statusValue: string;
    healthLabel: string;
    healthValue: string;
    colLead: string;
    colPipeline: string;
    colDelivered: string;
    kpiOrders: string;
    kpiRevenue: string;
    kpiWip: string;
    kpiSlots: string;
    feedTitle: string;
    feed: { time: string; text: string }[];
  };
  ticker: string[];
  problem: {
    label: string;
    titleA: string;
    titleEm: string;
    titleB: string;
    lede: string;
    items: { title: string; desc: string }[];
    stats: StatItem[];
  };
  chain: {
    label: string;
    titleA: string;
    titleEm: string;
    titleB: string;
    lede: string;
    steps: { title: string; desc: string; auto: string }[];
    footer: string;
  };
  modules: {
    label: string;
    titleA: string;
    titleEm: string;
    titleB: string;
    lede: string;
    cta: CTA;
  };
  dark: {
    label: string;
    titleA: string;
    titleEm: string;
    titleB: string;
    lede: string;
    cards: {
      num: string;
      title: string;
      desc: string;
      bullets: string[];
    }[];
  };
  why: {
    label: string;
    titleA: string;
    titleEm: string;
    titleB: string;
    lede: string;
    table: {
      head: string[];
      rows: { name: string; price: string; suite: string; deploy: string; highlight?: boolean }[];
    };
    note: string;
  };
  blog: {
    label: string;
    title: string;
    viewAll: string;
  };
  cta: {
    kicker: string;
    titleA: string;
    titleEm: string;
    titleB: string;
    sub: string;
    primary: CTA;
    secondary: CTA;
  };
}

export interface FeatureGroup {
  id: string;
  num: string;
  title: string;
  desc: string;
  items: string[];
}

export interface PlatformContent extends SeoMeta {
  hero: {
    kicker: string;
    titleA: string;
    titleEm: string;
    titleB: string;
    sub: string;
    ctas: CTA[];
  };
  pillars: {
    label: string;
    title: string;
    lede: string;
    items: { title: string; desc: string }[];
  };
  arch: {
    label: string;
    titleA: string;
    titleEm: string;
    titleB: string;
    lede: string;
    layers: { title: string; desc: string }[];
  };
  realtime: {
    label: string;
    title: string;
    lede: string;
    bullets: string[];
  };
  modules: {
    label: string;
    title: string;
    lede: string;
    cta: CTA;
  };
  global: {
    label: string;
    title: string;
    lede: string;
    items: { title: string; desc: string }[];
  };
  cta: {
    kicker: string;
    titleA: string;
    titleEm: string;
    titleB: string;
    sub: string;
    primary: CTA;
    secondary: CTA;
  };
}

export interface FeaturesContent extends SeoMeta {
  hero: {
    kicker: string;
    titleA: string;
    titleEm: string;
    titleB: string;
    sub: string;
    ctas: CTA[];
  };
  groups: FeatureGroup[];
  cta: {
    kicker: string;
    titleA: string;
    titleEm: string;
    titleB: string;
    sub: string;
    primary: CTA;
    secondary: CTA;
  };
}

export interface Tier {
  name: string;
  price: string;
  unit: string;
  tagline: string;
  features: string[];
  cta: CTA;
  featured?: boolean;
}

export interface PricingContent extends SeoMeta {
  hero: {
    kicker: string;
    titleA: string;
    titleEm: string;
    titleB: string;
    sub: string;
    ctas: CTA[];
    note: string;
  };
  tiers: Tier[];
  compare: {
    label: string;
    title: string;
    lede: string;
    head: string[];
    rows: string[][];
  };
  questions: {
    label: string;
    title: string;
    items: { q: string; a: string }[];
  };
  cta: {
    kicker: string;
    titleA: string;
    titleEm: string;
    titleB: string;
    sub: string;
    primary: CTA;
    secondary: CTA;
  };
}

export interface SolutionContent extends SeoMeta {
  hero: {
    kicker: string;
    titleA: string;
    titleEm: string;
    titleB: string;
    sub: string;
    ctas: CTA[];
  };
  challenges: {
    label: string;
    title: string;
    lede: string;
    items: { title: string; desc: string }[];
  };
  how: {
    label: string;
    title: string;
    lede: string;
    items: { module: string; points: string[] }[];
  };
  outcomes: {
    label: string;
    title: string;
    items: string[];
  };
  stats: StatItem[];
  other: {
    label: string;
    title: string;
    items: { title: string; desc: string; cta: CTA }[];
  };
  cta: {
    kicker: string;
    titleA: string;
    titleEm: string;
    titleB: string;
    sub: string;
    primary: CTA;
    secondary: CTA;
  };
}

export interface SecurityContent extends SeoMeta {
  hero: {
    kicker: string;
    titleA: string;
    titleEm: string;
    titleB: string;
    sub: string;
    ctas: CTA[];
  };
  pillars: {
    label: string;
    title: string;
    lede: string;
    items: { title: string; desc: string; bullets: string[] }[];
  };
  ops: {
    label: string;
    title: string;
    lede: string;
    items: { title: string; desc: string }[];
  };
  compliance: {
    label: string;
    title: string;
    lede: string;
    items: { title: string; desc: string }[];
  };
  cta: {
    kicker: string;
    titleA: string;
    titleEm: string;
    titleB: string;
    sub: string;
    primary: CTA;
    secondary: CTA;
  };
}

export interface AboutContent extends SeoMeta {
  hero: {
    kicker: string;
    titleA: string;
    titleEm: string;
    titleB: string;
    sub: string;
  };
  story: {
    label: string;
    title: string;
    paragraphs: string[];
  };
  numbers: StatItem[];
  values: {
    label: string;
    title: string;
    items: { title: string; desc: string }[];
  };
  principles: {
    label: string;
    title: string;
    items: string[];
  };
  cta: {
    kicker: string;
    titleA: string;
    titleEm: string;
    titleB: string;
    sub: string;
    primary: CTA;
    secondary: CTA;
  };
}

export interface ContactContent extends SeoMeta {
  hero: {
    kicker: string;
    titleA: string;
    titleEm: string;
    titleB: string;
    sub: string;
  };
  form: {
    name: string;
    email: string;
    company: string;
    size: string;
    sizes: string[];
    country: string;
    message: string;
    messagePlaceholder: string;
    submit: string;
    submitMailto: string;
    error: string;
    success: string;
    required: string;
  };
  info: {
    label: string;
    title: string;
    lede: string;
    items: { title: string; desc: string; href?: string }[];
  };
  response: {
    label: string;
    title: string;
    items: { title: string; desc: string }[];
  };
}

export interface BlogIndexContent extends SeoMeta {
  hero: {
    kicker: string;
    titleA: string;
    titleEm: string;
    titleB: string;
    sub: string;
  };
  readTime: string;
  noPosts: string;
  backToBlog: string;
  categories: string[];
}

export interface NotFoundContent {
  kicker: string;
  titleA: string;
  titleEm: string;
  titleB: string;
  sub: string;
  home: CTA;
  explore: CTA;
}

export interface LegalSection {
  heading: string;
  body: string;
  list?: string[];
}

export interface LegalDoc extends SeoMeta {
  /** h1 heading, e.g. "Privacy Policy" */
  heading: string;
  /** e.g. "Last updated: August 4, 2026" */
  updated: string;
  intro: string;
  sections: LegalSection[];
  /** Closing line rendered with a mailto link to SITE.email */
  contact: string;
}

// ── Full site content shape per locale ───────────────────────────────────────
export interface SiteUi {
  nav: {
    platform: string;
    features: string;
    pricing: string;
    solutions: string;
    security: string;
    blog: string;
    contact: string;
    signIn: string;
    demo: string;
  };
  solutionsMenu: LinkItem[];
  footer: {
    tagline: string;
    product: string;
    company: string;
    resources: string;
    legal: string;
    rights: string;
    made: string;
    rss: string;
    privacy: string;
    terms: string;
  };
  common: {
    readMore: string;
    learnMore: string;
    getStarted: string;
    back: string;
    skipToContent: string;
    openMenu: string;
    closeMenu: string;
    chooseLanguage: string;
    home: string;
  };
  modules: ModuleDef[];
}

export interface SiteContent {
  ui: SiteUi;
  home: HomeContent;
  platform: PlatformContent;
  features: FeaturesContent;
  pricing: PricingContent;
  solutions: {
    manufacturing: SolutionContent;
    distribution: SolutionContent;
    services: SolutionContent;
    retail: SolutionContent;
  };
  security: SecurityContent;
  about: AboutContent;
  contact: ContactContent;
  blogIndex: BlogIndexContent;
  notFound: NotFoundContent;
  legal: {
    privacy: LegalDoc;
    terms: LegalDoc;
  };
  locale: Locale;
}

/** Page content of one locale — the part content files export (ui resolved separately). */
export type PageContent = Omit<SiteContent, "ui" | "locale">;
