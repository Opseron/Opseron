import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  isBlockedIp,
  isBlockedTarget,
  assertSafeTarget,
  safeFetch,
} from '../utils/ssrfGuard.js';

vi.mock('node:dns/promises', () => ({
  lookup: vi.fn(),
}));

import { lookup } from 'node:dns/promises';
const mockLookup = lookup as unknown as ReturnType<typeof vi.fn>;

const makeResponse = (status: number, headers: Record<string, string> = {}) =>
  ({ status, headers: { get: (name: string) => headers[name] ?? null } }) as unknown as Response;

describe('isBlockedIp — literal IP matcher (hermetic)', () => {
  it('blocks IPv4 loopback 127.0.0.0/8', () => {
    expect(isBlockedIp('127.0.0.1')).toBe(true);
    expect(isBlockedIp('127.0.0.1', { allowLoopback: true })).toBe(false);
  });

  it('blocks private ranges 10/8, 172.16/12, 192.168/16', () => {
    expect(isBlockedIp('10.0.0.1')).toBe(true);
    expect(isBlockedIp('172.16.0.1')).toBe(true);
    expect(isBlockedIp('172.31.255.255')).toBe(true);
    expect(isBlockedIp('192.168.1.1')).toBe(true);
    expect(isBlockedIp('10.0.0.1', { allowPrivate: true })).toBe(false);
    expect(isBlockedIp('192.168.1.1', { allowPrivate: true })).toBe(false);
  });

  it('does not block addresses outside private ranges', () => {
    expect(isBlockedIp('8.8.8.8')).toBe(false);
    expect(isBlockedIp('172.15.0.1')).toBe(false); // below 172.16/12
    expect(isBlockedIp('172.32.0.1')).toBe(false); // above 172.31
  });

  it('always blocks link-local 169.254.0.0/16 (metadata IP), even with allowPrivate', () => {
    expect(isBlockedIp('169.254.169.254')).toBe(true);
    expect(isBlockedIp('169.254.169.254', { allowPrivate: true, allowLoopback: true })).toBe(true);
    expect(isBlockedIp('169.254.1.2')).toBe(true);
  });

  it('blocks 0.0.0.0', () => {
    expect(isBlockedIp('0.0.0.0')).toBe(true);
  });

  it('blocks IPv6 loopback ::1', () => {
    expect(isBlockedIp('::1')).toBe(true);
    expect(isBlockedIp('::1', { allowLoopback: true })).toBe(false);
  });

  it('blocks IPv4-mapped IPv6', () => {
    expect(isBlockedIp('::ffff:127.0.0.1')).toBe(true);
    expect(isBlockedIp('::ffff:10.0.0.5')).toBe(true);
    expect(isBlockedIp('::ffff:10.0.0.5', { allowPrivate: true })).toBe(false);
    expect(isBlockedIp('0:0:0:0:0:ffff:7f00:1')).toBe(true); // full hex mapped form
  });

  it('blocks ULA fc00::/7 and link-local fe80::/10', () => {
    expect(isBlockedIp('fc00::1')).toBe(true);
    expect(isBlockedIp('fd12:3456::1')).toBe(true);
    expect(isBlockedIp('fe80::1')).toBe(true);
    expect(isBlockedIp('fe80::1', { allowPrivate: true })).toBe(true); // never relaxed
  });

  it('does not block public IPv6', () => {
    expect(isBlockedIp('2001:db8::1')).toBe(false);
    expect(isBlockedIp('2606:4700::1111')).toBe(false);
  });

  it('returns false for non-IP hostnames (needs async DNS path)', () => {
    expect(isBlockedIp('internal.example.com')).toBe(false);
  });
});

describe('isBlockedTarget — URL checks', () => {
  beforeEach(() => {
    mockLookup.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('blocks non-http(s) schemes', async () => {
    expect(await isBlockedTarget('ftp://example.com/file')).toBe(true);
    expect(await isBlockedTarget('file:///etc/passwd')).toBe(true);
    expect(await isBlockedTarget('gopher://127.0.0.1')).toBe(true);
  });

  it('blocks unparseable URLs', async () => {
    expect(await isBlockedTarget('not a url')).toBe(true);
  });

  it('blocks literal private/loopback IPs without DNS', async () => {
    expect(await isBlockedTarget('http://127.0.0.1:8080/admin')).toBe(true);
    expect(await isBlockedTarget('http://10.0.0.5')).toBe(true);
    expect(await isBlockedTarget('http://169.254.169.254/latest/meta-data')).toBe(true);
    expect(await isBlockedTarget('https://[::1]/')).toBe(true);
    expect(await isBlockedTarget('http://[::ffff:192.168.1.1]/')).toBe(true);
  });

  it('allows public IPs without DNS', async () => {
    expect(await isBlockedTarget('http://8.8.8.8/dns')).toBe(false);
  });

  it('resolves DNS and blocks when any address is blocked', async () => {
    mockLookup.mockResolvedValue([
      { address: '93.184.216.34', family: 4 },
      { address: '10.0.0.5', family: 4 },
    ]);
    expect(await isBlockedTarget('http://internal.example.com')).toBe(true);
    expect(mockLookup).toHaveBeenCalledWith('internal.example.com', { all: true });
  });

  it('allows hostnames that resolve to public addresses only', async () => {
    mockLookup.mockResolvedValue([
      { address: '93.184.216.34', family: 4 },
      { address: '2606:2800:220:1::248', family: 6 },
    ]);
    expect(await isBlockedTarget('http://example.com')).toBe(false);
  });

  it('blocks on DNS lookup failure (fail closed)', async () => {
    mockLookup.mockRejectedValue(new Error('ENOTFOUND'));
    expect(await isBlockedTarget('http://no-such-host.invalid')).toBe(true);
  });
});

describe('assertSafeTarget', () => {
  beforeEach(() => {
    mockLookup.mockReset();
  });

  it('throws for blocked targets', async () => {
    await expect(assertSafeTarget('http://127.0.0.1/')).rejects.toThrow('SSRF blocked');
    mockLookup.mockResolvedValue([{ address: '10.0.0.9', family: 4 }]);
    await expect(assertSafeTarget('http://meta.example.com/')).rejects.toThrow('SSRF blocked');
  });

  it('resolves for safe targets', async () => {
    mockLookup.mockResolvedValue([{ address: '93.184.216.34', family: 4 }]);
    await expect(assertSafeTarget('http://example.com/')).resolves.toBeUndefined();
    await expect(assertSafeTarget('http://8.8.8.8/')).resolves.toBeUndefined();
  });
});

describe('safeFetch — redirect re-checking', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockLookup.mockReset();
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('follows safe redirects up to maxRedirects', async () => {
    fetchMock
      .mockResolvedValueOnce(makeResponse(302, { location: 'http://example.com/next' }))
      .mockResolvedValueOnce(makeResponse(302, { location: 'http://example.com/final' }))
      .mockResolvedValueOnce(makeResponse(200, {}));
    mockLookup.mockResolvedValue([{ address: '93.184.216.34', family: 4 }]);

    const res = await safeFetch('http://example.com/start', {}, { maxRedirects: 5 });
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('rejects a redirect to a blocked address (SSRF via redirect)', async () => {
    mockLookup.mockResolvedValue([{ address: '93.184.216.34', family: 4 }]);
    fetchMock.mockResolvedValueOnce(makeResponse(302, { location: 'http://169.254.169.254/latest/meta-data' }));

    await expect(safeFetch('http://example.com/start')).rejects.toThrow('SSRF blocked');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('rejects a redirect to a hostname resolving to a blocked address', async () => {
    fetchMock.mockResolvedValueOnce(makeResponse(302, { location: 'http://evil.example.com/steal' }));
    mockLookup.mockResolvedValueOnce([{ address: '93.184.216.34', family: 4 }]) // initial host
      .mockResolvedValueOnce([{ address: '10.0.0.5', family: 4 }]); // evil host

    await expect(safeFetch('http://example.com/start')).rejects.toThrow('SSRF blocked');
  });

  it('returns the 3xx response when no location header or redirect budget exhausted', async () => {
    mockLookup.mockResolvedValue([{ address: '93.184.216.34', family: 4 }]);
    fetchMock.mockResolvedValueOnce(makeResponse(302, {}));
    const res = await safeFetch('http://example.com/start');
    expect(res.status).toBe(302);
  });

  it('does not follow redirects beyond maxRedirects', async () => {
    mockLookup.mockResolvedValue([{ address: '93.184.216.34', family: 4 }]);
    fetchMock.mockImplementation(() => Promise.resolve(makeResponse(302, { location: 'http://example.com/loop' })));
    const res = await safeFetch('http://example.com/start', {}, { maxRedirects: 3 });
    expect(res.status).toBe(302);
    expect(fetchMock).toHaveBeenCalledTimes(4); // initial + 3 hops
  });
});
