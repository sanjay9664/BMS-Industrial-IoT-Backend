import { Router } from 'express';
import { z } from 'zod';
import { locationAdapter } from './location.adapter';
import { requireAuth, requireRole } from '../../middleware/auth.middleware';
import { prisma } from '../../database/prisma';

const createLocationSchema = z.object({
  code: z.string().min(2).max(40),
  name: z.string().min(2).max(120),
  siteType: z.enum(['PLANT', 'BUILDING', 'CAMPUS', 'SUBSTATION']).default('BUILDING'),
  address: z.string().optional().nullable(),
  city: z.string().optional().nullable(),
  latitude: z.number().min(-90).max(90).optional().nullable(),
  longitude: z.number().min(-180).max(180).optional().nullable(),
  timezone: z.string().default('Asia/Kolkata'),
});

export const locationRouter = Router();
locationRouter.use(requireAuth);

locationRouter.get('/', async (req, res, next) => {
  try {
    const locations = await locationAdapter.listLocations(req.auth!.tenantId);
    res.json({ success: true, data: locations });
  } catch (err) {
    next(err);
  }
});

locationRouter.post('/', requireRole('ADMIN', 'ENGINEER'), async (req, res, next) => {
  try {
    const body = createLocationSchema.parse(req.body);
    const created = await prisma.location.create({
      data: {
        ...body,
        tenantId: req.auth!.tenantId,
      },
    });
    res.status(201).json({ success: true, data: created });
  } catch (err) {
    next(err);
  }
});
