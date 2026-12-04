import { buildHwPinMapPayload, McuFamily, PinMappingRow, I2cExpanderConfig } from '@sochiot/shared';
import { prisma } from '../../database/prisma';
import { cacheClusterSyncState } from '../../database/redis';
import { mqttService } from '../../mqtt/mqttService';
import { logger } from '../../common/logger';
import { wsHub } from '../../websocket/wsServer';

export class ResyncService {
  async markClusterResync(
    clusterUuid: string,
    opts: { pinmapChanged?: boolean } = {}
  ) {
    const updated = await prisma.cluster.update({
      where: { gatewayUuid: clusterUuid },
      data: {
        settingsVersion: { increment: 1 },
        resyncRequired: true,
        ...(opts.pinmapChanged
          ? {
              pinMapVersion: { increment: 1 },
              pinmapResyncRequired: true,
            }
          : {}),
      },
    });

    await cacheClusterSyncState(clusterUuid, {
      tenantId: updated.tenantId,
      locationId: updated.locationId,
      settingsVersion: updated.settingsVersion,
      pinMapVersion: updated.pinMapVersion,
      resyncRequired: updated.resyncRequired,
      pinmapResyncRequired: updated.pinmapResyncRequired,
    });

    return updated;
  }

  async markModelClustersForResync(hardwareModelId: string) {
    const model = await prisma.hardwareModel.findUnique({ where: { id: hardwareModelId } });
    if (!model) return 0;

    const clusters = await prisma.cluster.findMany({
      where: { hardwareModelId },
      select: { gatewayUuid: true },
    });

    for (const c of clusters) {
      await prisma.cluster.update({
        where: { gatewayUuid: c.gatewayUuid },
        data: {
          pinMapVersion: model.pinMapVersion,
          settingsVersion: { increment: 1 },
          resyncRequired: true,
          pinmapResyncRequired: true,
        },
      });
    }

    return clusters.length;
  }

  async markTemplateDevicesForResync(templateId: string) {
    const devices = await prisma.device.findMany({
      where: { templateId },
      select: { deviceUuid: true, clusterUuid: true },
    });

    if (devices.length === 0) return 0;

    await prisma.device.updateMany({
      where: { templateId },
      data: {
        settingsVersion: { increment: 1 },
        resyncRequired: true,
      },
    });

    const clusterIds = [...new Set(devices.map((d) => d.clusterUuid))];
    for (const clusterUuid of clusterIds) {
      await this.markClusterResync(clusterUuid, { pinmapChanged: false });
    }

    return devices.length;
  }

  /**
   * Resync Optimization Gate (PRD Section 3.1):
   * Only pushes payloads when versions mismatch or resyncRequired == TRUE.
   */
  async evaluateAndPushSync(
    clusterUuid: string,
    reported?: { settingsVersion?: number; pinMapVersion?: number },
    forcePush = false
  ): Promise<{ pushed: boolean; messagesSent: string[] }> {
    const cluster = await prisma.cluster.findUnique({
      where: { gatewayUuid: clusterUuid },
      include: {
        hardwareModel: {
          include: { pinMappings: { orderBy: { pinNumber: 'asc' } }, i2cExpanders: true },
        },
        commProfiles: true,
        devices: {
          include: {
            template: {
              include: {
                modules: { include: { fields: { include: { bitSections: true } } } },
              },
            },
          },
        },
        localRules: { where: { active: true } },
      },
    });

    if (!cluster) return { pushed: false, messagesSent: [] };

    const settingsMatch =
      reported?.settingsVersion !== undefined &&
      reported.settingsVersion === cluster.settingsVersion;
    const pinmapMatch =
      reported?.pinMapVersion !== undefined &&
      reported.pinMapVersion === cluster.pinMapVersion;

    if (!forcePush && !cluster.resyncRequired && !cluster.pinmapResyncRequired && settingsMatch && pinmapMatch) {
      logger.debug({ clusterUuid }, 'Versions match and resync not required; skipping push');
      return { pushed: false, messagesSent: [] };
    }

    const topic = `${cluster.gatewayUuid}/cloud/settings`;
    const messagesSent: string[] = [];

    // 1. hw_pinmap
    if (forcePush || cluster.pinmapResyncRequired || !pinmapMatch) {
      const pins: PinMappingRow[] = cluster.hardwareModel.pinMappings.map((p) => ({
        pinNumber: p.pinNumber,
        gpioName: p.gpioName,
        gpioNum: p.gpioNum,
        directionMode: p.directionMode,
        busFunction: p.busFunction,
        dataType: p.dataType,
        logicalTag: p.logicalTag,
        circuitUse: p.circuitUse,
        activeLogic: p.activeLogic,
        defaultState: p.defaultState,
        notes: p.notes ?? undefined,
      }));

      const expanders: I2cExpanderConfig[] = cluster.hardwareModel.i2cExpanders.map((e) => ({
        id: e.id,
        chipAlias: e.chipAlias,
        chipType: e.chipType as I2cExpanderConfig['chipType'],
        i2cBus: e.i2cBus,
        i2cHexAddr: e.i2cHexAddr,
        intGpio: e.intGpio,
        pgaGain: e.pgaGain,
        dataRateSps: e.dataRateSps,
        channelMap: (e.channelMapJson as Record<string, any>) || {},
      }));

      const pinmapPayload = buildHwPinMapPayload({
        modelCode: cluster.hardwareModel.modelCode,
        pinMapVersion: cluster.pinMapVersion,
        mcuFamily: cluster.hardwareModel.mcuFamily as McuFamily,
        pins,
        expanders,
        i2cFreqHz: cluster.hardwareModel.i2cFreqHz,
      });

      await mqttService.publish(topic, pinmapPayload, 1);
      messagesSent.push('hw_pinmap');
    }

    // 2. comm_config
    const commPayload = {
      msgType: 'comm_config',
      settingsVersion: cluster.settingsVersion,
      protocols: cluster.commProfiles
        .filter((p) => p.enabled)
        .map((p) => ({
          protocolType: p.protocolType,
          hwUartRef: p.hwUartRef,
          config: p.configJson,
          commVersion: p.commVersion,
        })),
    };
    await mqttService.publish(topic, commPayload, 1);
    messagesSent.push('comm_config');

    // 3. config (cluster-level settings)
    const configPayload = {
      msgType: 'config',
      settingsVersion: cluster.settingsVersion,
      pinMapVersion: cluster.pinMapVersion,
      networkMode: cluster.networkMode,
      wifiSsid: cluster.wifiSsid,
      cellularApn: cluster.cellularApn,
      maxSubDevices: cluster.maxSubDevices,
      mqttSaveIntervalSec: cluster.mqttSaveIntervalSec,
      healthReportIntervalSec: cluster.healthReportIntervalSec,
      IO: cluster.enableOnboardIo ? '1' : '0',
      'rule engine': cluster.enableLocalRuleEngine ? '1' : '0',
      restart_time: cluster.scheduledRestartTime?.replace(':', '') || null,
      topics: cluster.customTopicsJson,
    };
    await mqttService.publish(topic, configPayload, 1);
    messagesSent.push('config');

    // 4. setting (per device module)
    for (const dev of cluster.devices) {
      for (const mod of dev.template.modules) {
        const settingPayload = {
          msgType: 'setting',
          settingsVersion: cluster.settingsVersion,
          deviceUuid: dev.deviceUuid,
          deviceName: dev.name,
          hwId: dev.hwId,
          protocolBinding: dev.protocolBindingJson,
          saveIntervalSec: dev.saveIntervalOverrideSec ?? cluster.mqttSaveIntervalSec,
          moduleId: mod.modNumber,
          moduleName: mod.name,
          moduleType: mod.moduleType,
          pollIntervalSec: mod.pollIntervalSec,
          mqttPublishIntervalSec: mod.mqttPublishIntervalSec,
          fields: mod.fields.map((f) => ({
            addressMode: f.addressMode,
            registerOrKey: f.registerOrKey,
            fieldName: f.fieldName,
            isBoolean: f.isBoolean,
            byteSize: f.byteSize,
            isIeeeFloat: f.isIeeeFloat,
            isSigned: f.isSigned,
            endianness: f.endianness,
            bitSectionFlag: f.bitSectionFlag,
            bitSections: f.bitSections,
            multiplier: f.multiplier,
            customFunction: f.customFunction,
            covThreshold: f.covThreshold,
            isCommand: f.isCommand,
          })),
        };
        await mqttService.publish(topic, settingPayload, 1);
        messagesSent.push(`setting:${dev.deviceUuid}:${mod.modNumber}`);
      }
    }

    // 5. rules
    const rulesPayload = {
      msgType: 'rules',
      settingsVersion: cluster.settingsVersion,
      rules: cluster.localRules.map((r) => ({
        id: r.id,
        name: r.name,
        active: r.active,
        holdDebounceSec: r.holdDebounceSec,
        emitPriorityEvent: r.emitPriorityEvent,
        combinator: r.combinator,
        conditionTree: r.conditionTreeJson,
        consequences: r.consequencesJson,
        ruleVersion: r.ruleVersion,
      })),
    };
    await mqttService.publish(topic, rulesPayload, 1);
    messagesSent.push('rules');

    logger.info({ clusterUuid, messagesSent }, 'Pushed ordered resync configuration bundle');
    return { pushed: true, messagesSent };
  }

  /**
   * Clears resync_required = FALSE ONLY on confirmed device/ack.
   */
  async handleDeviceAck(payload: {
    msgType?: string;
    gatewayUuid?: string;
    hwId?: string;
    settingsVersion?: number;
    pinMapVersion?: number;
    commandId?: string;
    status?: string;
    deploymentId?: string;
    progressPct?: number;
    errorMessage?: string;
    ackPayload?: unknown;
  }) {
    if (payload.msgType === 'config-ack' && payload.gatewayUuid) {
      const cluster = await prisma.cluster.findUnique({
        where: { gatewayUuid: payload.gatewayUuid },
      });
      if (!cluster) return;

      const settingsOk =
        payload.settingsVersion === undefined ||
        payload.settingsVersion >= cluster.settingsVersion;
      const pinmapOk =
        payload.pinMapVersion === undefined ||
        payload.pinMapVersion >= cluster.pinMapVersion;

      const updated = await prisma.cluster.update({
        where: { gatewayUuid: cluster.gatewayUuid },
        data: {
          appliedSettingsVersion: payload.settingsVersion ?? cluster.settingsVersion,
          appliedPinMapVersion: payload.pinMapVersion ?? cluster.pinMapVersion,
          resyncRequired: !settingsOk,
          pinmapResyncRequired: !pinmapOk,
          lastSeenAt: new Date(),
        },
      });

      if (settingsOk) {
        await prisma.device.updateMany({
          where: { clusterUuid: cluster.gatewayUuid },
          data: { resyncRequired: false },
        });
        await prisma.localRule.updateMany({
          where: { clusterUuid: cluster.gatewayUuid },
          data: { syncStatus: 'PUSHED' },
        });
      }

      await cacheClusterSyncState(cluster.gatewayUuid, {
        tenantId: updated.tenantId,
        locationId: updated.locationId,
        settingsVersion: updated.settingsVersion,
        pinMapVersion: updated.pinMapVersion,
        resyncRequired: updated.resyncRequired,
        pinmapResyncRequired: updated.pinmapResyncRequired,
      });

      wsHub.broadcast({
        type: 'CLUSTER_STATUS',
        clusterUuid: cluster.gatewayUuid,
        data: {
          resyncRequired: updated.resyncRequired,
          pinmapResyncRequired: updated.pinmapResyncRequired,
          appliedSettingsVersion: updated.appliedSettingsVersion,
          appliedPinMapVersion: updated.appliedPinMapVersion,
        },
      });
      return;
    }

    if (payload.msgType === 'command-ack' && payload.commandId) {
      const cmd = await prisma.deviceCommand.findUnique({
        where: { id: payload.commandId },
      });
      if (!cmd) return;

      const now = new Date();
      const latencyMs = now.getTime() - cmd.createdAt.getTime();
      const finalStatus = payload.status === 'TIMEOUT' ? 'TIMEOUT' : 'ACKED';

      const updated = await prisma.deviceCommand.update({
        where: { id: cmd.id },
        data: {
          status: finalStatus,
          ackPayloadJson: (payload.ackPayload ?? payload) as any,
          latencyMs,
          ackedAt: now,
        },
      });

      wsHub.broadcast({
        type: 'COMMAND_ACK',
        clusterUuid: cmd.clusterUuid,
        deviceUuid: cmd.deviceUuid ?? undefined,
        data: updated,
      });
      return;
    }

    if (payload.msgType === 'ota-status' && payload.gatewayUuid && payload.deploymentId) {
      const status = (payload.status || 'DOWNLOADING') as
        | 'PENDING'
        | 'DOWNLOADING'
        | 'INSTALLED'
        | 'ROLLED_BACK'
        | 'FAILED';

      const target = await prisma.otaDeploymentTarget.updateMany({
        where: {
          deploymentId: payload.deploymentId,
          clusterUuid: payload.gatewayUuid,
        },
        data: {
          status,
          progressPct: payload.progressPct ?? (status === 'INSTALLED' ? 100 : 0),
          errorMessage: payload.errorMessage ?? null,
        },
      });

      if (status === 'INSTALLED') {
        const dep = await prisma.otaDeployment.findUnique({
          where: { id: payload.deploymentId },
          include: { release: true },
        });
        if (dep) {
          await prisma.deviceHealthLatest.updateMany({
            where: { clusterUuid: payload.gatewayUuid },
            data: { firmwareVersion: dep.release.version },
          });
        }
      }

      wsHub.broadcast({
        type: 'OTA_PROGRESS',
        clusterUuid: payload.gatewayUuid,
        data: {
          deploymentId: payload.deploymentId,
          status,
          progressPct: payload.progressPct,
          updated: target.count,
        },
      });
    }
  }
}

export const resyncService = new ResyncService();
