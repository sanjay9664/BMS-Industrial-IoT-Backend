import { computeCrc32 } from '../../common/crypto';
import { logger } from '../../common/logger';
import {
  getRawEventDedupCollection,
  getRawEventsCollection,
  RawEventDocument,
} from '../../database/mongo';
import { prisma } from '../../database/prisma';
import { ensureStreamGroup, REDIS_STREAMS, redis } from '../../database/redis';
import { mqttService } from '../../mqtt/mqttService';

const CONSUMER_GROUP = 'bulk-events-group';
const CONSUMER_NAME = `bulk-worker-${process.pid}`;

export interface BulkPacketPayload {
  parentUuid: string;
  batchId: string;
  seqStart?: number;
  seqEnd: number;
  crc32?: number;
  events: Array<{
    deviceUuid: string;
    moduleId: number;
    generatedAt: string | number;
    raw: Record<string, number | string | boolean>;
  }>;
}

export async function processBulkPacket(
  packet: BulkPacketPayload
): Promise<{ inserted: number; deduplicated: number; status: 'OK' | 'CRC_MISMATCH' }> {
  // Validate CRC32 if provided
  if (packet.crc32 !== undefined) {
    const calculated = computeCrc32(JSON.stringify(packet.events));
    if (calculated !== packet.crc32) {
      logger.warn(
        { batchId: packet.batchId, expected: packet.crc32, calculated },
        'SD Bulk packet CRC32 mismatch'
      );
      await mqttService.publish(`${packet.parentUuid}/cloud/bulk-ack`, {
        msgType: 'bulk-ack',
        batchId: packet.batchId,
        seqEnd: packet.seqEnd,
        status: 'CRC_MISMATCH',
      });
      return { inserted: 0, deduplicated: 0, status: 'CRC_MISMATCH' };
    }
  }

  const cluster = await prisma.cluster.findUnique({
    where: { gatewayUuid: packet.parentUuid },
    select: { tenantId: true, locationId: true },
  });

  const tenantId = cluster?.tenantId || 'unknown';
  const locationId = cluster?.locationId || 'unknown';
  const now = new Date();

  const dedupCol = getRawEventDedupCollection();
  const rawCol = getRawEventsCollection();

  const docsToInsert: RawEventDocument[] = [];
  let deduplicated = 0;

  for (const ev of packet.events) {
    const genDate = new Date(ev.generatedAt);
    try {
      await dedupCol.insertOne({
        deviceUuid: ev.deviceUuid,
        moduleId: Number(ev.moduleId),
        generatedAt: genDate,
        createdAt: now,
      });
      docsToInsert.push({
        generatedAt: genDate,
        receivedAt: now,
        meta: {
          tenantId,
          locationId,
          parentUuid: packet.parentUuid,
          deviceUuid: ev.deviceUuid,
          moduleId: Number(ev.moduleId),
          source: 'SD_BULK',
        },
        persist: 1,
        eventSync: 1,
        batchId: packet.batchId,
        raw: ev.raw,
      });
    } catch (err: any) {
      if (err?.code === 11000) {
        deduplicated++;
      } else {
        throw err;
      }
    }
  }

  if (docsToInsert.length > 0) {
    await rawCol.insertMany(docsToInsert, { ordered: false });
  }

  await mqttService.publish(`${packet.parentUuid}/cloud/bulk-ack`, {
    msgType: 'bulk-ack',
    batchId: packet.batchId,
    seqEnd: packet.seqEnd,
    status: 'OK',
  });

  return { inserted: docsToInsert.length, deduplicated, status: 'OK' };
}

let running = false;

export async function startBulkEventsWorker() {
  running = true;
  await ensureStreamGroup(REDIS_STREAMS.BULK_EVENTS, CONSUMER_GROUP);
  logger.info('Started SD Bulk Dump Worker');

  const loop = async () => {
    while (running) {
      try {
        const res = await (redis as any).xreadgroup(
          'GROUP',
          CONSUMER_GROUP,
          CONSUMER_NAME,
          'COUNT',
          50,
          'BLOCK',
          2000,
          'STREAMS',
          REDIS_STREAMS.BULK_EVENTS,
          '>'
        );

        if (!res) continue;

        for (const [, entries] of res) {
          for (const [id, fields] of entries) {
            const idx = fields.indexOf('payload');
            if (idx !== -1 && fields[idx + 1]) {
              try {
                const packet = JSON.parse(fields[idx + 1]) as BulkPacketPayload;
                await processBulkPacket(packet);
              } catch (err) {
                logger.error({ err, id }, 'Failed to process SD bulk packet');
              }
            }
            await redis.xack(REDIS_STREAMS.BULK_EVENTS, CONSUMER_GROUP, id);
          }
        }
      } catch (err) {
        if (running) {
          logger.error({ err }, 'Bulk events worker loop error');
          await new Promise((r) => setTimeout(r, 2000));
        }
      }
    }
  };

  void loop();
}

export function stopBulkEventsWorker() {
  running = false;
}
