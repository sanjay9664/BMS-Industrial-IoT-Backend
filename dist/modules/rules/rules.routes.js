"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.clusterRulesRouter = void 0;
const express_1 = require("express");
const http_1 = require("../../common/http");
const prisma_1 = require("../../database/prisma");
const errors_1 = require("../../common/errors");
const auth_middleware_1 = require("../../middleware/auth.middleware");
const resync_service_1 = require("../synchronization/resync.service");
exports.clusterRulesRouter = (0, express_1.Router)({ mergeParams: true });
exports.clusterRulesRouter.use(auth_middleware_1.requireAuth);
exports.clusterRulesRouter.get('/', async (req, res, next) => {
    try {
        const uuid = (0, http_1.getParam)(req, 'uuid');
        const cluster = await prisma_1.prisma.cluster.findFirst({
            where: { gatewayUuid: uuid, tenantId: req.auth.tenantId },
            include: {
                hardwareModel: {
                    include: { pinMappings: true, i2cExpanders: true },
                },
                devices: {
                    include: { template: { include: { modules: { include: { fields: true } } } } },
                },
            },
        });
        if (!cluster)
            throw new errors_1.AppError(404, 'CLUSTER_NOT_FOUND', 'Cluster not found');
        const rules = await prisma_1.prisma.localRule.findMany({
            where: { clusterUuid: uuid },
            orderBy: { createdAt: 'desc' },
        });
        // Extract dynamic INPUT_*, OUTPUT_*, AI_* tags from assigned Hardware Model + I2C Expanders
        const ioOptions = {
            inputs: [],
            outputs: [],
            analogs: [],
        };
        for (const p of cluster.hardwareModel.pinMappings) {
            if (p.logicalTag.startsWith('DI_')) {
                ioOptions.inputs.push(p.logicalTag.replace('DI_', 'INPUT_'));
            }
            else if (p.logicalTag.startsWith('DO_')) {
                ioOptions.outputs.push(p.logicalTag.replace('DO_', 'OUTPUT_'));
            }
            else if (p.logicalTag.startsWith('AI_')) {
                ioOptions.analogs.push(p.logicalTag);
            }
        }
        for (const exp of cluster.hardwareModel.i2cExpanders) {
            const chMap = exp.channelMapJson || {};
            for (const val of Object.values(chMap)) {
                if (typeof val === 'string') {
                    if (val.startsWith('DI_'))
                        ioOptions.inputs.push(val.replace('DI_', 'INPUT_'));
                    if (val.startsWith('DO_'))
                        ioOptions.outputs.push(val.replace('DO_', 'OUTPUT_'));
                }
                else if (val && typeof val === 'object' && typeof val.tag === 'string') {
                    if (val.tag.startsWith('AI_'))
                        ioOptions.analogs.push(val.tag);
                }
            }
        }
        res.json({
            success: true,
            data: {
                rules,
                ioOptions: {
                    inputs: [...new Set(ioOptions.inputs)],
                    outputs: [...new Set(ioOptions.outputs)],
                    analogs: [...new Set(ioOptions.analogs)],
                },
            },
        });
    }
    catch (err) {
        next(err);
    }
});
exports.clusterRulesRouter.post('/', (0, auth_middleware_1.requireRole)('ADMIN', 'ENGINEER'), async (req, res, next) => {
    try {
        const uuid = (0, http_1.getParam)(req, 'uuid');
        const cluster = await prisma_1.prisma.cluster.findFirst({
            where: { gatewayUuid: uuid, tenantId: req.auth.tenantId },
        });
        if (!cluster)
            throw new errors_1.AppError(404, 'CLUSTER_NOT_FOUND', 'Cluster not found');
        const rule = await prisma_1.prisma.localRule.create({
            data: {
                clusterUuid: uuid,
                name: req.body.name,
                active: req.body.active ?? true,
                holdDebounceSec: Number(req.body.holdDebounceSec ?? 0),
                emitPriorityEvent: Boolean(req.body.emitPriorityEvent),
                combinator: req.body.combinator || 'AND',
                conditionTreeJson: req.body.conditionTree || { combinator: 'AND', conditions: [] },
                consequencesJson: req.body.consequences || [],
                syncStatus: 'PENDING',
            },
        });
        await resync_service_1.resyncService.markClusterResync(uuid);
        res.status(201).json({ success: true, data: rule });
    }
    catch (err) {
        next(err);
    }
});
exports.clusterRulesRouter.patch('/:ruleId', (0, auth_middleware_1.requireRole)('ADMIN', 'ENGINEER'), async (req, res, next) => {
    try {
        const uuid = (0, http_1.getParam)(req, 'uuid');
        const ruleId = (0, http_1.getParam)(req, 'ruleId');
        const existing = await prisma_1.prisma.localRule.findFirst({
            where: {
                id: ruleId,
                clusterUuid: uuid,
                cluster: { tenantId: req.auth.tenantId },
            },
        });
        if (!existing)
            throw new errors_1.AppError(404, 'RULE_NOT_FOUND', 'Local rule not found');
        const updated = await prisma_1.prisma.localRule.update({
            where: { id: existing.id },
            data: {
                name: req.body.name ?? existing.name,
                active: req.body.active ?? existing.active,
                holdDebounceSec: req.body.holdDebounceSec !== undefined
                    ? Number(req.body.holdDebounceSec)
                    : existing.holdDebounceSec,
                emitPriorityEvent: req.body.emitPriorityEvent !== undefined
                    ? Boolean(req.body.emitPriorityEvent)
                    : existing.emitPriorityEvent,
                combinator: req.body.combinator ?? existing.combinator,
                conditionTreeJson: req.body.conditionTree ?? existing.conditionTreeJson,
                consequencesJson: req.body.consequences ?? existing.consequencesJson,
                ruleVersion: { increment: 1 },
                syncStatus: 'PENDING',
            },
        });
        await resync_service_1.resyncService.markClusterResync(uuid);
        res.json({ success: true, data: updated });
    }
    catch (err) {
        next(err);
    }
});
exports.clusterRulesRouter.delete('/:ruleId', (0, auth_middleware_1.requireRole)('ADMIN', 'ENGINEER'), async (req, res, next) => {
    try {
        const uuid = (0, http_1.getParam)(req, 'uuid');
        const ruleId = (0, http_1.getParam)(req, 'ruleId');
        const existing = await prisma_1.prisma.localRule.findFirst({
            where: {
                id: ruleId,
                clusterUuid: uuid,
                cluster: { tenantId: req.auth.tenantId },
            },
        });
        if (!existing)
            throw new errors_1.AppError(404, 'RULE_NOT_FOUND', 'Local rule not found');
        await prisma_1.prisma.localRule.delete({ where: { id: existing.id } });
        await resync_service_1.resyncService.markClusterResync(uuid);
        res.json({ success: true });
    }
    catch (err) {
        next(err);
    }
});
