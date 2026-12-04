import { Router } from 'express';
import { getParam } from '../../common/http';
import { requireAuth, requireRole } from '../../middleware/auth.middleware';
import { recordAuditLog } from '../../middleware/audit.middleware';
import { deviceService } from './device.service';

export const clusterDeviceRouter = Router({ mergeParams: true });
clusterDeviceRouter.use(requireAuth);

clusterDeviceRouter.get('/', async (req, res, next) => {
  try {
    const devices = await deviceService.listByCluster(req.auth!.tenantId, getParam(req, 'uuid'));
    res.json({ success: true, data: devices });
  } catch (err) {
    next(err);
  }
});

clusterDeviceRouter.post('/', requireRole('ADMIN', 'ENGINEER'), async (req, res, next) => {
  try {
    const clusterUuid = getParam(req, 'uuid');
    const result = await deviceService.create(req.auth!.tenantId, clusterUuid, req.body);
    await recordAuditLog({
      tenantId: req.auth!.tenantId,
      userId: req.auth!.userId,
      action: 'CREATE_DEVICE',
      entityType: 'Device',
      entityId: result.device.deviceUuid,
      details: { clusterUuid, name: result.device.name },
    });
    res.status(201).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

export const deviceRouter = Router();
deviceRouter.use(requireAuth);

deviceRouter.patch('/:deviceUuid', requireRole('ADMIN', 'ENGINEER'), async (req, res, next) => {
  try {
    const updated = await deviceService.update(
      req.auth!.tenantId,
      getParam(req, 'deviceUuid'),
      req.body
    );
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

deviceRouter.delete('/:deviceUuid', requireRole('ADMIN', 'ENGINEER'), async (req, res, next) => {
  try {
    await deviceService.delete(req.auth!.tenantId, getParam(req, 'deviceUuid'));
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

deviceRouter.post(
  '/:deviceUuid/third-party-creds',
  requireRole('ADMIN', 'ENGINEER'),
  async (req, res, next) => {
    try {
      const deviceUuid = getParam(req, 'deviceUuid');
      const creds = await deviceService.regenerateThirdPartyCreds(
        req.auth!.tenantId,
        deviceUuid,
        req.body
      );
      await recordAuditLog({
        tenantId: req.auth!.tenantId,
        userId: req.auth!.userId,
        action: 'REGENERATE_THIRD_PARTY_CREDS',
        entityType: 'Device',
        entityId: deviceUuid,
      });
      res.json({ success: true, data: creds });
    } catch (err) {
      next(err);
    }
  }
);

deviceRouter.post('/:deviceUuid/test-third-party-payload', async (req, res, next) => {
  try {
    const result = deviceService.testThirdPartyPayload(req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});
