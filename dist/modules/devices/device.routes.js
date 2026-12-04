"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.deviceRouter = exports.clusterDeviceRouter = void 0;
const express_1 = require("express");
const http_1 = require("../../common/http");
const auth_middleware_1 = require("../../middleware/auth.middleware");
const audit_middleware_1 = require("../../middleware/audit.middleware");
const device_service_1 = require("./device.service");
exports.clusterDeviceRouter = (0, express_1.Router)({ mergeParams: true });
exports.clusterDeviceRouter.use(auth_middleware_1.requireAuth);
exports.clusterDeviceRouter.get('/', async (req, res, next) => {
    try {
        const devices = await device_service_1.deviceService.listByCluster(req.auth.tenantId, (0, http_1.getParam)(req, 'uuid'));
        res.json({ success: true, data: devices });
    }
    catch (err) {
        next(err);
    }
});
exports.clusterDeviceRouter.post('/', (0, auth_middleware_1.requireRole)('ADMIN', 'ENGINEER'), async (req, res, next) => {
    try {
        const clusterUuid = (0, http_1.getParam)(req, 'uuid');
        const result = await device_service_1.deviceService.create(req.auth.tenantId, clusterUuid, req.body);
        await (0, audit_middleware_1.recordAuditLog)({
            tenantId: req.auth.tenantId,
            userId: req.auth.userId,
            action: 'CREATE_DEVICE',
            entityType: 'Device',
            entityId: result.device.deviceUuid,
            details: { clusterUuid, name: result.device.name },
        });
        res.status(201).json({ success: true, data: result });
    }
    catch (err) {
        next(err);
    }
});
exports.deviceRouter = (0, express_1.Router)();
exports.deviceRouter.use(auth_middleware_1.requireAuth);
exports.deviceRouter.patch('/:deviceUuid', (0, auth_middleware_1.requireRole)('ADMIN', 'ENGINEER'), async (req, res, next) => {
    try {
        const updated = await device_service_1.deviceService.update(req.auth.tenantId, (0, http_1.getParam)(req, 'deviceUuid'), req.body);
        res.json({ success: true, data: updated });
    }
    catch (err) {
        next(err);
    }
});
exports.deviceRouter.delete('/:deviceUuid', (0, auth_middleware_1.requireRole)('ADMIN', 'ENGINEER'), async (req, res, next) => {
    try {
        await device_service_1.deviceService.delete(req.auth.tenantId, (0, http_1.getParam)(req, 'deviceUuid'));
        res.json({ success: true });
    }
    catch (err) {
        next(err);
    }
});
exports.deviceRouter.post('/:deviceUuid/third-party-creds', (0, auth_middleware_1.requireRole)('ADMIN', 'ENGINEER'), async (req, res, next) => {
    try {
        const deviceUuid = (0, http_1.getParam)(req, 'deviceUuid');
        const creds = await device_service_1.deviceService.regenerateThirdPartyCreds(req.auth.tenantId, deviceUuid, req.body);
        await (0, audit_middleware_1.recordAuditLog)({
            tenantId: req.auth.tenantId,
            userId: req.auth.userId,
            action: 'REGENERATE_THIRD_PARTY_CREDS',
            entityType: 'Device',
            entityId: deviceUuid,
        });
        res.json({ success: true, data: creds });
    }
    catch (err) {
        next(err);
    }
});
exports.deviceRouter.post('/:deviceUuid/test-third-party-payload', async (req, res, next) => {
    try {
        const result = device_service_1.deviceService.testThirdPartyPayload(req.body);
        res.json({ success: true, data: result });
    }
    catch (err) {
        next(err);
    }
});
