import {
  REDIS_STREAMS,
  ensureStreamGroup,
  getClusterSyncState,
  redis,
} from '../../database/redis';
import { prisma } from '../../database/prisma';
import { getRawEventsCollection, RawEventDocument } from '../../database/mongo';
import { logger } from '../../common/logger';
import { wsHub } from '../../websocket/wsServer';

const CONSUMER_GROUP = 'live-ingestion-group';
const CONSUMER_NAME = `worker-${process.pid}`;

async function resolveClusterMeta(parentUuid: string) {
  const cached = await getClusterSyncState(parentUuid);
  if (cached) return { tenantId: cached.tenantId, locationId: cached.locationId };

  const cluster = await prisma.cluster.findUnique({
    where: { gatewayUuid: parentUuid },
    select: { tenantId: true, locationId: true },
  });
  return cluster ?? { tenantId: 'unknown', locationId: 'unknown' };
}

export async function processLivePayloads(rawPayloads: string[]): Promise<number> {
  const docs: RawEventDocument[] = [];
  const now = new Date();

  for (const str of rawPayloads) {
    try {
      const msg = JSON.parse(str);
      if (!msg.parentUuid || !msg.deviceUuid || msg.moduleId === undefined || !msg.raw) {
        continue;
      }
      const metaIds =
        msg.tenantId && msg.locationId
          ? { tenantId: msg.tenantId, locationId: msg.locationId }
          : await resolveClusterMeta(msg.parentUuid);

      const doc: RawEventDocument = {
        generatedAt: msg.generatedAt ? new Date(msg.generatedAt) : now,
        receivedAt: now,
        meta: {
          tenantId: String(metaIds.tenantId),
          locationId: String(metaIds.locationId),
          parentUuid: String(msg.parentUuid),
          deviceUuid: String(msg.deviceUuid),
          moduleId: Number(msg.moduleId),
          source: msg.source || 'LIVE',
        },
        persist: msg.persist ?? 1,
        eventSync: msg.eventSync ?? 1,
        batchId: null,
        raw: msg.raw,
      };
      docs.push(doc);
    } catch (err) {
      logger.warn({ err }, 'Skipping malformed live telemetry payload');
    }
  }

  if (docs.length === 0) return 0;

  const col = getRawEventsCollection();
  await col.insertMany(docs, { ordered: false });

  // Broadcast latest sample per device over WebSocket
  const latest = docs[docs.length - 1];
  wsHub.broadcast({
    type: 'RAW_EVENT',
    clusterUuid: latest.meta.parentUuid,
    deviceUuid: latest.meta.deviceUuid,
    tenantId: latest.meta.tenantId,
    data: latest,
  });

  return docs.length;
}

let running = false;

export async function startLiveIngestionWorker() {
  running = true;
  await ensureStreamGroup(REDIS_STREAMS.RAW_EVENTS, CONSUMER_GROUP);
  logger.info('Started Live Event Ingestion Worker');

  const loop = async () => {
    while (running) {
      try {
        const res = await (redis as any).xreadgroup(
          'GROUP',
          CONSUMER_GROUP,
          CONSUMER_NAME,
          'COUNT',
          500,
          'BLOCK',
          2000,
          'STREAMS',
          REDIS_STREAMS.RAW_EVENTS,
          '>'
        );

        if (!res) continue;

        for (const [, entries] of res) {
          const ids: string[] = [];
          const payloads: string[] = [];
          for (const [id, fields] of entries) {
            ids.push(id);
            const payloadIdx = fields.indexOf('payload');
            if (payloadIdx !== -1 && fields[payloadIdx + 1]) {
              payloads.push(fields[payloadIdx + 1]);
            }
          }

          if (payloads.length > 0) {
            await processLivePayloads(payloads);
          }
          if (ids.length > 0) {
            await redis.xack(REDIS_STREAMS.RAW_EVENTS, CONSUMER_GROUP, ...ids);
          }
        }
      } catch (err) {
        if (running) {
          logger.error({ err }, 'Live ingestion worker loop error');
          await new Promise((r) => setTimeout(r, 2000));
        }
      }
    }
  };

  void loop();
}

export function stopLiveIngestionWorker() {
  running = false;
}
