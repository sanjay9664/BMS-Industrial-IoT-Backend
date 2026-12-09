"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.hardwareModelRouter = void 0;
const express_1 = require("express");
const zod_1 = require("zod");
const shared_1 = require("../../shared");
const http_1 = require("../../common/http");
const auth_middleware_1 = require("../../middleware/auth.middleware");
const audit_middleware_1 = require("../../middleware/audit.middleware");
const hardwareModel_service_1 = require("./hardwareModel.service");
exports.hardwareModelRouter = (0, express_1.Router)();
exports.hardwareModelRouter.use(auth_middleware_1.requireAuth);
exports.hardwareModelRouter.get('/', async (_req, res, next) => {
    try {
        const models = await hardwareModel_service_1.hardwareModelService.list();
        res.json({ success: true, data: models });
    }
    catch (err) {
        next(err);
    }
});
exports.hardwareModelRouter.post('/', (0, auth_middleware_1.requireRole)('ADMIN', 'ENGINEER'), async (req, res, next) => {
    try {
        const base = shared_1.createHardwareModelSchema.parse(req.body);
        const created = await hardwareModel_service_1.hardwareModelService.create({
            ...base,
            i2cFreqHz: req.body.i2cFreqHz,
            pins: req.body.pins,
            expanders: req.body.expanders,
            gatewayConfig: req.body.gatewayConfig,
        });
        await (0, audit_middleware_1.recordAuditLog)({
            tenantId: req.auth.tenantId,
            userId: req.auth.userId,
            action: 'CREATE_HARDWARE_MODEL',
            entityType: 'HardwareModel',
            entityId: created.id,
            details: { modelCode: created.modelCode },
        });
        res.status(201).json({ success: true, data: created });
    }
    catch (err) {
        next(err);
    }
});
exports.hardwareModelRouter.get('/:id', async (req, res, next) => {
    try {
        const model = await hardwareModel_service_1.hardwareModelService.getById((0, http_1.getParam)(req, 'id'));
        res.json({ success: true, data: model });
    }
    catch (err) {
        next(err);
    }
});
exports.hardwareModelRouter.patch('/:id', (0, auth_middleware_1.requireRole)('ADMIN', 'ENGINEER'), async (req, res, next) => {
    try {
        const id = (0, http_1.getParam)(req, 'id');
        const result = await hardwareModel_service_1.hardwareModelService.update(id, req.body);
        await (0, audit_middleware_1.recordAuditLog)({
            tenantId: req.auth.tenantId,
            userId: req.auth.userId,
            action: 'UPDATE_HARDWARE_MODEL',
            entityType: 'HardwareModel',
            entityId: id,
            details: {
                pinMapVersion: result.model.pinMapVersion,
                markedClusters: result.markedClusters,
            },
        });
        res.json({ success: true, data: result });
    }
    catch (err) {
        next(err);
    }
});
exports.hardwareModelRouter.delete('/:id', (0, auth_middleware_1.requireRole)('ADMIN'), async (req, res, next) => {
    try {
        await hardwareModel_service_1.hardwareModelService.delete((0, http_1.getParam)(req, 'id'));
        res.json({ success: true });
    }
    catch (err) {
        next(err);
    }
});
exports.hardwareModelRouter.post('/:id/clone', (0, auth_middleware_1.requireRole)('ADMIN', 'ENGINEER'), async (req, res, next) => {
    try {
        const schema = zod_1.z.object({
            modelCode: zod_1.z.string().regex(/^[A-Z0-9_]+$/),
            name: zod_1.z.string().min(2),
        });
        const body = schema.parse(req.body);
        const cloned = await hardwareModel_service_1.hardwareModelService.clone((0, http_1.getParam)(req, 'id'), body.modelCode, body.name);
        res.status(201).json({ success: true, data: cloned });
    }
    catch (err) {
        next(err);
    }
});
exports.hardwareModelRouter.post('/:id/validate-pins', async (req, res, next) => {
    try {
        const validation = await hardwareModel_service_1.hardwareModelService.validatePins((0, http_1.getParam)(req, 'id'), req.body);
        res.json({ success: true, data: validation });
    }
    catch (err) {
        next(err);
    }
});
exports.hardwareModelRouter.post('/import-csv', (0, auth_middleware_1.requireRole)('ADMIN', 'ENGINEER'), async (req, res, next) => {
    try {
        const schema = zod_1.z.object({ csvText: zod_1.z.string().min(10) });
        const { csvText } = schema.parse(req.body);
        const pins = hardwareModel_service_1.hardwareModelService.parsePinoutCsv(csvText);
        res.json({ success: true, data: { pins } });
    }
    catch (err) {
        next(err);
    }
});
