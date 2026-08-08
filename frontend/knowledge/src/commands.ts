/** Knowledge module command palette registrations (R10) */
export interface PlatformCommand {
  id: string;
  label: string;
  href: string;
  icon?: string;
  keywords: string[];
}

export const commands: PlatformCommand[] = [
  { id: "knowledge-dashboard",  label: "Knowledge: Dashboard",         href: "/knowledge",                    icon: "layout", keywords: ["knowledge base", "overview", "home"] },
  { id: "knowledge-articles",   label: "Knowledge: Articles",          href: "/knowledge/articles",          icon: "book",   keywords: ["articles", "knowledge base", "docs"] },
  { id: "knowledge-new",        label: "Knowledge: New Article",       href: "/knowledge/articles/new",      icon: "plus",   keywords: ["new article", "write article", "create doc"] },
  { id: "knowledge-categories", label: "Knowledge: Categories",        href: "/knowledge/categories",       icon: "folder", keywords: ["categories", "organize", "taxonomy"] },
  { id: "knowledge-search",     label: "Knowledge: Search Articles",   href: "/knowledge/articles",       icon: "search", keywords: ["search", "find article", "lookup"] },
  { id: "knowledge-public",     label: "Knowledge: Public Portal",     href: "/knowledge/portal",           icon: "globe",  keywords: ["public portal", "self-service", "customer"] },
  { id: "knowledge-drafts",     label: "Knowledge: Drafts",            href: "/knowledge/articles?status=draft", icon: "edit", keywords: ["drafts", "unpublished"] },
];
