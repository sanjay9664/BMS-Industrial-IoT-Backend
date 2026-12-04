"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.locationRouter = void 0;
const express_1 = require("express");
const zod_1 = require("zod");
const location_adapter_1 = require("./location.adapter");
const auth_middleware_1 = require("../../middleware/auth.middleware");
const prisma_1 = require("../../database/prisma");
const createLocationSchema = zod_1.z.object({
    code: zod_1.z.string().min(2).max(40),
    name: zod_1.z.string().min(2).max(120),
    siteType: zod_1.z.enum(['PLANT', 'BUILDING', 'CAMPUS', 'SUBSTATION']).default('BUILDING'),
    address: zod_1.z.string().optional().nullable(),
    city: zod_1.z.string().optional().nullable(),
    latitude: zod_1.z.number().min(-90).max(90).optional().nullable(),
    longitude: zod_1.z.number().min(-180).max(180).optional().nullable(),
    timezone: zod_1.z.string().default('Asia/Kolkata'),
});
exports.locationRouter = (0, express_1.Router)();
exports.locationRouter.use(auth_middleware_1.requireAuth);
exports.locationRouter.get('/', async (req, res, next) => {
    try {
        const locations = await location_adapter_1.locationAdapter.listLocations(req.auth.tenantId);
        res.json({ success: true, data: locations });
    }
    catch (err) {
        next(err);
    }
});
exports.locationRouter.post('/', (0, auth_middleware_1.requireRole)('ADMIN', 'ENGINEER'), async (req, res, next) => {
    try {
        const body = createLocationSchema.parse(req.body);
        const created = await prisma_1.prisma.location.create({
            data: {
                ...body,
                tenantId: req.auth.tenantId,
            },
        });
        res.status(201).json({ success: true, data: created });
    }
    catch (err) {
        next(err);
    }
});
