"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.fieldRouter = exports.moduleRouter = exports.templateRouter = void 0;
const express_1 = require("express");
const http_1 = require("../../common/http");
const auth_middleware_1 = require("../../middleware/auth.middleware");
const template_service_1 = require("./template.service");
exports.templateRouter = (0, express_1.Router)();
exports.templateRouter.use(auth_middleware_1.requireAuth);
exports.templateRouter.get('/', async (req, res, next) => {
    try {
        const list = await template_service_1.templateService.list(req.auth.tenantId);
        res.json({ success: true, data: list });
    }
    catch (err) {
        next(err);
    }
});
exports.templateRouter.post('/', (0, auth_middleware_1.requireRole)('ADMIN', 'ENGINEER'), async (req, res, next) => {
    try {
        const created = await template_service_1.templateService.create(req.auth.tenantId, req.body);
        res.status(201).json({ success: true, data: created });
    }
    catch (err) {
        next(err);
    }
});
exports.templateRouter.get('/:id', async (req, res, next) => {
    try {
        const template = await template_service_1.templateService.getById(req.auth.tenantId, (0, http_1.getParam)(req, 'id'));
        res.json({ success: true, data: template });
    }
    catch (err) {
        next(err);
    }
});
exports.templateRouter.patch('/:id', (0, auth_middleware_1.requireRole)('ADMIN', 'ENGINEER'), async (req, res, next) => {
    try {
        const updated = await template_service_1.templateService.update(req.auth.tenantId, (0, http_1.getParam)(req, 'id'), req.body);
        res.json({ success: true, data: updated });
    }
    catch (err) {
        next(err);
    }
});
exports.templateRouter.delete('/:id', (0, auth_middleware_1.requireRole)('ADMIN'), async (req, res, next) => {
    try {
        await template_service_1.templateService.delete(req.auth.tenantId, (0, http_1.getParam)(req, 'id'));
        res.json({ success: true });
    }
    catch (err) {
        next(err);
    }
});
exports.templateRouter.post('/:id/modules', (0, auth_middleware_1.requireRole)('ADMIN', 'ENGINEER'), async (req, res, next) => {
    try {
        const mod = await template_service_1.templateService.addModule(req.auth.tenantId, (0, http_1.getParam)(req, 'id'), req.body);
        res.status(201).json({ success: true, data: mod });
    }
    catch (err) {
        next(err);
    }
});
exports.moduleRouter = (0, express_1.Router)();
exports.moduleRouter.use(auth_middleware_1.requireAuth);
exports.moduleRouter.patch('/:id', (0, auth_middleware_1.requireRole)('ADMIN', 'ENGINEER'), async (req, res, next) => {
    try {
        const mod = await template_service_1.templateService.updateModule(req.auth.tenantId, (0, http_1.getParam)(req, 'id'), req.body);
        res.json({ success: true, data: mod });
    }
    catch (err) {
        next(err);
    }
});
exports.moduleRouter.delete('/:id', (0, auth_middleware_1.requireRole)('ADMIN', 'ENGINEER'), async (req, res, next) => {
    try {
        await template_service_1.templateService.deleteModule(req.auth.tenantId, (0, http_1.getParam)(req, 'id'));
        res.json({ success: true });
    }
    catch (err) {
        next(err);
    }
});
exports.moduleRouter.post('/:id/fields', (0, auth_middleware_1.requireRole)('ADMIN', 'ENGINEER'), async (req, res, next) => {
    try {
        const field = await template_service_1.templateService.addField(req.auth.tenantId, (0, http_1.getParam)(req, 'id'), req.body);
        res.status(201).json({ success: true, data: field });
    }
    catch (err) {
        next(err);
    }
});
exports.moduleRouter.patch('/:id/fields/:fieldId', (0, auth_middleware_1.requireRole)('ADMIN', 'ENGINEER'), async (req, res, next) => {
    try {
        const field = await template_service_1.templateService.updateField(req.auth.tenantId, (0, http_1.getParam)(req, 'id'), (0, http_1.getParam)(req, 'fieldId'), req.body);
        res.json({ success: true, data: field });
    }
    catch (err) {
        next(err);
    }
});
exports.moduleRouter.delete('/:id/fields/:fieldId', (0, auth_middleware_1.requireRole)('ADMIN', 'ENGINEER'), async (req, res, next) => {
    try {
        await template_service_1.templateService.deleteField(req.auth.tenantId, (0, http_1.getParam)(req, 'id'), (0, http_1.getParam)(req, 'fieldId'));
        res.json({ success: true });
    }
    catch (err) {
        next(err);
    }
});
exports.moduleRouter.post('/:id/fields/import-csv', (0, auth_middleware_1.requireRole)('ADMIN', 'ENGINEER'), async (req, res, next) => {
    try {
        const created = await template_service_1.templateService.bulkImportFieldsCsv(req.auth.tenantId, (0, http_1.getParam)(req, 'id'), req.body.csvText);
        res.status(201).json({ success: true, data: created });
    }
    catch (err) {
        next(err);
    }
});
exports.fieldRouter = (0, express_1.Router)();
exports.fieldRouter.use(auth_middleware_1.requireAuth);
exports.fieldRouter.post('/test-expression', (req, res) => {
    const result = template_service_1.templateService.testExpression(req.body);
    res.json({ success: true, data: result });
});
