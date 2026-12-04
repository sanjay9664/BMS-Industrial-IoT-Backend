import { prisma } from '../database/prisma';
import { logger } from '../common/logger';

export async function recordAuditLog(params: {
  tenantId: string;
  userId?: string;
  action: string;
  entityType: string;
  entityId: string;
  details?: unknown;
  ipAddress?: string;
}) {
  try {
    await prisma.auditLog.create({
      data: {
        tenantId: params.tenantId,
        userId: params.userId,
        action: params.action,
        entityType: params.entityType,
        entityId: params.entityId,
        details: (params.details ?? {}) as any,
        ipAddress: params.ipAddress,
      },
    });
  } catch (err) {
    logger.warn({ err, params }, 'Failed to write audit log');
  }
}
