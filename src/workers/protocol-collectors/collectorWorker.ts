import { logger } from '../../common/logger';
import { getRawEventsCollection, RawEventDocument } from '../../database/mongo';
import { prisma } from '../../database/prisma';
import { wsHub } from '../../websocket/wsServer';

/**
 * Multi-Protocol Edge Collector Normalizer
 * Normalizes Modbus TCP, BACnet, and OPC UA polled/COV/subscribed values into
 * the identical MongoDB `raw_events` schema so dashboards, rules, and exports work uniformly.
 */
export async function ingestNormalizedProtocolValues(params: {
  source: 'MODBUS_TCP' | 'BACNET' | 'OPC_UA';
  deviceUuid: string;
  moduleId: number;
  raw: Record<string, number | string | boolean>;
  generatedAt?: Date;
}) {
  const device = await prisma.device.findUnique({
    where: { deviceUuid: params.deviceUuid },
    include: { cluster: { select: { tenantId: true, locationId: true, gatewayUuid: true } } },
  });
  if (!device) return null;

  const now = new Date();
  const doc: RawEventDocument = {
    generatedAt: params.generatedAt || now,
    receivedAt: now,
    meta: {
      tenantId: device.cluster.tenantId,
      locationId: device.cluster.locationId,
      parentUuid: device.cluster.gatewayUuid,
      deviceUuid: device.deviceUuid,
      moduleId: params.moduleId,
      source: params.source,
    },
    persist: 1,
    eventSync: 1,
    batchId: null,
    raw: params.raw,
  };

  const col = getRawEventsCollection();
  await col.insertOne(doc);

  wsHub.broadcast({
    type: 'RAW_EVENT',
    clusterUuid: device.cluster.gatewayUuid,
    deviceUuid: device.deviceUuid,
    tenantId: device.cluster.tenantId,
    data: doc,
  });

  return doc;
}

let collectorInterval: NodeJS.Timeout | null = null;

export function startProtocolCollectors() {
  if (collectorInterval) return;

  // Periodic health & socket diagnostic refresher for virtual/server collectors
  collectorInterval = setInterval(async () => {
    try {
      const profiles = await prisma.clusterCommProfile.findMany({
        where: {
          enabled: true,
          protocolType: { in: ['MODBUS_TCP', 'BACNET_IP', 'OPC_UA'] },
          cluster: { isVirtualLocalServer: true },
        },
        include: { cluster: true },
      });
      if (profiles.length > 0) {
        logger.debug({ count: profiles.length }, 'Server protocol collector tick');
      }
    } catch (err) {
      logger.warn({ err }, 'Protocol collector tick error');
    }
  }, 30000);

  logger.info('Started Multi-Protocol Edge Collector Worker');
}

export function stopProtocolCollectors() {
  if (collectorInterval) {
    clearInterval(collectorInterval);
    collectorInterval = null;
  }
}
