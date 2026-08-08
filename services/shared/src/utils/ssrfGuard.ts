/**
 * SSRF guard — blocks outbound HTTP(S) requests to non-public targets.
 *
 * API:
 *  - `isBlockedIp(address, opts?)`  — hermetic IP-literal matcher.
 *  - `isBlockedTarget(url)`         — async check: scheme + literal IPs without
 *    DNS, then resolves hostnames and blocks when ANY address is non-public.
 *    DNS failures fail closed (blocked).
 *  - `assertSafeTarget(url)`        — throws `SSRF blocked: <url>` when blocked.
 *  - `safeFetch(url, init?, opts?)` — authoritative fetch; re-checks every
 *    redirect target before following it (`maxRedirects`, default 0).
 *
 * The `SSRF_BLOCKLIST` env (comma-separated hostname suffixes, e.g.
 * "169.254.169.254,metadata") is applied to every target.
 *
 * Usage:
 *   import { safeFetch } from "@Opseron/shared/utils/ssrfGuard.js";
 *   const res = await safeFetch(webhook.targetUrl, { method: "POST", body });
 */

import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

export interface IpCheckOptions {
  /** Allow loopback (127/8, ::1, IPv4-mapped). Never relaxes metadata/link-local. */
  allowLoopback?: boolean;
  /** Allow RFC1918 private + ULA + CGNAT ranges. Never relaxes metadata/link-local. */
  allowPrivate?: boolean;
}

export interface SafeFetchOptions {
  /** Redirects to follow (each target is re-checked). Default 0. */
  maxRedirects?: number;
}

const BLOCKED_HOSTS = (process.env["SSRF_BLOCKLIST"] ?? "")
  .split(",")
  .map((s) => s.trim().toLowerCase())
  .filter(Boolean);

function isPrivateIPv4(parts: number[], opts: IpCheckOptions): boolean {
  const [a, b] = parts;
  if (a === 0) return true;                                      // 0.0.0.0/8 reserved
  if (a === 169 && b === 254) return true;                       // 169.254.0.0/16 link-local — never relaxed
  if (a === 127) return !opts.allowLoopback;                     // 127.0.0.0/8 loopback
  if (a === 10) return !opts.allowPrivate;                       // 10.0.0.0/8 private
  if (a === 172 && b >= 16 && b <= 31) return !opts.allowPrivate; // 172.16.0.0/12 private
  if (a === 192 && b === 168) return !opts.allowPrivate;         // 192.168.0.0/16 private
  if (a === 100 && b >= 64 && b <= 127) return !opts.allowPrivate; // 100.64.0.0/10 CGNAT
  return false;
}

/**
 * Hermetic IP-literal check. Returns false for non-IP hostnames (those need
 * the async DNS path — use `isBlockedTarget`/`safeFetch`).
 */
export function isBlockedIp(address: string, opts: IpCheckOptions = {}): boolean {
  if (isIP(address) === 4) {
    const parts = address.split(".").map(Number);
    if (parts.length !== 4 || parts.some((p) => Number.isNaN(p))) return false;
    return isPrivateIPv4(parts, opts);
  }
  if (isIP(address) === 6) {
    const lower = address.toLowerCase();
    if (lower === "::") return true; // unspecified — treat as blocked
    if (lower === "::1") return !opts.allowLoopback;
    if (lower.startsWith("fe8") || lower.startsWith("fe9") || lower.startsWith("fea") || lower.startsWith("feb")) return true; // fe80::/10 link-local — never relaxed
    if (lower.startsWith("fc") || lower.startsWith("fd")) return !opts.allowPrivate; // fc00::/7 ULA
    // IPv4-mapped IPv6 — both `::ffff:x.x.x.x` and `::ffff:XXXX:XXXX` / `0:0:0:0:0:ffff:XXXX:XXXX`
    const mapped4 = lower.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    const mapped6 = lower.match(/^0:0:0:0:0:ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    const mapped = mapped4 ?? mapped6;
    if (mapped) {
      const hi = parseInt(mapped[1]!, 16);
      const lo = parseInt(mapped[2]!, 16);
      return isPrivateIPv4([hi >>> 8, hi & 0xff, lo >>> 8, lo & 0xff], opts);
    }
    if (lower.startsWith("::ffff:") && lower.includes(".")) return isBlockedIp(lower.slice(7), opts);
    return false;
  }
  return false;
}

function isBlocklistedHost(hostname: string): boolean {
  return BLOCKED_HOSTS.some((b) => hostname === b || hostname.endsWith(`.${b}`));
}

function parseUrl(url: string): URL | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Async SSRF check. Blocks non-http(s) schemes, unparseable URLs, literal
 * non-public IPs (no DNS needed), blocklisted hostnames, and hostnames that
 * resolve to ANY non-public address. DNS failures fail closed.
 */
export async function isBlockedTarget(url: string): Promise<boolean> {
  const parsed = parseUrl(url);
  if (!parsed) return true;
  const hostname = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (isBlocklistedHost(hostname)) return true;
  if (isIP(hostname)) return isBlockedIp(hostname);
  try {
    const addresses = (await lookup(hostname, { all: true })) ?? [];
    return addresses.some(({ address }) => isBlockedIp(address));
  } catch {
    return true;
  }
}

/** Throws `SSRF blocked: <url>` when the target is unsafe. */
export async function assertSafeTarget(url: string): Promise<void> {
  if (await isBlockedTarget(url)) throw new Error(`SSRF blocked: ${url}`);
}

/**
 * SSRF-safe fetch. Every hop (including redirect targets) is re-checked
 * before the request is issued. `redirect: "manual"` is forced so Node's
 * fetch never auto-follows a 3xx past the guard. 3xx responses without a
 * `location` header or with the redirect budget exhausted are returned as-is.
 * 301/302/303 downgrade to GET; 307/308 preserve method and body.
 */
export async function safeFetch(
  url: string,
  init?: RequestInit,
  opts: SafeFetchOptions = {},
): Promise<Response> {
  const maxRedirects = opts.maxRedirects ?? 0;
  let currentUrl = url;
  const merged: RequestInit = { ...init, redirect: "manual" };

  for (let hop = 0; ; hop++) {
    await assertSafeTarget(currentUrl);
    const response = await fetch(currentUrl, merged);
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (location) {
        const next = new URL(location, currentUrl).toString();
        await assertSafeTarget(next); // re-check BEFORE following
        if (hop < maxRedirects) {
          const method = (merged.method ?? "GET").toUpperCase();
          if ((response.status === 301 || response.status === 302 || response.status === 303)
              && method !== "GET" && method !== "HEAD") {
            merged.method = "GET";
            merged.body = undefined;
          }
          currentUrl = next;
          continue;
        }
      }
    }
    return response;
  }
}
