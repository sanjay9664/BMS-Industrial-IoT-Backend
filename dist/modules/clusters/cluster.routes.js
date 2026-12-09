"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.clusterRouter = void 0;
const express_1 = require("express");
const http_1 = require("../../common/http");
const auth_middleware_1 = require("../../middleware/auth.middleware");
const audit_middleware_1 = require("../../middleware/audit.middleware");
const cluster_service_1 = require("./cluster.service");
const hardwareModel_service_1 = require("../hardware-models/hardwareModel.service");
exports.clusterRouter = (0, express_1.Router)();
exports.clusterRouter.use(auth_middleware_1.requireAuth);
exports.clusterRouter.get('/', async (req, res, next) => {
    try {
        const result = await cluster_service_1.clusterService.list(req.auth.tenantId, {
            search: req.query.search,
            status: req.query.status,
            locationId: req.query.locationId,
            hardwareModelId: req.query.hardwareModelId,
            protocol: req.query.protocol,
            syncState: req.query.syncState,
            page: req.query.page ? Number(req.query.page) : 1,
            pageSize: req.query.pageSize ? Number(req.query.pageSize) : 20,
        }, req.auth.role);
        res.json({ success: true, data: result });
    }
    catch (err) {
        next(err);
    }
});
exports.clusterRouter.post('/', (0, auth_middleware_1.requireRole)('ADMIN', 'ENGINEER'), async (req, res, next) => {
    try {
        const created = await cluster_service_1.clusterService.create(req.auth.tenantId, req.body);
        await (0, audit_middleware_1.recordAuditLog)({
            tenantId: req.auth.tenantId,
            userId: req.auth.userId,
            action: 'CREATE_CLUSTER',
            entityType: 'Cluster',
            entityId: created.gatewayUuid,
            details: { hwId: created.hwId, name: created.name },
        });
        res.status(201).json({ success: true, data: created });
    }
    catch (err) {
        next(err);
    }
});
exports.clusterRouter.get('/:uuid', async (req, res, next) => {
    try {
        const uuid = (0, http_1.getParam)(req, 'uuid');
        const cluster = await cluster_service_1.clusterService.getByUuid(req.auth.tenantId, uuid, req.auth.role);
        res.json({ success: true, data: cluster });
    }
    catch (err) {
        next(err);
    }
});
exports.clusterRouter.patch('/:uuid', (0, auth_middleware_1.requireRole)('ADMIN', 'ENGINEER'), async (req, res, next) => {
    try {
        const uuid = (0, http_1.getParam)(req, 'uuid');
        const updated = await cluster_service_1.clusterService.update(req.auth.tenantId, uuid, req.body);
        await (0, audit_middleware_1.recordAuditLog)({
            tenantId: req.auth.tenantId,
            userId: req.auth.userId,
            action: 'UPDATE_CLUSTER',
            entityType: 'Cluster',
            entityId: uuid,
        });
        res.json({ success: true, data: updated });
    }
    catch (err) {
        next(err);
    }
});
exports.clusterRouter.delete('/:uuid', (0, auth_middleware_1.requireRole)('ADMIN'), async (req, res, next) => {
    try {
        const uuid = (0, http_1.getParam)(req, 'uuid');
        await cluster_service_1.clusterService.delete(req.auth.tenantId, uuid);
        res.json({ success: true });
    }
    catch (err) {
        next(err);
    }
});
exports.clusterRouter.post('/:uuid/resync', (0, auth_middleware_1.requireRole)('ADMIN', 'ENGINEER', 'OPERATOR'), async (req, res, next) => {
    try {
        const uuid = (0, http_1.getParam)(req, 'uuid');
        const result = await cluster_service_1.clusterService.resync(req.auth.tenantId, uuid, {
            pushNow: req.body?.pushNow !== false,
            markOnly: req.body?.markOnly === true,
        });
        await (0, audit_middleware_1.recordAuditLog)({
            tenantId: req.auth.tenantId,
            userId: req.auth.userId,
            action: 'RESYNC_CLUSTER',
            entityType: 'Cluster',
            entityId: uuid,
            details: result,
        });
        res.json({ success: true, data: result });
    }
    catch (err) {
        next(err);
    }
});
exports.clusterRouter.post('/:uuid/restart', (0, auth_middleware_1.requireRole)('ADMIN', 'ENGINEER', 'OPERATOR'), async (req, res, next) => {
    try {
        const uuid = (0, http_1.getParam)(req, 'uuid');
        const cmd = await cluster_service_1.clusterService.restart(req.auth.tenantId, uuid, req.auth.userId, req.auth.email);
        await (0, audit_middleware_1.recordAuditLog)({
            tenantId: req.auth.tenantId,
            userId: req.auth.userId,
            action: 'RESTART_CLUSTER',
            entityType: 'Cluster',
            entityId: uuid,
            details: { commandId: cmd.id },
        });
        res.json({ success: true, data: cmd });
    }
    catch (err) {
        next(err);
    }
});
exports.clusterRouter.get('/:uuid/pinmap-payload', async (req, res, next) => {
    try {
        const data = await hardwareModel_service_1.hardwareModelService.getClusterPinmapPayload((0, http_1.getParam)(req, 'uuid'), req.auth.tenantId);
        res.json({ success: true, data });
    }
    catch (err) {
        next(err);
    }
});
