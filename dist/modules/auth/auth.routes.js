"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.authRouter = void 0;
const express_1 = require("express");
const zod_1 = require("zod");
const auth_adapter_1 = require("./auth.adapter");
const auth_middleware_1 = require("../../middleware/auth.middleware");
const prisma_1 = require("../../database/prisma");
const loginSchema = zod_1.z.object({
    email: zod_1.z.string().email(),
    password: zod_1.z.string().min(4),
});
exports.authRouter = (0, express_1.Router)();
exports.authRouter.post('/login', async (req, res, next) => {
    try {
        const body = loginSchema.parse(req.body);
        const result = await auth_adapter_1.authAdapter.authenticate(body.email, body.password);
        res.json({ success: true, data: result });
    }
    catch (err) {
        next(err);
    }
});
exports.authRouter.get('/me', auth_middleware_1.requireAuth, async (req, res) => {
    res.json({ success: true, data: req.auth });
});
exports.authRouter.get('/tenants', auth_middleware_1.requireAuth, async (_req, res, next) => {
    try {
        const tenants = await auth_adapter_1.authAdapter.listTenants();
        res.json({ success: true, data: tenants });
    }
    catch (err) {
        next(err);
    }
});
exports.authRouter.get('/audit-logs', auth_middleware_1.requireAuth, async (req, res, next) => {
    try {
        const logs = await prisma_1.prisma.auditLog.findMany({
            where: { tenantId: req.auth.tenantId },
            orderBy: { createdAt: 'desc' },
            take: 100,
        });
        res.json({ success: true, data: logs });
    }
    catch (err) {
        next(err);
    }
});
