import { Router } from 'express';
import { z } from 'zod';
import { authAdapter } from './auth.adapter';
import { requireAuth } from '../../middleware/auth.middleware';
import { prisma } from '../../database/prisma';

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(4),
});

export const authRouter = Router();

authRouter.post('/login', async (req, res, next) => {
  try {
    const body = loginSchema.parse(req.body);
    const result = await authAdapter.authenticate(body.email, body.password);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/me', requireAuth, async (req, res) => {
  res.json({ success: true, data: req.auth });
});

authRouter.get('/tenants', requireAuth, async (_req, res, next) => {
  try {
    const tenants = await authAdapter.listTenants();
    res.json({ success: true, data: tenants });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/audit-logs', requireAuth, async (req, res, next) => {
  try {
    const logs = await prisma.auditLog.findMany({
      where: { tenantId: req.auth!.tenantId },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    res.json({ success: true, data: logs });
  } catch (err) {
    next(err);
  }
});
