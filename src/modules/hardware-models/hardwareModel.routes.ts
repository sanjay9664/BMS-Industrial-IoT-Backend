import { Router } from 'express';
import { z } from 'zod';
import { createHardwareModelSchema } from '@sochiot/shared';
import { getParam } from '../../common/http';
import { requireAuth, requireRole } from '../../middleware/auth.middleware';
import { recordAuditLog } from '../../middleware/audit.middleware';
import { hardwareModelService } from './hardwareModel.service';

export const hardwareModelRouter = Router();
hardwareModelRouter.use(requireAuth);

hardwareModelRouter.get('/', async (_req, res, next) => {
  try {
    const models = await hardwareModelService.list();
    res.json({ success: true, data: models });
  } catch (err) {
    next(err);
  }
});

hardwareModelRouter.post('/', requireRole('ADMIN', 'ENGINEER'), async (req, res, next) => {
  try {
    const base = createHardwareModelSchema.parse(req.body);
    const created = await hardwareModelService.create({
      ...base,
      i2cFreqHz: req.body.i2cFreqHz,
      pins: req.body.pins,
      expanders: req.body.expanders,
      gatewayConfig: req.body.gatewayConfig,
    });
    await recordAuditLog({
      tenantId: req.auth!.tenantId,
      userId: req.auth!.userId,
      action: 'CREATE_HARDWARE_MODEL',
      entityType: 'HardwareModel',
      entityId: created.id,
      details: { modelCode: created.modelCode },
    });
    res.status(201).json({ success: true, data: created });
  } catch (err) {
    next(err);
  }
});

hardwareModelRouter.get('/:id', async (req, res, next) => {
  try {
    const model = await hardwareModelService.getById(getParam(req, 'id'));
    res.json({ success: true, data: model });
  } catch (err) {
    next(err);
  }
});

hardwareModelRouter.patch('/:id', requireRole('ADMIN', 'ENGINEER'), async (req, res, next) => {
  try {
    const id = getParam(req, 'id');
    const result = await hardwareModelService.update(id, req.body);
    await recordAuditLog({
      tenantId: req.auth!.tenantId,
      userId: req.auth!.userId,
      action: 'UPDATE_HARDWARE_MODEL',
      entityType: 'HardwareModel',
      entityId: id,
      details: {
        pinMapVersion: result.model.pinMapVersion,
        markedClusters: result.markedClusters,
      },
    });
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

hardwareModelRouter.delete('/:id', requireRole('ADMIN'), async (req, res, next) => {
  try {
    await hardwareModelService.delete(getParam(req, 'id'));
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

hardwareModelRouter.post('/:id/clone', requireRole('ADMIN', 'ENGINEER'), async (req, res, next) => {
  try {
    const schema = z.object({
      modelCode: z.string().regex(/^[A-Z0-9_]+$/),
      name: z.string().min(2),
    });
    const body = schema.parse(req.body);
    const cloned = await hardwareModelService.clone(getParam(req, 'id'), body.modelCode, body.name);
    res.status(201).json({ success: true, data: cloned });
  } catch (err) {
    next(err);
  }
});

hardwareModelRouter.post('/:id/validate-pins', async (req, res, next) => {
  try {
    const validation = await hardwareModelService.validatePins(getParam(req, 'id'), req.body);
    res.json({ success: true, data: validation });
  } catch (err) {
    next(err);
  }
});

hardwareModelRouter.post('/import-csv', requireRole('ADMIN', 'ENGINEER'), async (req, res, next) => {
  try {
    const schema = z.object({ csvText: z.string().min(10) });
    const { csvText } = schema.parse(req.body);
    const pins = hardwareModelService.parsePinoutCsv(csvText);
    res.json({ success: true, data: { pins } });
  } catch (err) {
    next(err);
  }
});
