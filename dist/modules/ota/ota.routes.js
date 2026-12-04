"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.otaRouter = void 0;
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const express_1 = require("express");
const multer_1 = __importDefault(require("multer"));
const http_1 = require("../../common/http");
const env_1 = require("../../config/env");
const crypto_1 = require("../../common/crypto");
const errors_1 = require("../../common/errors");
const prisma_1 = require("../../database/prisma");
const auth_middleware_1 = require("../../middleware/auth.middleware");
const audit_middleware_1 = require("../../middleware/audit.middleware");
const mqttService_1 = require("../../mqtt/mqttService");
fs_1.default.mkdirSync(env_1.env.OTA_STORAGE_DIR, { recursive: true });
const upload = (0, multer_1.default)({
    storage: multer_1.default.memoryStorage(),
    limits: { fileSize: 16 * 1024 * 1024 }, // 16 MB max firmware binary
    fileFilter: (_req, file, cb) => {
        if (!file.originalname.toLowerCase().endsWith('.bin')) {
            cb(new errors_1.AppError(400, 'INVALID_FIRMWARE_FILE', 'Only .bin firmware binaries are allowed'));
            return;
        }
        cb(null, true);
    },
});
exports.otaRouter = (0, express_1.Router)();
exports.otaRouter.use(auth_middleware_1.requireAuth);
exports.otaRouter.get('/releases', async (req, res, next) => {
    try {
        const releases = await prisma_1.prisma.otaRelease.findMany({
            where: { tenantId: req.auth.tenantId },
            orderBy: { createdAt: 'desc' },
        });
        res.json({ success: true, data: releases });
    }
    catch (err) {
        next(err);
    }
});
exports.otaRouter.post('/releases', (0, auth_middleware_1.requireRole)('ADMIN', 'ENGINEER'), upload.single('firmware'), async (req, res, next) => {
    try {
        if (!req.file) {
            throw new errors_1.AppError(400, 'FIRMWARE_FILE_REQUIRED', 'Please attach a .bin firmware file');
        }
        const version = String(req.body.version || '').trim();
        const mcuArch = String(req.body.mcuArch || 'ESP32-D0WD').trim();
        if (!version)
            throw new errors_1.AppError(400, 'VERSION_REQUIRED', 'Firmware version is required');
        const compatibleModelCodes = Array.isArray(req.body.compatibleModelCodes)
            ? req.body.compatibleModelCodes
            : typeof req.body.compatibleModelCodes === 'string'
                ? JSON.parse(req.body.compatibleModelCodes)
                : [];
        const sha256Checksum = (0, crypto_1.computeSha256)(req.file.buffer);
        const safeFileName = `sochiot-${mcuArch}-${version}-${sha256Checksum.slice(0, 8)}.bin`;
        const destPath = path_1.default.join(env_1.env.OTA_STORAGE_DIR, safeFileName);
        fs_1.default.writeFileSync(destPath, req.file.buffer);
        const release = await prisma_1.prisma.otaRelease.create({
            data: {
                tenantId: req.auth.tenantId,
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
        await (0, audit_middleware_1.recordAuditLog)({
            tenantId: req.auth.tenantId,
            userId: req.auth.userId,
            action: 'UPLOAD_OTA_RELEASE',
            entityType: 'OtaRelease',
            entityId: release.id,
            details: { version, sha256Checksum, fileSizeBytes: req.file.size },
        });
        res.status(201).json({ success: true, data: release });
    }
    catch (err) {
        next(err);
    }
});
exports.otaRouter.get('/deployments', async (req, res, next) => {
    try {
        const deployments = await prisma_1.prisma.otaDeployment.findMany({
            where: { release: { tenantId: req.auth.tenantId } },
            include: {
                release: true,
                targets: {
                    include: { cluster: { select: { name: true, hwId: true, status: true } } },
                },
            },
            orderBy: { createdAt: 'desc' },
        });
        res.json({ success: true, data: deployments });
    }
    catch (err) {
        next(err);
    }
});
exports.otaRouter.post('/deployments', (0, auth_middleware_1.requireRole)('ADMIN', 'ENGINEER'), async (req, res, next) => {
    try {
        const release = await prisma_1.prisma.otaRelease.findFirst({
            where: { id: req.body.releaseId, tenantId: req.auth.tenantId },
        });
        if (!release)
            throw new errors_1.AppError(404, 'RELEASE_NOT_FOUND', 'Firmware release not found');
        const clusterUuids = Array.isArray(req.body.clusterUuids)
            ? req.body.clusterUuids
            : [];
        if (clusterUuids.length === 0) {
            throw new errors_1.AppError(400, 'NO_TARGET_CLUSTERS', 'Select at least one target cluster');
        }
        const clusters = await prisma_1.prisma.cluster.findMany({
            where: { gatewayUuid: { in: clusterUuids }, tenantId: req.auth.tenantId },
            include: { hardwareModel: true, healthLatest: true },
        });
        // Validate compatible hardware models
        if (release.compatibleModelCodes.length > 0) {
            const incompatible = clusters.filter((c) => !release.compatibleModelCodes.includes(c.hardwareModel.modelCode));
            if (incompatible.length > 0) {
                throw new errors_1.AppError(400, 'INCOMPATIBLE_HARDWARE_MODEL', `Cluster(s) ${incompatible.map((c) => c.name).join(', ')} are incompatible with this firmware release`);
            }
        }
        const batchSize = Math.max(1, Number(req.body.batchSize || 10));
        const deployment = await prisma_1.prisma.otaDeployment.create({
            data: {
                releaseId: release.id,
                batchSize,
                status: 'IN_PROGRESS',
                createdByUserId: req.auth.userId,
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
            await mqttService_1.mqttService.publish(`${t.clusterUuid}/cloud/ota`, {
                msgType: 'ota',
                deploymentId: deployment.id,
                version: release.version,
                url: `${env_1.env.OTA_PUBLIC_BASE_URL}/${release.fileName}`,
                sha256: release.sha256Checksum,
                size: release.fileSizeBytes,
            });
        }
        res.status(201).json({ success: true, data: deployment });
    }
    catch (err) {
        next(err);
    }
});
exports.otaRouter.get('/deployments/:id', async (req, res, next) => {
    try {
        const dep = await prisma_1.prisma.otaDeployment.findFirst({
            where: { id: (0, http_1.getParam)(req, 'id'), release: { tenantId: req.auth.tenantId } },
            include: {
                release: true,
                targets: {
                    include: { cluster: { select: { name: true, hwId: true, status: true } } },
                },
            },
        });
        if (!dep)
            throw new errors_1.AppError(404, 'DEPLOYMENT_NOT_FOUND', 'OTA deployment not found');
        res.json({ success: true, data: dep });
    }
    catch (err) {
        next(err);
    }
});
exports.otaRouter.post('/deployments/:id/retry', (0, auth_middleware_1.requireRole)('ADMIN', 'ENGINEER'), async (req, res, next) => {
    try {
        const dep = await prisma_1.prisma.otaDeployment.findFirst({
            where: { id: (0, http_1.getParam)(req, 'id'), release: { tenantId: req.auth.tenantId } },
            include: { release: true, targets: true },
        });
        if (!dep)
            throw new errors_1.AppError(404, 'DEPLOYMENT_NOT_FOUND', 'OTA deployment not found');
        const clusterUuid = req.body.clusterUuid;
        const targetsToRetry = dep.targets.filter((t) => (clusterUuid ? t.clusterUuid === clusterUuid : true) &&
            (t.status === 'FAILED' || t.status === 'ROLLED_BACK' || t.status === 'PENDING'));
        for (const t of targetsToRetry) {
            await prisma_1.prisma.otaDeploymentTarget.update({
                where: { id: t.id },
                data: { status: 'PENDING', progressPct: 0, errorMessage: null },
            });
            await mqttService_1.mqttService.publish(`${t.clusterUuid}/cloud/ota`, {
                msgType: 'ota',
                deploymentId: dep.id,
                version: dep.release.version,
                url: `${env_1.env.OTA_PUBLIC_BASE_URL}/${dep.release.fileName}`,
                sha256: dep.release.sha256Checksum,
                size: dep.release.fileSizeBytes,
            });
        }
        res.json({ success: true, data: { retriedCount: targetsToRetry.length } });
    }
    catch (err) {
        next(err);
    }
});
