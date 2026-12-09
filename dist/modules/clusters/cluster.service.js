"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.clusterService = exports.ClusterService = void 0;
const shared_1 = require("../../shared");
const prisma_1 = require("../../database/prisma");
const crypto_1 = require("../../common/crypto");
const errors_1 = require("../../common/errors");
const mqttService_1 = require("../../mqtt/mqttService");
const resync_service_1 = require("../synchronization/resync.service");
const env_1 = require("../../config/env");
const redis_1 = require("../../database/redis");
class ClusterService {
    sanitizeCluster(cluster, role) {
        const { wifiPasswordEncrypted, ...safeCluster } = cluster;
        const canViewWifiSecret = role === 'ADMIN' || role === 'ENGINEER';
        let wifiPassword = null;
        if (wifiPasswordEncrypted && canViewWifiSecret) {
            try {
                wifiPassword = (0, crypto_1.decryptSecret)(wifiPasswordEncrypted);
            }
            catch {
                wifiPassword = null;
            }
        }
        return {
            ...safeCluster,
            hasWifiPassword: Boolean(wifiPasswordEncrypted),
            wifiPassword,
        };
    }
    async list(tenantId, filters, role) {
        const page = Math.max(1, Number(filters.page || 1));
        const pageSize = Math.min(100, Math.max(1, Number(filters.pageSize || 20)));
        const where = { tenantId };
        if (filters.status)
            where.status = filters.status;
        if (filters.locationId)
            where.locationId = filters.locationId;
        if (filters.hardwareModelId)
            where.hardwareModelId = filters.hardwareModelId;
        if (filters.protocol)
            where.enabledProtocols = { has: filters.protocol };
        if (filters.syncState === 'SYNCED') {
            where.resyncRequired = false;
            where.pinmapResyncRequired = false;
        }
        else if (filters.syncState === 'RESYNC_PENDING') {
            where.OR = [{ resyncRequired: true }, { pinmapResyncRequired: true }];
        }
        if (filters.search) {
            where.AND = [
                {
                    OR: [
                        { name: { contains: filters.search, mode: 'insensitive' } },
                        { hwId: { contains: filters.search, mode: 'insensitive' } },
                        { gatewayUuid: { contains: filters.search, mode: 'insensitive' } },
                    ],
                },
            ];
        }
        const [items, total] = await Promise.all([
            prisma_1.prisma.cluster.findMany({
                where,
                include: {
                    location: { select: { id: true, code: true, name: true } },
                    hardwareModel: { select: { id: true, modelCode: true, name: true, pinMapVersion: true } },
                    _count: { select: { devices: true } },
                },
                orderBy: { createdAt: 'desc' },
                skip: (page - 1) * pageSize,
                take: pageSize,
            }),
            prisma_1.prisma.cluster.count({ where }),
        ]);
        return {
            items: items.map((c) => this.sanitizeCluster(c, role)),
            total,
            page,
            pageSize,
        };
    }
    async getByUuid(tenantId, uuid, role) {
        const cluster = await prisma_1.prisma.cluster.findFirst({
            where: { gatewayUuid: uuid, tenantId },
            include: {
                location: true,
                hardwareModel: {
                    include: { pinMappings: { orderBy: { pinNumber: 'asc' } }, i2cExpanders: true },
                },
                commProfiles: true,
                healthLatest: true,
                _count: { select: { devices: true, localRules: true } },
            },
        });
        if (!cluster)
            throw new errors_1.AppError(404, 'CLUSTER_NOT_FOUND', 'Cluster not found');
        return this.sanitizeCluster(cluster, role);
    }
    async create(tenantId, rawBody) {
        const body = shared_1.createClusterSchema.parse(rawBody);
        const existing = await prisma_1.prisma.cluster.findUnique({ where: { hwId: body.hwId } });
        if (existing) {
            throw new errors_1.AppError(409, 'HW_ID_EXISTS', `Hardware ID "${body.hwId}" is already registered`);
        }
        const hwModel = await prisma_1.prisma.hardwareModel.findUnique({
            where: { id: body.hardwareModelId },
        });
        if (!hwModel) {
            throw new errors_1.AppError(404, 'HARDWARE_MODEL_NOT_FOUND', 'Selected Hardware Model does not exist');
        }
        const location = await prisma_1.prisma.location.findFirst({
            where: { id: body.locationId, tenantId },
        });
        if (!location) {
            throw new errors_1.AppError(404, 'LOCATION_NOT_FOUND', 'Selected Location does not exist');
        }
        const created = await prisma_1.prisma.cluster.create({
            data: {
                tenantId,
                locationId: body.locationId,
                hardwareModelId: body.hardwareModelId,
                name: body.name,
                hwId: body.hwId,
                networkMode: body.networkMode,
                wifiSsid: body.wifiSsid ?? null,
                wifiPasswordEncrypted: body.wifiPassword ? (0, crypto_1.encryptSecret)(body.wifiPassword) : null,
                cellularApn: body.cellularApn ?? null,
                enabledProtocols: body.enabledProtocols,
                maxSubDevices: body.maxSubDevices,
                mqttSaveIntervalSec: body.mqttSaveIntervalSec,
                healthReportIntervalSec: body.healthReportIntervalSec,
                enableOnboardIo: body.enableOnboardIo,
                enableLocalRuleEngine: body.enableLocalRuleEngine,
                scheduledRestartTime: body.scheduledRestartTime ?? null,
                customTopicsJson: body.customTopics ?? {
                    event: 'event/logging',
                    bulk: 'event/bulk',
                    health: 'device/health',
                    status: 'hardware/status',
                },
                pinMapVersion: hwModel.pinMapVersion,
                isVirtualLocalServer: body.isVirtualLocalServer,
                status: body.isVirtualLocalServer ? 'ONLINE' : 'OFFLINE',
            },
            include: {
                location: true,
                hardwareModel: true,
            },
        });
        return created;
    }
    async update(tenantId, uuid, body) {
        const existing = await prisma_1.prisma.cluster.findFirst({
            where: { gatewayUuid: uuid, tenantId },
        });
        if (!existing)
            throw new errors_1.AppError(404, 'CLUSTER_NOT_FOUND', 'Cluster not found');
        const hwModelChanged = body.hardwareModelId && body.hardwareModelId !== existing.hardwareModelId;
        let nextPinMapVersion = existing.pinMapVersion;
        if (hwModelChanged) {
            const nextModel = await prisma_1.prisma.hardwareModel.findUnique({
                where: { id: body.hardwareModelId },
            });
            if (!nextModel)
                throw new errors_1.AppError(404, 'HARDWARE_MODEL_NOT_FOUND', 'Hardware model not found');
            nextPinMapVersion = nextModel.pinMapVersion;
        }
        const updated = await prisma_1.prisma.cluster.update({
            where: { gatewayUuid: uuid },
            data: {
                name: body.name ?? existing.name,
                locationId: body.locationId ?? existing.locationId,
                hardwareModelId: body.hardwareModelId ?? existing.hardwareModelId,
                networkMode: body.networkMode ?? existing.networkMode,
                wifiSsid: body.wifiSsid !== undefined ? body.wifiSsid : existing.wifiSsid,
                wifiPasswordEncrypted: body.wifiPassword
                    ? (0, crypto_1.encryptSecret)(body.wifiPassword)
                    : existing.wifiPasswordEncrypted,
                cellularApn: body.cellularApn !== undefined ? body.cellularApn : existing.cellularApn,
                enabledProtocols: body.enabledProtocols ?? existing.enabledProtocols,
                maxSubDevices: body.maxSubDevices ?? existing.maxSubDevices,
                mqttSaveIntervalSec: body.mqttSaveIntervalSec ?? existing.mqttSaveIntervalSec,
                healthReportIntervalSec: body.healthReportIntervalSec ?? existing.healthReportIntervalSec,
                enableOnboardIo: body.enableOnboardIo ?? existing.enableOnboardIo,
                enableLocalRuleEngine: body.enableLocalRuleEngine ?? existing.enableLocalRuleEngine,
                scheduledRestartTime: body.scheduledRestartTime !== undefined
                    ? body.scheduledRestartTime
                    : existing.scheduledRestartTime,
                customTopicsJson: body.customTopics ?? existing.customTopicsJson,
                pinMapVersion: nextPinMapVersion,
                pinmapResyncRequired: hwModelChanged ? true : existing.pinmapResyncRequired,
                status: existing.status === 'PENDING_APPROVAL' && body.approve
                    ? 'ONLINE'
                    : existing.status,
            },
        });
        await resync_service_1.resyncService.markClusterResync(uuid, { pinmapChanged: hwModelChanged });
        return updated;
    }
    async delete(tenantId, uuid) {
        const existing = await prisma_1.prisma.cluster.findFirst({
            where: { gatewayUuid: uuid, tenantId },
        });
        if (!existing)
            throw new errors_1.AppError(404, 'CLUSTER_NOT_FOUND', 'Cluster not found');
        await prisma_1.prisma.cluster.delete({ where: { gatewayUuid: uuid } });
    }
    async resync(tenantId, uuid, opts) {
        const existing = await prisma_1.prisma.cluster.findFirst({
            where: { gatewayUuid: uuid, tenantId },
        });
        if (!existing)
            throw new errors_1.AppError(404, 'CLUSTER_NOT_FOUND', 'Cluster not found');
        await resync_service_1.resyncService.markClusterResync(uuid, { pinmapChanged: true });
        if (opts.pushNow && !opts.markOnly) {
            return resync_service_1.resyncService.evaluateAndPushSync(uuid, undefined, true);
        }
        return { pushed: false, marked: true, messagesSent: [] };
    }
    async restart(tenantId, uuid, userId, userEmail) {
        const cluster = await prisma_1.prisma.cluster.findFirst({
            where: { gatewayUuid: uuid, tenantId },
        });
        if (!cluster)
            throw new errors_1.AppError(404, 'CLUSTER_NOT_FOUND', 'Cluster not found');
        const cmd = await prisma_1.prisma.deviceCommand.create({
            data: {
                clusterUuid: uuid,
                userId,
                userEmail,
                action: 'RESTART',
                payloadJson: { cmd: 'RESTART', reason: 'ADMIN_CONSOLE' },
                status: 'SENT',
            },
        });
        await mqttService_1.mqttService.publish(`${uuid}/cloud/command`, {
            msgType: 'command',
            commandId: cmd.id,
            action: 'RESTART',
        });
        return cmd;
    }
    async getDashboardOverview(tenantId, filters) {
        const where = { tenantId };
        if (filters.locationId)
            where.locationId = filters.locationId;
        if (filters.hardwareModelId)
            where.hardwareModelId = filters.hardwareModelId;
        if (filters.protocol)
            where.enabledProtocols = { has: filters.protocol };
        if (filters.status)
            where.status = filters.status;
        if (filters.syncState === 'SYNCED') {
            where.resyncRequired = false;
            where.pinmapResyncRequired = false;
        }
        else if (filters.syncState === 'RESYNC_PENDING') {
            where.OR = [{ resyncRequired: true }, { pinmapResyncRequired: true }];
        }
        const clusters = await prisma_1.prisma.cluster.findMany({
            where,
            include: {
                location: {
                    select: {
                        id: true,
                        name: true,
                        code: true,
                        siteType: true,
                        city: true,
                        address: true,
                        latitude: true,
                        longitude: true,
                    },
                },
                hardwareModel: { select: { modelCode: true, name: true } },
                healthLatest: true,
                _count: { select: { devices: true } },
            },
            orderBy: { updatedAt: 'desc' },
        });
        const clusterIds = clusters.map((c) => c.gatewayUuid);
        const [devices, activeAlarms, recentAlarms, recentHealth, protocolCounts, streamLen, onlineSetCount, allLocations,] = await Promise.all([
            prisma_1.prisma.device.findMany({
                where: { clusterUuid: { in: clusterIds } },
                include: { template: { select: { protocol: true } } },
            }),
            prisma_1.prisma.alarmEvent.count({
                where: { clusterUuid: { in: clusterIds }, acknowledged: false },
            }),
            prisma_1.prisma.alarmEvent.findMany({
                where: { clusterUuid: { in: clusterIds } },
                include: { cluster: { select: { name: true, hwId: true } } },
                orderBy: { createdAt: 'desc' },
                take: 10,
            }),
            prisma_1.prisma.deviceHealthLatest.findMany({
                where: { clusterUuid: { in: clusterIds } },
                include: { cluster: { select: { name: true, hwId: true, status: true } } },
                orderBy: { updatedAt: 'desc' },
                take: 8,
            }),
            prisma_1.prisma.clusterCommProfile.count({
                where: { clusterUuid: { in: clusterIds }, enabled: true },
            }),
            redis_1.redis.xlen('stream:bulk_events').catch(() => 0),
            redis_1.redis.scard('clusters:online_set').catch(() => 0),
            prisma_1.prisma.location.findMany({
                where: {
                    tenantId,
                    ...(filters.locationId ? { id: filters.locationId } : {}),
                },
                orderBy: { name: 'asc' },
            }),
        ]);
        const onlineClusters = clusters.filter((c) => c.status === 'ONLINE').length;
        const offlineClusters = clusters.filter((c) => c.status !== 'ONLINE').length;
        const pendingResync = clusters.filter((c) => c.resyncRequired || c.pinmapResyncRequired).length;
        const sdBackfillQueue = clusters.reduce((acc, c) => acc + (c.healthLatest?.pendingOfflineEvents ?? 0), 0) +
            Number(streamLen || 0);
        const protocolDistMap = new Map();
        for (const d of devices) {
            const proto = d.template.protocol;
            protocolDistMap.set(proto, (protocolDistMap.get(proto) || 0) + 1);
        }
        const serverMode = env_1.env.SERVER_MODE === 'CLOUD_HOSTED'
            ? 'CLOUD_HOSTED'
            : mqttService_1.mqttService.isConnected()
                ? 'LOCAL_ON_PREM_ONLINE'
                : 'LOCAL_ON_PREM_OFFLINE';
        const bridgeState = !env_1.env.CLOUD_BRIDGE_ENABLED
            ? env_1.env.SERVER_MODE === 'CLOUD_HOSTED'
                ? 'CONNECTED'
                : 'DISCONNECTED'
            : mqttService_1.mqttService.isConnected()
                ? 'CONNECTED'
                : 'BUFFERING';
        return {
            serverStatus: {
                serverMode,
                bridgeState,
                mqttConnected: mqttService_1.mqttService.isConnected(),
                activeMqttConnections: Math.max(onlineClusters, Number(onlineSetCount || 0)),
                activeProtocolCollectors: protocolCounts,
                lastRefreshAt: new Date().toISOString(),
            },
            kpis: {
                totalClusters: clusters.length,
                onlineClusters,
                offlineClusters,
                totalDevices: devices.length,
                pendingResync,
                activeAlarms,
                sdBackfillQueue,
            },
            distributions: {
                gatewayStatus: [
                    { name: 'Online', value: onlineClusters },
                    { name: 'Offline', value: offlineClusters },
                ],
                deviceByProtocol: Array.from(protocolDistMap.entries()).map(([protocol, count]) => ({
                    protocol,
                    count,
                })),
            },
            recentActivity: clusters.slice(0, 8).map((c) => ({
                gatewayUuid: c.gatewayUuid,
                name: c.name,
                hwId: c.hwId,
                status: c.status,
                location: c.location.name,
                hardwareModel: c.hardwareModel.modelCode,
                lastSeenAt: c.lastSeenAt,
            })),
            recentAlarms,
            pendingSyncList: clusters
                .filter((c) => c.resyncRequired || c.pinmapResyncRequired)
                .slice(0, 10)
                .map((c) => ({
                gatewayUuid: c.gatewayUuid,
                name: c.name,
                hwId: c.hwId,
                settingsVersion: c.settingsVersion,
                appliedSettingsVersion: c.appliedSettingsVersion,
                pinMapVersion: c.pinMapVersion,
                appliedPinMapVersion: c.appliedPinMapVersion,
                resyncRequired: c.resyncRequired,
                pinmapResyncRequired: c.pinmapResyncRequired,
            })),
            latestHealthSummary: recentHealth,
            deploymentMap: {
                sites: allLocations.map((loc) => {
                    const siteClusters = clusters.filter((c) => c.locationId === loc.id);
                    const siteDevices = devices.filter((d) => siteClusters.some((c) => c.gatewayUuid === d.clusterUuid));
                    return {
                        id: loc.id,
                        code: loc.code,
                        name: loc.name,
                        siteType: loc.siteType,
                        city: loc.city,
                        address: loc.address,
                        latitude: loc.latitude,
                        longitude: loc.longitude,
                        clusterCount: siteClusters.length,
                        onlineClusterCount: siteClusters.filter((c) => c.status === 'ONLINE').length,
                        deviceCount: siteDevices.length,
                    };
                }),
                markers: clusters.map((c) => {
                    const clusterDevices = devices
                        .filter((d) => d.clusterUuid === c.gatewayUuid)
                        .map((d) => ({
                        deviceUuid: d.deviceUuid,
                        name: d.name,
                        protocol: d.template.protocol,
                        status: d.status,
                        hwId: d.hwId,
                    }));
                    return {
                        gatewayUuid: c.gatewayUuid,
                        name: c.name,
                        hwId: c.hwId,
                        status: c.status,
                        hardwareModel: c.hardwareModel.modelCode,
                        networkMode: c.networkMode,
                        enabledProtocols: c.enabledProtocols,
                        locationId: c.location.id,
                        locationName: c.location.name,
                        locationCode: c.location.code,
                        city: c.location.city,
                        siteType: c.location.siteType,
                        latitude: c.healthLatest?.gpsLat ?? c.location.latitude ?? null,
                        longitude: c.healthLatest?.gpsLng ?? c.location.longitude ?? null,
                        ipAddress: c.healthLatest?.ipAddress ?? null,
                        signalRssiDbm: c.healthLatest?.signalRssiDbm ?? null,
                        lastSeenAt: c.lastSeenAt,
                        deviceCount: clusterDevices.length,
                        devices: clusterDevices,
                    };
                }),
            },
        };
    }
}
exports.ClusterService = ClusterService;
exports.clusterService = new ClusterService();
