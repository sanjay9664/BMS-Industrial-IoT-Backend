import fs from 'fs';
import path from 'path';
import { Router } from 'express';
import multer from 'multer';
import { getParam } from '../../common/http';
import { env } from '../../config/env';
import { computeSha256 } from '../../common/crypto';
import { AppError } from '../../common/errors';
import { prisma } from '../../database/prisma';
import { requireAuth, requireRole } from '../../middleware/auth.middleware';
import { recordAuditLog } from '../../middleware/audit.middleware';
import { mqttService } from '../../mqtt/mqttService';

fs.mkdirSync(env.OTA_STORAGE_DIR, { recursive: true });

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 16 * 1024 * 1024 }, // 16 MB max firmware binary
  fileFilter: (_req, file, cb) => {
    if (!file.originalname.toLowerCase().endsWith('.bin')) {
      cb(new AppError(400, 'INVALID_FIRMWARE_FILE', 'Only .bin firmware binaries are allowed'));
      return;
    }
    cb(null, true);
  },
});

export const otaRouter = Router();
otaRouter.use(requireAuth);

otaRouter.get('/releases', async (req, res, next) => {
  try {
    const releases = await prisma.otaRelease.findMany({
      where: { tenantId: req.auth!.tenantId },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ success: true, data: releases });
  } catch (err) {
    next(err);
  }
});

otaRouter.post(
  '/releases',
  requireRole('ADMIN', 'ENGINEER'),
  upload.single('firmware'),
  async (req, res, next) => {
    try {
      if (!req.file) {
        throw new AppError(400, 'FIRMWARE_FILE_REQUIRED', 'Please attach a .bin firmware file');
      }

      const version = String(req.body.version || '').trim();
      const mcuArch = String(req.body.mcuArch || 'ESP32-D0WD').trim();
      if (!version) throw new AppError(400, 'VERSION_REQUIRED', 'Firmware version is required');

      const compatibleModelCodes: string[] = Array.isArray(req.body.compatibleModelCodes)
        ? req.body.compatibleModelCodes
        : typeof req.body.compatibleModelCodes === 'string'
          ? JSON.parse(req.body.compatibleModelCodes)
          : [];

      const sha256Checksum = computeSha256(req.file.buffer);
      const safeFileName = `sochiot-${mcuArch}-${version}-${sha256Checksum.slice(0, 8)}.bin`;
      const destPath = path.join(env.OTA_STORAGE_DIR, safeFileName);
      fs.writeFileSync(destPath, req.file.buffer);

      const release = await prisma.otaRelease.create({
        data: {
          tenantId: req.auth!.tenantId,
          version,
          mcuArch,
          fileName: safeFileName,
          filePath: destPath,
          fileSizeBytes: req.file.size,
          sha256Checksum,
          compatibleModelCodes,
          releaseNotes: req.body.releaseNotes || null,
        },
      });

      await recordAuditLog({
        tenantId: req.auth!.tenantId,
        userId: req.auth!.userId,
        action: 'UPLOAD_OTA_RELEASE',
        entityType: 'OtaRelease',
        entityId: release.id,
        details: { version, sha256Checksum, fileSizeBytes: req.file.size },
      });

      res.status(201).json({ success: true, data: release });
    } catch (err) {
      next(err);
    }
  }
);

otaRouter.get('/deployments', async (req, res, next) => {
  try {
    const deployments = await prisma.otaDeployment.findMany({
      where: { release: { tenantId: req.auth!.tenantId } },
      include: {
        release: true,
        targets: {
          include: { cluster: { select: { name: true, hwId: true, status: true } } },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ success: true, data: deployments });
  } catch (err) {
    next(err);
  }
});

otaRouter.post('/deployments', requireRole('ADMIN', 'ENGINEER'), async (req, res, next) => {
  try {
    const release = await prisma.otaRelease.findFirst({
      where: { id: req.body.releaseId, tenantId: req.auth!.tenantId },
    });
    if (!release) throw new AppError(404, 'RELEASE_NOT_FOUND', 'Firmware release not found');

    const clusterUuids: string[] = Array.isArray(req.body.clusterUuids)
      ? req.body.clusterUuids
      : [];
    if (clusterUuids.length === 0) {
      throw new AppError(400, 'NO_TARGET_CLUSTERS', 'Select at least one target cluster');
    }

    const clusters = await prisma.cluster.findMany({
      where: { gatewayUuid: { in: clusterUuids }, tenantId: req.auth!.tenantId },
      include: { hardwareModel: true, healthLatest: true },
    });

    // Validate compatible hardware models
    if (release.compatibleModelCodes.length > 0) {
      const incompatible = clusters.filter(
        (c) => !release.compatibleModelCodes.includes(c.hardwareModel.modelCode)
      );
      if (incompatible.length > 0) {
        throw new AppError(
          400,
          'INCOMPATIBLE_HARDWARE_MODEL',
          `Cluster(s) ${incompatible.map((c) => c.name).join(', ')} are incompatible with this firmware release`
        );
      }
    }

    const batchSize = Math.max(1, Number(req.body.batchSize || 10));

    const deployment = await prisma.otaDeployment.create({
      data: {
        releaseId: release.id,
        batchSize,
        status: 'IN_PROGRESS',
        createdByUserId: req.auth!.userId,
        targets: {
          create: clusters.map((c) => ({
            clusterUuid: c.gatewayUuid,
            currentVersion: c.healthLatest?.firmwareVersion || 'unknown',
            targetVersion: release.version,
            status: 'PENDING',
            progressPct: 0,
          })),
        },
      },
      include: { release: true, targets: { include: { cluster: true } } },
    });

    // Dispatch first canary batch over MQTT
    const firstBatch = deployment.targets.slice(0, batchSize);
    for (const t of firstBatch) {
      await mqttService.publish(`${t.clusterUuid}/cloud/ota`, {
        msgType: 'ota',
        deploymentId: deployment.id,
        version: release.version,
        url: `${env.OTA_PUBLIC_BASE_URL}/${release.fileName}`,
        sha256: release.sha256Checksum,
        size: release.fileSizeBytes,
      });
    }

    res.status(201).json({ success: true, data: deployment });
  } catch (err) {
    next(err);
  }
});

otaRouter.get('/deployments/:id', async (req, res, next) => {
  try {
    const dep = await prisma.otaDeployment.findFirst({
      where: { id: getParam(req, 'id'), release: { tenantId: req.auth!.tenantId } },
      include: {
        release: true,
        targets: {
          include: { cluster: { select: { name: true, hwId: true, status: true } } },
        },
      },
    });
    if (!dep) throw new AppError(404, 'DEPLOYMENT_NOT_FOUND', 'OTA deployment not found');
    res.json({ success: true, data: dep });
  } catch (err) {
    next(err);
  }
});

otaRouter.post('/deployments/:id/retry', requireRole('ADMIN', 'ENGINEER'), async (req, res, next) => {
  try {
    const dep = await prisma.otaDeployment.findFirst({
      where: { id: getParam(req, 'id'), release: { tenantId: req.auth!.tenantId } },
      include: { release: true, targets: true },
    });
    if (!dep) throw new AppError(404, 'DEPLOYMENT_NOT_FOUND', 'OTA deployment not found');

    const clusterUuid = req.body.clusterUuid as string | undefined;
    const targetsToRetry = dep.targets.filter(
      (t) =>
        (clusterUuid ? t.clusterUuid === clusterUuid : true) &&
        (t.status === 'FAILED' || t.status === 'ROLLED_BACK' || t.status === 'PENDING')
    );

    for (const t of targetsToRetry) {
      await prisma.otaDeploymentTarget.update({
        where: { id: t.id },
        data: { status: 'PENDING', progressPct: 0, errorMessage: null },
      });
      await mqttService.publish(`${t.clusterUuid}/cloud/ota`, {
        msgType: 'ota',
        deploymentId: dep.id,
        version: dep.release.version,
        url: `${env.OTA_PUBLIC_BASE_URL}/${dep.release.fileName}`,
        sha256: dep.release.sha256Checksum,
        size: dep.release.fileSizeBytes,
      });
    }

    res.json({ success: true, data: { retriedCount: targetsToRetry.length } });
  } catch (err) {
    next(err);
  }
});
