"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.clusterHealthRouter = void 0;
const express_1 = require("express");
const http_1 = require("../../common/http");
const prisma_1 = require("../../database/prisma");
const errors_1 = require("../../common/errors");
const auth_middleware_1 = require("../../middleware/auth.middleware");
const mqttService_1 = require("../../mqtt/mqttService");
exports.clusterHealthRouter = (0, express_1.Router)({ mergeParams: true });
exports.clusterHealthRouter.use(auth_middleware_1.requireAuth);
exports.clusterHealthRouter.get('/', async (req, res, next) => {
    try {
        const cluster = await prisma_1.prisma.cluster.findFirst({
            where: { gatewayUuid: (0, http_1.getParam)(req, 'uuid'), tenantId: req.auth.tenantId },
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
        if (!cluster)
            throw new errors_1.AppError(404, 'CLUSTER_NOT_FOUND', 'Cluster not found');
        const commandControls = cluster.devices.flatMap((d) => d.template.modules.flatMap((m) => m.fields.map((f) => ({
            deviceUuid: d.deviceUuid,
            deviceName: d.name,
            moduleId: m.modNumber,
            fieldId: f.id,
            fieldName: f.fieldName,
            displayName: f.displayName,
            registerOrKey: f.registerOrKey,
            unit: f.unit,
            commandOptions: f.commandOptionsJson,
        }))));
        res.json({
            success: true,
            data: {
                health: cluster.healthLatest,
                commandControls,
            },
        });
    }
    catch (err) {
        next(err);
    }
});
exports.clusterHealthRouter.get('/history', async (req, res, next) => {
    try {
        const uuid = (0, http_1.getParam)(req, 'uuid');
        const cluster = await prisma_1.prisma.cluster.findFirst({
            where: { gatewayUuid: uuid, tenantId: req.auth.tenantId },
        });
        if (!cluster)
            throw new errors_1.AppError(404, 'CLUSTER_NOT_FOUND', 'Cluster not found');
        const history = await prisma_1.prisma.deviceHealthHistory.findMany({
            where: { clusterUuid: uuid },
            orderBy: { recordedAt: 'desc' },
            take: 100,
        });
        res.json({ success: true, data: history.reverse() });
    }
    catch (err) {
        next(err);
    }
});
exports.clusterHealthRouter.post('/trigger-bulk-sync', (0, auth_middleware_1.requireRole)('ADMIN', 'ENGINEER', 'OPERATOR'), async (req, res, next) => {
    try {
        const cluster = await prisma_1.prisma.cluster.findFirst({
            where: { gatewayUuid: (0, http_1.getParam)(req, 'uuid'), tenantId: req.auth.tenantId },
        });
        if (!cluster)
            throw new errors_1.AppError(404, 'CLUSTER_NOT_FOUND', 'Cluster not found');
        const cmd = await prisma_1.prisma.deviceCommand.create({
            data: {
                clusterUuid: cluster.gatewayUuid,
                userId: req.auth.userId,
                userEmail: req.auth.email,
                action: 'TRIGGER_SD_BULK_SYNC',
                payloadJson: { cmd: 'TRIGGER_BULK_SYNC' },
                status: mqttService_1.mqttService.isConnected() ? 'SENT' : 'QUEUED',
            },
        });
        await mqttService_1.mqttService.publish(`${cluster.gatewayUuid}/cloud/command`, {
            msgType: 'command',
            commandId: cmd.id,
            action: 'TRIGGER_SD_BULK_SYNC',
        });
        res.status(202).json({ success: true, data: cmd });
    }
    catch (err) {
        next(err);
    }
});
