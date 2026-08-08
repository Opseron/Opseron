import { Router } from 'express';
import { z } from 'zod';
import { tenantProvisioner } from '../../services/tenant-provisioner.js';

export const tenantRouter = Router();

const createTenantSchema = z.object({
  name: z.string().min(1).max(255),
  slug: z.string().min(1).max(100).regex(/^[a-z0-9-]+$/),
  tier: z.enum(['free', 'starter', 'business', 'enterprise']),
  region: z.string().optional(),
  adminEmail: z.string().email().optional(),
  metadata: z.record(z.unknown()).optional(),
});

tenantRouter.post('/', async (req, res) => {
  try {
    const params = createTenantSchema.parse(req.body);

    const tenant = await tenantProvisioner.createTenant(params);

    if (params.tier !== 'free') {
      setImmediate(async () => {
        try {
          await tenantProvisioner.provisionTenant(tenant.id);
        } catch (err) {
          console.error('Auto-provisioning failed:', err);
        }
      });
    }

    res.status(201).json(tenant);
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Validation error', details: error.errors });
      return;
    }
    if (error instanceof Error) {
      res.status(400).json({ error: error.message });
      return;
    }
    res.status(500).json({ error: 'Internal server error' });
  }
});

tenantRouter.get('/:id', async (req, res) => {
  try {
    const tenant = await tenantProvisioner.getTenant(req.params.id);
    if (!tenant) {
      res.status(404).json({ error: 'Tenant not found' });
      return;
    }
    res.json(tenant);
  } catch (error) {
    console.error("[tenants] GET /:id failed", error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

tenantRouter.get('/slug/:slug', async (req, res) => {
  try {
    const tenant = await tenantProvisioner.getTenantBySlug(req.params.slug);
    if (!tenant) {
      res.status(404).json({ error: 'Tenant not found' });
      return;
    }
    res.json(tenant);
  } catch (_error) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

tenantRouter.post('/:id/provision', async (req, res) => {
  try {
    const tenant = await tenantProvisioner.provisionTenant(req.params.id);
    res.json(tenant);
  } catch (error) {
    if (error instanceof Error) {
      res.status(400).json({ error: error.message });
      return;
    }
    res.status(500).json({ error: 'Internal server error' });
  }
});

tenantRouter.get('/:id/connection', async (req, res) => {
  try {
    const tenant = await tenantProvisioner.getTenant(req.params.id);
    if (!tenant) {
      res.status(404).json({ error: 'Tenant not found' });
      return;
    }

    const connection = await tenantProvisioner.getTenantConnection(tenant);
    res.json(connection);
  } catch (_error) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

tenantRouter.post('/:id/suspend', async (req, res) => {
  try {
    await tenantProvisioner.suspendTenant(req.params.id);
    res.json({ success: true });
  } catch (_error) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

tenantRouter.post('/:id/activate', async (req, res) => {
  try {
    await tenantProvisioner.activateTenant(req.params.id);
    res.json({ success: true });
  } catch (_error) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

tenantRouter.delete('/:id', async (req, res) => {
  try {
    await tenantProvisioner.terminateTenant(req.params.id);
    res.json({ success: true });
  } catch (error) {
    if (error instanceof Error) {
      res.status(400).json({ error: error.message });
      return;
    }
    res.status(500).json({ error: 'Internal server error' });
  }
});