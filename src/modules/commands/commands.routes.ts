import { Router } from 'express';
import { getParam } from '../../common/http';
import { prisma } from '../../database/prisma';
import { AppError } from '../../common/errors';
import { requireAuth, requireRole } from '../../middleware/auth.middleware';
import { recordAuditLog } from '../../middleware/audit.middleware';
import { mqttService } from '../../mqtt/mqttService';

export const commandRouter = Router();
commandRouter.use(requireAuth);

commandRouter.get('/commands', async (req, res, next) => {
  try {
    const clusterUuid = req.query.clusterUuid as string | undefined;
    const deviceUuid = req.query.deviceUuid as string | undefined;

    const commands = await prisma.deviceCommand.findMany({
      where: {
        cluster: { tenantId: req.auth!.tenantId },
        ...(clusterUuid ? { clusterUuid } : {}),
        ...(deviceUuid ? { deviceUuid } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    res.json({ success: true, data: commands });
  } catch (err) {
    next(err);
  }
});

commandRouter.post(
  '/devices/:deviceUuid/commands',
  requireRole('ADMIN', 'ENGINEER', 'OPERATOR'),
  async (req, res, next) => {
    try {
      const device = await prisma.device.findFirst({
        where: { deviceUuid: getParam(req, 'deviceUuid'), cluster: { tenantId: req.auth!.tenantId } },
        include: { cluster: true },
      });
      if (!device) throw new AppError(404, 'DEVICE_NOT_FOUND', 'Device not found');

      const cmd = await prisma.deviceCommand.create({
        data: {
          clusterUuid: device.clusterUuid,
          deviceUuid: device.deviceUuid,
          userId: req.auth!.userId,
          userEmail: req.auth!.email,
          action: req.body.action || 'WRITE_FIELD',
          payloadJson: {
            fieldName: req.body.fieldName,
            registerOrKey: req.body.registerOrKey,
            value: req.body.value,
            commandMode: req.body.commandMode,
            commandAction: req.body.commandAction,
            commandText: req.body.commandText,
            bacnetPriority: req.body.bacnetPriority,
            relinquish: req.body.relinquish,
          },
          status: mqttService.isConnected() ? 'SENT' : 'QUEUED',
        },
      });

      await mqttService.publish(`${device.clusterUuid}/cloud/command`, {
        msgType: 'command',
        commandId: cmd.id,
        deviceUuid: device.deviceUuid,
        hwId: device.hwId,
        action: cmd.action,
        payload: cmd.payloadJson,
      });

      await recordAuditLog({
        tenantId: req.auth!.tenantId,
        userId: req.auth!.userId,
        action: 'DISPATCH_DEVICE_COMMAND',
        entityType: 'DeviceCommand',
        entityId: cmd.id,
        details: { deviceUuid: device.deviceUuid, action: cmd.action },
      });

      // Strict Rule: Return QUEUED/SENT status — never pretend ACKED before device/ack!
      res.status(202).json({ success: true, data: cmd });
    } catch (err) {
      next(err);
    }
  }
);
