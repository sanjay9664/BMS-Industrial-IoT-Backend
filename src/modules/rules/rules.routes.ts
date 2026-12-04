import { Router } from 'express';
import { getParam } from '../../common/http';
import { prisma } from '../../database/prisma';
import { AppError } from '../../common/errors';
import { requireAuth, requireRole } from '../../middleware/auth.middleware';
import { resyncService } from '../synchronization/resync.service';

export const clusterRulesRouter = Router({ mergeParams: true });
clusterRulesRouter.use(requireAuth);

clusterRulesRouter.get('/', async (req, res, next) => {
  try {
    const uuid = getParam(req, 'uuid');
    const cluster = await prisma.cluster.findFirst({
      where: { gatewayUuid: uuid, tenantId: req.auth!.tenantId },
      include: {
        hardwareModel: {
          include: { pinMappings: true, i2cExpanders: true },
        },
        devices: {
          include: { template: { include: { modules: { include: { fields: true } } } } },
        },
      },
    });
    if (!cluster) throw new AppError(404, 'CLUSTER_NOT_FOUND', 'Cluster not found');

    const rules = await prisma.localRule.findMany({
      where: { clusterUuid: uuid },
      orderBy: { createdAt: 'desc' },
    });

    // Extract dynamic INPUT_*, OUTPUT_*, AI_* tags from assigned Hardware Model + I2C Expanders
    const ioOptions = {
      inputs: [] as string[],
      outputs: [] as string[],
      analogs: [] as string[],
    };

    for (const p of cluster.hardwareModel.pinMappings) {
      if (p.logicalTag.startsWith('DI_')) {
        ioOptions.inputs.push(p.logicalTag.replace('DI_', 'INPUT_'));
      } else if (p.logicalTag.startsWith('DO_')) {
        ioOptions.outputs.push(p.logicalTag.replace('DO_', 'OUTPUT_'));
      } else if (p.logicalTag.startsWith('AI_')) {
        ioOptions.analogs.push(p.logicalTag);
      }
    }

    for (const exp of cluster.hardwareModel.i2cExpanders) {
      const chMap = (exp.channelMapJson as Record<string, any>) || {};
      for (const val of Object.values(chMap)) {
        if (typeof val === 'string') {
          if (val.startsWith('DI_')) ioOptions.inputs.push(val.replace('DI_', 'INPUT_'));
          if (val.startsWith('DO_')) ioOptions.outputs.push(val.replace('DO_', 'OUTPUT_'));
        } else if (val && typeof val === 'object' && typeof val.tag === 'string') {
          if (val.tag.startsWith('AI_')) ioOptions.analogs.push(val.tag);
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
  } catch (err) {
    next(err);
  }
});

clusterRulesRouter.post('/', requireRole('ADMIN', 'ENGINEER'), async (req, res, next) => {
  try {
    const uuid = getParam(req, 'uuid');
    const cluster = await prisma.cluster.findFirst({
      where: { gatewayUuid: uuid, tenantId: req.auth!.tenantId },
    });
    if (!cluster) throw new AppError(404, 'CLUSTER_NOT_FOUND', 'Cluster not found');

    const rule = await prisma.localRule.create({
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

    await resyncService.markClusterResync(uuid);
    res.status(201).json({ success: true, data: rule });
  } catch (err) {
    next(err);
  }
});

clusterRulesRouter.patch('/:ruleId', requireRole('ADMIN', 'ENGINEER'), async (req, res, next) => {
  try {
    const uuid = getParam(req, 'uuid');
    const ruleId = getParam(req, 'ruleId');
    const existing = await prisma.localRule.findFirst({
      where: {
        id: ruleId,
        clusterUuid: uuid,
        cluster: { tenantId: req.auth!.tenantId },
      },
    });
    if (!existing) throw new AppError(404, 'RULE_NOT_FOUND', 'Local rule not found');

    const updated = await prisma.localRule.update({
      where: { id: existing.id },
      data: {
        name: req.body.name ?? existing.name,
        active: req.body.active ?? existing.active,
        holdDebounceSec:
          req.body.holdDebounceSec !== undefined
            ? Number(req.body.holdDebounceSec)
            : existing.holdDebounceSec,
        emitPriorityEvent:
          req.body.emitPriorityEvent !== undefined
            ? Boolean(req.body.emitPriorityEvent)
            : existing.emitPriorityEvent,
        combinator: req.body.combinator ?? existing.combinator,
        conditionTreeJson: req.body.conditionTree ?? existing.conditionTreeJson,
        consequencesJson: req.body.consequences ?? existing.consequencesJson,
        ruleVersion: { increment: 1 },
        syncStatus: 'PENDING',
      },
    });

    await resyncService.markClusterResync(uuid);
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

clusterRulesRouter.delete('/:ruleId', requireRole('ADMIN', 'ENGINEER'), async (req, res, next) => {
  try {
    const uuid = getParam(req, 'uuid');
    const ruleId = getParam(req, 'ruleId');
    const existing = await prisma.localRule.findFirst({
      where: {
        id: ruleId,
        clusterUuid: uuid,
        cluster: { tenantId: req.auth!.tenantId },
      },
    });
    if (!existing) throw new AppError(404, 'RULE_NOT_FOUND', 'Local rule not found');

    await prisma.localRule.delete({ where: { id: existing.id } });
    await resyncService.markClusterResync(uuid);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});
