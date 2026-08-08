/**
 * Shared types and event bridge for cross-module search integration.
 */
export interface SearchResult {
  id: string;
  type: string;
  title: string;
  subtitle?: string;
  status?: string;
  url: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  role?: string;
  department?: string;
  avatarUrl?: string;
  /** Score 0-1 for relevance sorting */
  score?: number;
}

export interface SearchApiResponse {
  results?: Record<string, SearchResult[]> | SearchResult[];
}

export interface SearchQuery {
  term: string;
  mode: "default" | "people" | "nav" | "help";
  limit?: number;
}

export interface ModuleSearchProvider {
  id: string;
  label: string;
  /** Full-text search — returns results for the given term */
  search: (term: string, limit?: number) => SearchResult[] | Promise<SearchResult[]>;
  /** Optional prefix-based suggestions (for typeahead) */
  suggest?: (prefix: string, limit?: number) => string[] | Promise<string[]>;
  /** Permission key required to access this provider's results */
  requiredPermission?: string;
}

export interface SearchProviderRegistration {
  id: string;
  label: string;
  /** Called with the search term, returns results */
  search: (term: string) => SearchResult[] | Promise<SearchResult[]>;
}

export const SEARCH_PROVIDER_REGISTER = "op:search:provider-register";
export const SEARCH_PROVIDER_UNREGISTER = "op:search:provider-unregister";

export interface SearchProviderBridgePayload {
  id: string;
  label: string;
}

export function emitSearchProviderRegistration(payload: SearchProviderBridgePayload): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(SEARCH_PROVIDER_REGISTER, { detail: payload }));
}
