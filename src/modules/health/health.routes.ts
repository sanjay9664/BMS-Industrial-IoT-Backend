import { Router } from 'express';
import { getParam } from '../../common/http';
import { prisma } from '../../database/prisma';
import { AppError } from '../../common/errors';
import { requireAuth, requireRole } from '../../middleware/auth.middleware';
import { mqttService } from '../../mqtt/mqttService';

export const clusterHealthRouter = Router({ mergeParams: true });
clusterHealthRouter.use(requireAuth);

clusterHealthRouter.get('/', async (req, res, next) => {
  try {
    const cluster = await prisma.cluster.findFirst({
      where: { gatewayUuid: getParam(req, 'uuid'), tenantId: req.auth!.tenantId },
      include: {
        hardwareModel: true,
        healthLatest: true,
        devices: {
          include: {
            template: {
              include: {
                modules: {
                  include: {
                    fields: { where: { isCommand: true } },
                  },
                },
              },
            },
          },
        },
      },
    });
    if (!cluster) throw new AppError(404, 'CLUSTER_NOT_FOUND', 'Cluster not found');

    const commandControls = cluster.devices.flatMap((d) =>
      d.template.modules.flatMap((m) =>
        m.fields.map((f) => ({
          deviceUuid: d.deviceUuid,
          deviceName: d.name,
          moduleId: m.modNumber,
          fieldId: f.id,
          fieldName: f.fieldName,
          displayName: f.displayName,
          registerOrKey: f.registerOrKey,
          unit: f.unit,
          commandOptions: f.commandOptionsJson,
        }))
      )
    );

    res.json({
      success: true,
      data: {
        health: cluster.healthLatest,
        commandControls,
      },
    });
  } catch (err) {
    next(err);
  }
});

clusterHealthRouter.get('/history', async (req, res, next) => {
  try {
    const uuid = getParam(req, 'uuid');
    const cluster = await prisma.cluster.findFirst({
      where: { gatewayUuid: uuid, tenantId: req.auth!.tenantId },
    });
    if (!cluster) throw new AppError(404, 'CLUSTER_NOT_FOUND', 'Cluster not found');

    const history = await prisma.deviceHealthHistory.findMany({
      where: { clusterUuid: uuid },
      orderBy: { recordedAt: 'desc' },
      take: 100,
    });
    res.json({ success: true, data: history.reverse() });
  } catch (err) {
    next(err);
  }
});

clusterHealthRouter.post(
  '/trigger-bulk-sync',
  requireRole('ADMIN', 'ENGINEER', 'OPERATOR'),
  async (req, res, next) => {
    try {
      const cluster = await prisma.cluster.findFirst({
        where: { gatewayUuid: getParam(req, 'uuid'), tenantId: req.auth!.tenantId },
      });
      if (!cluster) throw new AppError(404, 'CLUSTER_NOT_FOUND', 'Cluster not found');

      const cmd = await prisma.deviceCommand.create({
        data: {
          clusterUuid: cluster.gatewayUuid,
          userId: req.auth!.userId,
          userEmail: req.auth!.email,
          action: 'TRIGGER_SD_BULK_SYNC',
          payloadJson: { cmd: 'TRIGGER_BULK_SYNC' },
          status: mqttService.isConnected() ? 'SENT' : 'QUEUED',
        },
      });

      await mqttService.publish(`${cluster.gatewayUuid}/cloud/command`, {
        msgType: 'command',
        commandId: cmd.id,
        action: 'TRIGGER_SD_BULK_SYNC',
      });

      res.status(202).json({ success: true, data: cmd });
    } catch (err) {
      next(err);
    }
  }
);
