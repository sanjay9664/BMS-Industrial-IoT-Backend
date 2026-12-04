"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.deviceService = exports.DeviceService = void 0;
const crypto_1 = __importDefault(require("crypto"));
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const uuid_1 = require("uuid");
const prisma_1 = require("../../database/prisma");
const errors_1 = require("../../common/errors");
const resync_service_1 = require("../synchronization/resync.service");
const thirdPartyWorker_1 = require("../../workers/third-party/thirdPartyWorker");
class DeviceService {
    async listByCluster(tenantId, clusterUuid) {
        const cluster = await prisma_1.prisma.cluster.findFirst({
            where: { gatewayUuid: clusterUuid, tenantId },
        });
        if (!cluster)
            throw new errors_1.AppError(404, 'CLUSTER_NOT_FOUND', 'Cluster not found');
        const devices = await prisma_1.prisma.device.findMany({
            where: { clusterUuid },
            include: {
                template: {
                    select: {
                        id: true,
                        name: true,
                        category: true,
                        protocol: true,
                        modules: {
                            include: { fields: true },
                        },
                    },
                },
                commProfile: { select: { id: true, protocolType: true, hwUartRef: true } },
                thirdPartyCredentials: {
                    select: {
                        mqttUsername: true,
                        ingestionTopic: true,
                        payloadFormat: true,
                    },
                },
                thirdPartyMappings: true,
            },
            orderBy: { createdAt: 'desc' },
        });
        return devices;
    }
    async create(tenantId, clusterUuid, body) {
        const cluster = await prisma_1.prisma.cluster.findFirst({
            where: { gatewayUuid: clusterUuid, tenantId },
        });
        if (!cluster)
            throw new errors_1.AppError(404, 'CLUSTER_NOT_FOUND', 'Cluster not found');
        const template = await prisma_1.prisma.deviceTemplate.findFirst({
            where: { id: body.templateId, tenantId },
        });
        if (!template)
            throw new errors_1.AppError(404, 'TEMPLATE_NOT_FOUND', 'Device template not found');
        const deviceUuid = (0, uuid_1.v4)();
        let hwId = body.hwId || null;
        // Auto-generate hwId for Modbus RTU if slaveId provided: {clusterHwId}{slaveId}
        if (template.protocol === 'MODBUS_RTU' && body.protocolBinding?.slaveId && !hwId) {
            hwId = `${cluster.hwId}${body.protocolBinding.slaveId}`;
        }
        const device = await prisma_1.prisma.device.create({
            data: {
                deviceUuid,
                clusterUuid,
                templateId: template.id,
                commProfileId: body.commProfileId ?? null,
                onboardingMode: body.onboardingMode || 'NATIVE',
                hwId,
                name: body.name,
                saveIntervalOverrideSec: body.saveIntervalOverrideSec ?? null,
                protocolBindingJson: body.protocolBinding ?? {},
                resyncRequired: true,
            },
            include: {
                template: true,
            },
        });
        let oneTimePassword;
        if (body.onboardingMode === 'THIRD_PARTY') {
            const creds = await this.generateThirdPartyCredsInternal(tenantId, deviceUuid, body.payloadFormat || 'JSON', body.mappings || []);
            oneTimePassword = creds.oneTimePassword;
        }
        await resync_service_1.resyncService.markClusterResync(clusterUuid, { pinmapChanged: false });
        return { device, oneTimePassword };
    }
    async update(tenantId, deviceUuid, body) {
        const existing = await prisma_1.prisma.device.findFirst({
            where: { deviceUuid, cluster: { tenantId } },
        });
        if (!existing)
            throw new errors_1.AppError(404, 'DEVICE_NOT_FOUND', 'Device not found');
        const updated = await prisma_1.prisma.device.update({
            where: { deviceUuid },
            data: {
                name: body.name ?? existing.name,
                templateId: body.templateId ?? existing.templateId,
                commProfileId: body.commProfileId !== undefined ? body.commProfileId : existing.commProfileId,
                hwId: body.hwId !== undefined ? body.hwId : existing.hwId,
                saveIntervalOverrideSec: body.saveIntervalOverrideSec !== undefined
                    ? body.saveIntervalOverrideSec
                    : existing.saveIntervalOverrideSec,
                protocolBindingJson: body.protocolBinding ?? existing.protocolBindingJson,
                settingsVersion: { increment: 1 },
                resyncRequired: true,
            },
        });
        await resync_service_1.resyncService.markClusterResync(existing.clusterUuid, { pinmapChanged: false });
        return updated;
    }
    async delete(tenantId, deviceUuid) {
        const existing = await prisma_1.prisma.device.findFirst({
            where: { deviceUuid, cluster: { tenantId } },
        });
        if (!existing)
            throw new errors_1.AppError(404, 'DEVICE_NOT_FOUND', 'Device not found');
        await prisma_1.prisma.device.delete({ where: { deviceUuid } });
        await resync_service_1.resyncService.markClusterResync(existing.clusterUuid, { pinmapChanged: false });
    }
    async generateThirdPartyCredsInternal(tenantId, deviceUuid, payloadFormat, mappings) {
        const mqttUsername = `tp_${deviceUuid.replace(/-/g, '').slice(0, 16)}`;
        const oneTimePassword = crypto_1.default.randomBytes(18).toString('base64url');
        const passwordHash = await bcryptjs_1.default.hash(oneTimePassword, 10);
        const ingestionTopic = `ext/${tenantId}/${deviceUuid}/up`;
        const cred = await prisma_1.prisma.thirdPartyCredential.upsert({
            where: { deviceUuid },
            update: {
                mqttUsername,
                passwordHash,
                ingestionTopic,
                payloadFormat,
            },
            create: {
                deviceUuid,
                mqttUsername,
                passwordHash,
                ingestionTopic,
                payloadFormat,
            },
        });
        if (mappings.length > 0) {
            await prisma_1.prisma.thirdPartyMapping.deleteMany({ where: { deviceUuid } });
            await prisma_1.prisma.thirdPartyMapping.createMany({
                data: mappings.map((m) => ({
                    deviceUuid,
                    incomingPath: m.incomingPath,
                    templateFieldName: m.templateFieldName,
                    mappingType: m.mappingType || 'JSONPATH',
                })),
            });
        }
        return {
            mqttUsername: cred.mqttUsername,
            oneTimePassword, // Returned ONCE at generation/regeneration, never stored in plaintext!
            ingestionTopic: cred.ingestionTopic,
            payloadFormat: cred.payloadFormat,
        };
    }
    async regenerateThirdPartyCreds(tenantId, deviceUuid, body) {
        const existing = await prisma_1.prisma.device.findFirst({
            where: { deviceUuid, cluster: { tenantId } },
            include: { thirdPartyCredentials: true },
        });
        if (!existing)
            throw new errors_1.AppError(404, 'DEVICE_NOT_FOUND', 'Device not found');
        return this.generateThirdPartyCredsInternal(tenantId, deviceUuid, body.payloadFormat || existing.thirdPartyCredentials?.payloadFormat || 'JSON', body.mappings || []);
    }
    testThirdPartyPayload(body) {
        try {
            const mapped = (0, thirdPartyWorker_1.mapThirdPartyPayload)(body.payload, body.format, body.mappings);
            return { valid: true, mapped };
        }
        catch (err) {
            return { valid: false, error: err?.message || 'Payload parse failed', mapped: {} };
        }
    }
}
exports.DeviceService = DeviceService;
exports.deviceService = new DeviceService();
