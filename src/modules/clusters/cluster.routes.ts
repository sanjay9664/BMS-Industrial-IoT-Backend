import { Router } from 'express';
import { getParam } from '../../common/http';
import { requireAuth, requireRole } from '../../middleware/auth.middleware';
import { recordAuditLog } from '../../middleware/audit.middleware';
import { clusterService } from './cluster.service';
import { hardwareModelService } from '../hardware-models/hardwareModel.service';

export const clusterRouter = Router();
clusterRouter.use(requireAuth);

clusterRouter.get('/', async (req, res, next) => {
  try {
    const result = await clusterService.list(
      req.auth!.tenantId,
      {
        search: req.query.search as string | undefined,
        status: req.query.status as string | undefined,
        locationId: req.query.locationId as string | undefined,
        hardwareModelId: req.query.hardwareModelId as string | undefined,
        protocol: req.query.protocol as string | undefined,
        syncState: req.query.syncState as string | undefined,
        page: req.query.page ? Number(req.query.page) : 1,
        pageSize: req.query.pageSize ? Number(req.query.pageSize) : 20,
      },
      req.auth!.role
    );
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

clusterRouter.post('/', requireRole('ADMIN', 'ENGINEER'), async (req, res, next) => {
  try {
    const created = await clusterService.create(req.auth!.tenantId, req.body);
    await recordAuditLog({
      tenantId: req.auth!.tenantId,
      userId: req.auth!.userId,
      action: 'CREATE_CLUSTER',
      entityType: 'Cluster',
      entityId: created.gatewayUuid,
      details: { hwId: created.hwId, name: created.name },
    });
    res.status(201).json({ success: true, data: created });
  } catch (err) {
    next(err);
  }
});

clusterRouter.get('/:uuid', async (req, res, next) => {
  try {
    const uuid = getParam(req, 'uuid');
    const cluster = await clusterService.getByUuid(req.auth!.tenantId, uuid, req.auth!.role);
    res.json({ success: true, data: cluster });
  } catch (err) {
    next(err);
  }
});

clusterRouter.patch('/:uuid', requireRole('ADMIN', 'ENGINEER'), async (req, res, next) => {
  try {
    const uuid = getParam(req, 'uuid');
    const updated = await clusterService.update(req.auth!.tenantId, uuid, req.body);
    await recordAuditLog({
      tenantId: req.auth!.tenantId,
      userId: req.auth!.userId,
      action: 'UPDATE_CLUSTER',
      entityType: 'Cluster',
      entityId: uuid,
    });
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

clusterRouter.delete('/:uuid', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const uuid = getParam(req, 'uuid');
    await clusterService.delete(req.auth!.tenantId, uuid);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

clusterRouter.post('/:uuid/resync', requireRole('ADMIN', 'ENGINEER', 'OPERATOR'), async (req, res, next) => {
  try {
    const uuid = getParam(req, 'uuid');
    const result = await clusterService.resync(req.auth!.tenantId, uuid, {
      pushNow: req.body?.pushNow !== false,
      markOnly: req.body?.markOnly === true,
    });
    await recordAuditLog({
      tenantId: req.auth!.tenantId,
      userId: req.auth!.userId,
      action: 'RESYNC_CLUSTER',
      entityType: 'Cluster',
      entityId: uuid,
      details: result,
    });
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

clusterRouter.post('/:uuid/restart', requireRole('ADMIN', 'ENGINEER', 'OPERATOR'), async (req, res, next) => {
  try {
    const uuid = getParam(req, 'uuid');
    const cmd = await clusterService.restart(
      req.auth!.tenantId,
      uuid,
      req.auth!.userId,
      req.auth!.email
    );
    await recordAuditLog({
      tenantId: req.auth!.tenantId,
      userId: req.auth!.userId,
      action: 'RESTART_CLUSTER',
      entityType: 'Cluster',
      entityId: uuid,
      details: { commandId: cmd.id },
    });
    res.json({ success: true, data: cmd });
  } catch (err) {
    next(err);
  }
});

clusterRouter.get('/:uuid/pinmap-payload', async (req, res, next) => {
  try {
    const data = await hardwareModelService.getClusterPinmapPayload(
      getParam(req, 'uuid'),
      req.auth!.tenantId
    );
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});
