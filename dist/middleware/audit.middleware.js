"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.recordAuditLog = recordAuditLog;
const prisma_1 = require("../database/prisma");
const logger_1 = require("../common/logger");
async function recordAuditLog(params) {
    try {
        await prisma_1.prisma.auditLog.create({
            data: {
                tenantId: params.tenantId,
                userId: params.userId,
                action: params.action,
                entityType: params.entityType,
                entityId: params.entityId,
                details: (params.details ?? {}),
                ipAddress: params.ipAddress,
            },
        });
    }
    catch (err) {
        logger_1.logger.warn({ err, params }, 'Failed to write audit log');
    }
}
