import type { Express } from 'express';
export function registerHealthCheck(app: Express): void {
  app.get('/health', (_req, res) => res.json({ status: 'ok' }));
}
