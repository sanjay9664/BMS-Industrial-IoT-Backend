"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.commandRouter = void 0;
const express_1 = require("express");
const http_1 = require("../../common/http");
const prisma_1 = require("../../database/prisma");
const errors_1 = require("../../common/errors");
const auth_middleware_1 = require("../../middleware/auth.middleware");
const audit_middleware_1 = require("../../middleware/audit.middleware");
const mqttService_1 = require("../../mqtt/mqttService");
exports.commandRouter = (0, express_1.Router)();
exports.commandRouter.use(auth_middleware_1.requireAuth);
exports.commandRouter.get('/commands', async (req, res, next) => {
    try {
        const clusterUuid = req.query.clusterUuid;
        const deviceUuid = req.query.deviceUuid;
        const commands = await prisma_1.prisma.deviceCommand.findMany({
            where: {
                cluster: { tenantId: req.auth.tenantId },
                ...(clusterUuid ? { clusterUuid } : {}),
                ...(deviceUuid ? { deviceUuid } : {}),
            },
            orderBy: { createdAt: 'desc' },
            take: 100,
        });
        res.json({ success: true, data: commands });
    }
    catch (err) {
        next(err);
    }
});
exports.commandRouter.post('/devices/:deviceUuid/commands', (0, auth_middleware_1.requireRole)('ADMIN', 'ENGINEER', 'OPERATOR'), async (req, res, next) => {
    try {
        const device = await prisma_1.prisma.device.findFirst({
            where: { deviceUuid: (0, http_1.getParam)(req, 'deviceUuid'), cluster: { tenantId: req.auth.tenantId } },
            include: { cluster: true },
        });
        if (!device)
            throw new errors_1.AppError(404, 'DEVICE_NOT_FOUND', 'Device not found');
        const cmd = await prisma_1.prisma.deviceCommand.create({
            data: {
                clusterUuid: device.clusterUuid,
                deviceUuid: device.deviceUuid,
                userId: req.auth.userId,
                userEmail: req.auth.email,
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
                status: mqttService_1.mqttService.isConnected() ? 'SENT' : 'QUEUED',
            },
        });
        await mqttService_1.mqttService.publish(`${device.clusterUuid}/cloud/command`, {
            msgType: 'command',
            commandId: cmd.id,
            deviceUuid: device.deviceUuid,
            hwId: device.hwId,
            action: cmd.action,
            payload: cmd.payloadJson,
        });
        await (0, audit_middleware_1.recordAuditLog)({
            tenantId: req.auth.tenantId,
            userId: req.auth.userId,
            action: 'DISPATCH_DEVICE_COMMAND',
            entityType: 'DeviceCommand',
            entityId: cmd.id,
            details: { deviceUuid: device.deviceUuid, action: cmd.action },
        });
        // Strict Rule: Return QUEUED/SENT status — never pretend ACKED before device/ack!
        res.status(202).json({ success: true, data: cmd });
    }
    catch (err) {
        next(err);
    }
});
