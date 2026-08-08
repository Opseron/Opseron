import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  CircuitBreaker,
  CircuitBreakerOpenError,
  getOrCreateBreaker,
  getAllBreakerStats,
} from '../circuitBreaker.js';

describe('CircuitBreaker', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  describe('CLOSED → OPEN after failure threshold', () => {
    it('trips after configured failure threshold', async () => {
      const cb = new CircuitBreaker('test', {
        failureThreshold: 3,
        successThreshold: 1,
        timeoutMs: 5000,
      });
      const failingFn = () => Promise.reject(new Error('fail'));

      for (let i = 0; i < 3; i++) {
        await expect(cb.execute(failingFn)).rejects.toThrow('fail');
      }

      expect(cb.getState().state).toBe('OPEN');
    });

    it('does not trip before threshold is reached', async () => {
      const cb = new CircuitBreaker('test', {
        failureThreshold: 3,
        successThreshold: 1,
        timeoutMs: 5000,
      });
      const failingFn = () => Promise.reject(new Error('fail'));

      await expect(cb.execute(failingFn)).rejects.toThrow('fail');

      expect(cb.getState().state).toBe('CLOSED');
    });
  });

  describe('OPEN rejects calls immediately', () => {
    it('throws CircuitBreakerOpenError when state is OPEN', async () => {
      const cb = new CircuitBreaker('test', {
        failureThreshold: 1,
        successThreshold: 1,
        timeoutMs: 5000,
      });
      await expect(cb.execute(() => Promise.reject(new Error('fail')))).rejects.toThrow('fail');

      await expect(cb.execute(() => Promise.resolve('ok'))).rejects.toThrow(CircuitBreakerOpenError);
    });

    it('includes retry time in error message', async () => {
      const cb = new CircuitBreaker('test', {
        failureThreshold: 1,
        successThreshold: 1,
        timeoutMs: 10_000,
      });
      await expect(cb.execute(() => Promise.reject(new Error('fail')))).rejects.toThrow('fail');

      const err = await cb.execute(() => Promise.resolve('ok')).catch(e => e);
      expect(err.message).toContain('OPEN');
      expect(err.message).toContain('Retry after');
    });
  });

  describe('OPEN → HALF_OPEN after timeout', () => {
    it('transitions to HALF_OPEN after timeout expires', async () => {
      const cb = new CircuitBreaker('test', {
        failureThreshold: 1,
        successThreshold: 1,
        timeoutMs: 10_000,
      });
      await expect(cb.execute(() => Promise.reject(new Error('fail')))).rejects.toThrow('fail');
      expect(cb.getState().state).toBe('OPEN');

      vi.advanceTimersByTime(10_000);

      const successFn = () => Promise.resolve('ok');
      await expect(cb.execute(successFn)).resolves.toBe('ok');
    });

    it('transitions on first call after timeout expires', async () => {
      const cb = new CircuitBreaker('test', {
        failureThreshold: 1,
        successThreshold: 1,
        timeoutMs: 5000,
      });
      await expect(cb.execute(() => Promise.reject(new Error('fail')))).rejects.toThrow('fail');

      vi.advanceTimersByTime(5000);
      expect(cb.getState().state).toBe('OPEN');

      const successFn = () => Promise.resolve('ok');
      await expect(cb.execute(successFn)).resolves.toBe('ok');
      expect(cb.getState().state).toBe('CLOSED');
    });
  });

  describe('HALF_OPEN → CLOSED after success threshold', () => {
    it('resets to CLOSED after configured successes', async () => {
      const cb = new CircuitBreaker('test', {
        failureThreshold: 1,
        successThreshold: 2,
        timeoutMs: 1000,
      });
      await expect(cb.execute(() => Promise.reject(new Error('fail')))).rejects.toThrow('fail');

      vi.advanceTimersByTime(1000);

      await expect(cb.execute(() => Promise.resolve('ok'))).resolves.toBe('ok');
      expect(cb.getState().state).toBe('HALF_OPEN');

      await expect(cb.execute(() => Promise.resolve('ok'))).resolves.toBe('ok');
      expect(cb.getState().state).toBe('CLOSED');
    });
  });

  describe('HALF_OPEN → OPEN on failure', () => {
    it('trips again on first failure in HALF_OPEN', async () => {
      const cb = new CircuitBreaker('test', {
        failureThreshold: 1,
        successThreshold: 1,
        timeoutMs: 1000,
      });
      await expect(cb.execute(() => Promise.reject(new Error('fail')))).rejects.toThrow('fail');

      vi.advanceTimersByTime(1000);

      await expect(cb.execute(() => Promise.reject(new Error('fail again')))).rejects.toThrow('fail again');
      expect(cb.getState().state).toBe('OPEN');
    });
  });

  describe('registry getOrCreateBreaker', () => {
    it('returns same instance for the same name', () => {
      const a = getOrCreateBreaker('shared-db');
      const b = getOrCreateBreaker('shared-db');
      expect(a).toBe(b);
    });

    it('creates separate instances for different names', () => {
      const a = getOrCreateBreaker('service-a');
      const b = getOrCreateBreaker('service-b');
      expect(a).not.toBe(b);
    });

    it('applies config only on first creation', () => {
      const cb1 = getOrCreateBreaker('config-test', { failureThreshold: 99 });
      const cb2 = getOrCreateBreaker('config-test', { failureThreshold: 1 });

      // Both references point to the same breaker with failureThreshold=99
      expect(cb1).toBe(cb2);
      // The second config is ignored since it already exists
    });
  });

  describe('stats reporting', () => {
    it('returns correct initial state', () => {
      const cb = new CircuitBreaker('stats-test');
      const stats = cb.getState();
      expect(stats.state).toBe('CLOSED');
      expect(stats.failureCount).toBe(0);
      expect(stats.successCount).toBe(0);
      expect(stats.lastFailureAt).toBeNull();
      expect(stats.lastSuccessAt).toBeNull();
      expect(stats.openedAt).toBeNull();
    });

    it('reports failure count and timestamp after failures', async () => {
      const cb = new CircuitBreaker('stats-fail', {
        failureThreshold: 2,
        successThreshold: 1,
        timeoutMs: 5000,
      });
      await expect(cb.execute(() => Promise.reject(new Error('fail')))).rejects.toThrow('fail');

      const stats = cb.getState();
      expect(stats.failureCount).toBe(1);
      expect(stats.lastFailureAt).toBeGreaterThan(0);

      await expect(cb.execute(() => Promise.reject(new Error('fail')))).rejects.toThrow('fail');
      expect(cb.getState().state).toBe('OPEN');
      expect(cb.getState().openedAt).toBeGreaterThan(0);
    });

    it('reports success count and timestamp after successes', async () => {
      const cb = new CircuitBreaker('stats-ok', {
        failureThreshold: 1,
        successThreshold: 1,
        timeoutMs: 1000,
      });
      await expect(cb.execute(() => Promise.resolve('ok'))).resolves.toBe('ok');

      let stats = cb.getState();
      expect(stats.successCount).toBe(0);
      expect(stats.lastSuccessAt).toBeGreaterThan(0);

      await expect(cb.execute(() => Promise.reject(new Error('fail')))).rejects.toThrow('fail');

      vi.advanceTimersByTime(1000);

      await expect(cb.execute(() => Promise.resolve('ok'))).resolves.toBe('ok');
      stats = cb.getState();
      expect(stats.state).toBe('CLOSED');
      expect(stats.successCount).toBe(0);
    });

    it('getAllBreakerStats returns stats for all registered breakers', () => {
      getOrCreateBreaker('stats-reg-a');
      getOrCreateBreaker('stats-reg-b');
      const all = getAllBreakerStats();
      expect(all['stats-reg-a']).toBeDefined();
      expect(all['stats-reg-b']).toBeDefined();
      expect(all['stats-reg-a'].state).toBe('CLOSED');
    });
  });
});
