import { prisma } from '../../database/prisma';
import { setClusterOnlineState } from '../../database/redis';
import { mqttService } from '../../mqtt/mqttService';
import { resyncService } from '../synchronization/resync.service';
import { logger } from '../../common/logger';
import { wsHub } from '../../websocket/wsServer';

export class IdentityControllerService {
  /**
   * Handles Cluster Link on ICR/CLUSTER
   */
  async handleClusterLink(payload: {
    hwId?: string;
    settingsVersion?: number;
    pinMapVersion?: number;
    fwVersion?: string;
  }) {
    const hwId = payload.hwId?.trim();
    if (!hwId) {
      logger.warn({ payload }, 'ICR/CLUSTER missing hwId');
      return;
    }

    const cluster = await prisma.cluster.findUnique({
      where: { hwId },
    });

    if (!cluster) {
      // Unknown device: create PENDING_APPROVAL record if default tenant/location/model exist
      const defaultTenant = await prisma.tenant.findFirst();
      const defaultLocation = await prisma.location.findFirst();
      const defaultModel = await prisma.hardwareModel.findFirst();

      if (defaultTenant && defaultLocation && defaultModel) {
        const pending = await prisma.cluster.create({
          data: {
            hwId,
            name: `Pending-${hwId}`,
            tenantId: defaultTenant.id,
            locationId: defaultLocation.id,
            hardwareModelId: defaultModel.id,
            status: 'PENDING_APPROVAL',
            lastSeenAt: new Date(),
          },
        });

        await mqttService.publish(`IC/${hwId}`, {
          status: 'PENDING_APPROVAL',
          gatewayUuid: pending.gatewayUuid,
          message: 'Awaiting administrator assignment of Location and Hardware Model',
        });
        logger.info({ hwId, gatewayUuid: pending.gatewayUuid }, 'Created PENDING_APPROVAL cluster');
      }
      return;
    }

    const updated = await prisma.cluster.update({
      where: { gatewayUuid: cluster.gatewayUuid },
      data: {
        status: cluster.status === 'PENDING_APPROVAL' ? 'PENDING_APPROVAL' : 'ONLINE',
        hwCount: { increment: 1 },
        lastSeenAt: new Date(),
      },
    });

    await setClusterOnlineState(cluster.gatewayUuid, true, cluster.tenantId);

    await mqttService.publish(`IC/${hwId}`, {
      status: updated.status,
      gatewayUuid: updated.gatewayUuid,
      locationId: updated.locationId,
      name: updated.name,
      hardwareModelId: updated.hardwareModelId,
      pinMapVersion: updated.pinMapVersion,
      settingsVersion: updated.settingsVersion,
      hwCount: updated.hwCount,
      resyncRequired: updated.resyncRequired || updated.pinmapResyncRequired,
    });

    if (updated.status !== 'PENDING_APPROVAL') {
      await resyncService.evaluateAndPushSync(updated.gatewayUuid, {
        settingsVersion: payload.settingsVersion,
        pinMapVersion: payload.pinMapVersion,
      });
    }

    wsHub.broadcast({
      type: 'CLUSTER_STATUS',
      clusterUuid: updated.gatewayUuid,
      tenantId: updated.tenantId,
      data: { status: updated.status, lastSeenAt: updated.lastSeenAt },
    });
  }

  /**
   * Handles Device Link on ICR/DEVICE
   */
  async handleDeviceLink(payload: { parentUuid?: string; hwId?: string }) {
    const { parentUuid, hwId } = payload;
    if (!parentUuid || !hwId) return;

    const device = await prisma.device.findFirst({
      where: {
        clusterUuid: parentUuid,
        OR: [{ hwId }, { deviceUuid: hwId }],
      },
    });

    if (!device) {
      await mqttService.publish(`IC/${hwId}`, {
        status: 'NOT_FOUND',
        parentUuid,
        hwId,
      });
      return;
    }

    await prisma.device.update({
      where: { deviceUuid: device.deviceUuid },
      data: { status: 'ONLINE', lastSeenAt: new Date() },
    });

    await mqttService.publish(`IC/${hwId}`, {
      status: 'LINKED',
      deviceUuid: device.deviceUuid,
      templateId: device.templateId,
      protocolBinding: device.protocolBindingJson,
      resyncRequired: device.resyncRequired,
    });
  }

  /**
   * Handles hardware/status and device/health telemetry
   */
  async handleHardwareStatus(payload: {
    gatewayUuid?: string;
    hwId?: string;
    status?: 'ONLINE' | 'OFFLINE';
    totalFreeRamKb?: number;
    psramFreeKb?: number;
    internalDramFreeKb?: number;
    sdCardMounted?: boolean;
    sdFreeSpaceMb?: number;
    sdFreeSpacePct?: number;
    pendingOfflineEvents?: number;
    eventsDbStatus?: string;
    batteryVoltageMv?: number;
    batteryPct?: number;
    networkMode?: string;
    signalRssiDbm?: number;
    ipAddress?: string;
    apn?: string;
    activeProtocolsStatus?: Record<string, string>;
    firmwareVersion?: string;
    hardwareModelCode?: string;
    appliedPinMapVersion?: number;
    i2cDetectedAddresses?: string[];
    uptimeSec?: number;
    restartCounter?: number;
    lastRestartReason?: string;
    scheduledRestartTime?: string;
    gpsLat?: number;
    gpsLng?: number;
  }) {
    const cluster = payload.gatewayUuid
      ? await prisma.cluster.findUnique({ where: { gatewayUuid: payload.gatewayUuid } })
      : payload.hwId
        ? await prisma.cluster.findUnique({ where: { hwId: payload.hwId } })
        : null;

    if (!cluster) return;

    const isOffline = payload.status === 'OFFLINE';
    await prisma.cluster.update({
      where: { gatewayUuid: cluster.gatewayUuid },
      data: {
        status: isOffline ? 'OFFLINE' : 'ONLINE',
        lastSeenAt: new Date(),
      },
    });

    await setClusterOnlineState(cluster.gatewayUuid, !isOffline, cluster.tenantId);

    if (isOffline) {
      await prisma.alarmEvent.create({
        data: {
          clusterUuid: cluster.gatewayUuid,
          severity: 'WARNING',
          source: 'OFFLINE',
          message: `Cluster ${cluster.name} reported OFFLINE (LWT/Disconnect)`,
        },
      });
    }

    if (payload.internalDramFreeKb !== undefined || payload.totalFreeRamKb !== undefined) {
      const healthData = {
        totalFreeRamKb: payload.totalFreeRamKb ?? 0,
        psramFreeKb: payload.psramFreeKb ?? 0,
        internalDramFreeKb: payload.internalDramFreeKb ?? 0,
        sdCardMounted: payload.sdCardMounted ?? false,
        sdFreeSpaceMb: payload.sdFreeSpaceMb ?? 0,
        sdFreeSpacePct: payload.sdFreeSpacePct ?? 0,
        pendingOfflineEvents: payload.pendingOfflineEvents ?? 0,
        eventsDbStatus: payload.eventsDbStatus ?? 'OK',
        batteryVoltageMv: payload.batteryVoltageMv ?? 0,
        batteryPct: payload.batteryPct ?? 0,
        networkMode: payload.networkMode ?? cluster.networkMode,
        signalRssiDbm: payload.signalRssiDbm ?? 0,
        ipAddress: payload.ipAddress ?? null,
        apn: payload.apn ?? cluster.cellularApn,
        activeProtocolsStatusJson: payload.activeProtocolsStatus ?? {},
        firmwareVersion: payload.firmwareVersion ?? null,
        hardwareModelCode: payload.hardwareModelCode ?? null,
        appliedPinMapVersion: payload.appliedPinMapVersion ?? cluster.appliedPinMapVersion,
        i2cDetectedAddressesJson: payload.i2cDetectedAddresses ?? [],
        uptimeSec: payload.uptimeSec ?? 0,
        restartCounter: payload.restartCounter ?? 0,
        lastRestartReason: payload.lastRestartReason ?? null,
        scheduledRestartTime: payload.scheduledRestartTime ?? cluster.scheduledRestartTime,
        gpsLat: payload.gpsLat ?? null,
        gpsLng: payload.gpsLng ?? null,
      };

      const latest = await prisma.deviceHealthLatest.upsert({
        where: { clusterUuid: cluster.gatewayUuid },
        update: healthData,
        create: { clusterUuid: cluster.gatewayUuid, ...healthData },
      });

      await prisma.deviceHealthHistory.create({
        data: {
          clusterUuid: cluster.gatewayUuid,
          internalDramFreeKb: healthData.internalDramFreeKb,
          totalFreeRamKb: healthData.totalFreeRamKb,
          signalRssiDbm: healthData.signalRssiDbm,
          sdFreeSpacePct: healthData.sdFreeSpacePct,
          pendingOfflineEvents: healthData.pendingOfflineEvents,
        },
      });

      // PRD Screen 7 Warning: Highlight & alert if Internal DRAM falls below 35 KB
      if (healthData.internalDramFreeKb > 0 && healthData.internalDramFreeKb < 35) {
        const alarm = await prisma.alarmEvent.create({
          data: {
            clusterUuid: cluster.gatewayUuid,
            severity: 'CRITICAL',
            source: 'HEALTH_DRAM',
            message: `Low Internal DRAM (${healthData.internalDramFreeKb} KB < 35 KB threshold) on ${cluster.name}`,
          },
        });
        wsHub.broadcast({ type: 'ALARM', clusterUuid: cluster.gatewayUuid, data: alarm });
      }

      wsHub.broadcast({
        type: 'HEALTH_UPDATE',
        clusterUuid: cluster.gatewayUuid,
        data: latest,
      });
    }
  }
}

export const icService = new IdentityControllerService();
