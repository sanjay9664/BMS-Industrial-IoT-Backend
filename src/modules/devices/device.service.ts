import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { prisma } from '../../database/prisma';
import { AppError } from '../../common/errors';
import { resyncService } from '../synchronization/resync.service';
import { mapThirdPartyPayload } from '../../workers/third-party/thirdPartyWorker';

export class DeviceService {
  async listByCluster(tenantId: string, clusterUuid: string) {
    const cluster = await prisma.cluster.findFirst({
      where: { gatewayUuid: clusterUuid, tenantId },
    });
    if (!cluster) throw new AppError(404, 'CLUSTER_NOT_FOUND', 'Cluster not found');

    const devices = await prisma.device.findMany({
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

  async create(tenantId: string, clusterUuid: string, body: any) {
    const cluster = await prisma.cluster.findFirst({
      where: { gatewayUuid: clusterUuid, tenantId },
    });
    if (!cluster) throw new AppError(404, 'CLUSTER_NOT_FOUND', 'Cluster not found');

    const template = await prisma.deviceTemplate.findFirst({
      where: { id: body.templateId, tenantId },
    });
    if (!template) throw new AppError(404, 'TEMPLATE_NOT_FOUND', 'Device template not found');

    const deviceUuid = uuidv4();
    let hwId = body.hwId || null;

    // Auto-generate hwId for Modbus RTU if slaveId provided: {clusterHwId}{slaveId}
    if (template.protocol === 'MODBUS_RTU' && body.protocolBinding?.slaveId && !hwId) {
      hwId = `${cluster.hwId}${body.protocolBinding.slaveId}`;
    }

    const device = await prisma.device.create({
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

    let oneTimePassword: string | undefined;
    if (body.onboardingMode === 'THIRD_PARTY') {
      const creds = await this.generateThirdPartyCredsInternal(
        tenantId,
        deviceUuid,
        body.payloadFormat || 'JSON',
        body.mappings || []
      );
      oneTimePassword = creds.oneTimePassword;
    }

    await resyncService.markClusterResync(clusterUuid, { pinmapChanged: false });
    return { device, oneTimePassword };
  }

  async update(tenantId: string, deviceUuid: string, body: any) {
    const existing = await prisma.device.findFirst({
      where: { deviceUuid, cluster: { tenantId } },
    });
    if (!existing) throw new AppError(404, 'DEVICE_NOT_FOUND', 'Device not found');

    const updated = await prisma.device.update({
      where: { deviceUuid },
      data: {
        name: body.name ?? existing.name,
        templateId: body.templateId ?? existing.templateId,
        commProfileId: body.commProfileId !== undefined ? body.commProfileId : existing.commProfileId,
        hwId: body.hwId !== undefined ? body.hwId : existing.hwId,
        saveIntervalOverrideSec:
          body.saveIntervalOverrideSec !== undefined
            ? body.saveIntervalOverrideSec
            : existing.saveIntervalOverrideSec,
        protocolBindingJson: body.protocolBinding ?? existing.protocolBindingJson,
        settingsVersion: { increment: 1 },
        resyncRequired: true,
      },
    });

    await resyncService.markClusterResync(existing.clusterUuid, { pinmapChanged: false });
    return updated;
  }

  async delete(tenantId: string, deviceUuid: string) {
    const existing = await prisma.device.findFirst({
      where: { deviceUuid, cluster: { tenantId } },
    });
    if (!existing) throw new AppError(404, 'DEVICE_NOT_FOUND', 'Device not found');

    await prisma.device.delete({ where: { deviceUuid } });
    await resyncService.markClusterResync(existing.clusterUuid, { pinmapChanged: false });
  }

  private async generateThirdPartyCredsInternal(
    tenantId: string,
    deviceUuid: string,
    payloadFormat: string,
    mappings: Array<{ incomingPath: string; templateFieldName: string; mappingType?: string }>
  ) {
    const mqttUsername = `tp_${deviceUuid.replace(/-/g, '').slice(0, 16)}`;
    const oneTimePassword = crypto.randomBytes(18).toString('base64url');
    const passwordHash = await bcrypt.hash(oneTimePassword, 10);
    const ingestionTopic = `ext/${tenantId}/${deviceUuid}/up`;

    const cred = await prisma.thirdPartyCredential.upsert({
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
      await prisma.thirdPartyMapping.deleteMany({ where: { deviceUuid } });
      await prisma.thirdPartyMapping.createMany({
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

  async regenerateThirdPartyCreds(
    tenantId: string,
    deviceUuid: string,
    body: {
      payloadFormat?: string;
      mappings?: Array<{ incomingPath: string; templateFieldName: string; mappingType?: string }>;
    }
  ) {
    const existing = await prisma.device.findFirst({
      where: { deviceUuid, cluster: { tenantId } },
      include: { thirdPartyCredentials: true },
    });
    if (!existing) throw new AppError(404, 'DEVICE_NOT_FOUND', 'Device not found');

    return this.generateThirdPartyCredsInternal(
      tenantId,
      deviceUuid,
      body.payloadFormat || existing.thirdPartyCredentials?.payloadFormat || 'JSON',
      body.mappings || []
    );
  }

  testThirdPartyPayload(body: {
    payload: string;
    format: 'JSON' | 'HEX' | 'CSV';
    mappings: Array<{ incomingPath: string; templateFieldName: string; mappingType: string }>;
  }) {
    try {
      const mapped = mapThirdPartyPayload(body.payload, body.format, body.mappings);
      return { valid: true, mapped };
    } catch (err: any) {
      return { valid: false, error: err?.message || 'Payload parse failed', mapped: {} };
    }
  }
}

export const deviceService = new DeviceService();
