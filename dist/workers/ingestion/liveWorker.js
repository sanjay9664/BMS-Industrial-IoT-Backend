"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.processLivePayloads = processLivePayloads;
exports.startLiveIngestionWorker = startLiveIngestionWorker;
exports.stopLiveIngestionWorker = stopLiveIngestionWorker;
const redis_1 = require("../../database/redis");
const prisma_1 = require("../../database/prisma");
const mongo_1 = require("../../database/mongo");
const logger_1 = require("../../common/logger");
const wsServer_1 = require("../../websocket/wsServer");
const CONSUMER_GROUP = 'live-ingestion-group';
const CONSUMER_NAME = `worker-${process.pid}`;
async function resolveClusterMeta(parentUuid) {
    const cached = await (0, redis_1.getClusterSyncState)(parentUuid);
    if (cached)
        return { tenantId: cached.tenantId, locationId: cached.locationId };
    const cluster = await prisma_1.prisma.cluster.findUnique({
        where: { gatewayUuid: parentUuid },
        select: { tenantId: true, locationId: true },
    });
    return cluster ?? { tenantId: 'unknown', locationId: 'unknown' };
}
async function processLivePayloads(rawPayloads) {
    const docs = [];
    const now = new Date();
    for (const str of rawPayloads) {
        try {
            const msg = JSON.parse(str);
            if (!msg.parentUuid || !msg.deviceUuid || msg.moduleId === undefined || !msg.raw) {
                continue;
            }
            const metaIds = msg.tenantId && msg.locationId
                ? { tenantId: msg.tenantId, locationId: msg.locationId }
                : await resolveClusterMeta(msg.parentUuid);
            const doc = {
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
        }
        catch (err) {
            logger_1.logger.warn({ err }, 'Skipping malformed live telemetry payload');
        }
    }
    if (docs.length === 0)
        return 0;
    const col = (0, mongo_1.getRawEventsCollection)();
    await col.insertMany(docs, { ordered: false });
    // Broadcast latest sample per device over WebSocket
    const latest = docs[docs.length - 1];
    wsServer_1.wsHub.broadcast({
        type: 'RAW_EVENT',
        clusterUuid: latest.meta.parentUuid,
        deviceUuid: latest.meta.deviceUuid,
        tenantId: latest.meta.tenantId,
        data: latest,
    });
    return docs.length;
}
let running = false;
async function startLiveIngestionWorker() {
    running = true;
    await (0, redis_1.ensureStreamGroup)(redis_1.REDIS_STREAMS.RAW_EVENTS, CONSUMER_GROUP);
    logger_1.logger.info('Started Live Event Ingestion Worker');
    const loop = async () => {
        while (running) {
            try {
                const res = await redis_1.redis.xreadgroup('GROUP', CONSUMER_GROUP, CONSUMER_NAME, 'COUNT', 500, 'BLOCK', 2000, 'STREAMS', redis_1.REDIS_STREAMS.RAW_EVENTS, '>');
                if (!res)
                    continue;
                for (const [, entries] of res) {
                    const ids = [];
                    const payloads = [];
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
                        await redis_1.redis.xack(redis_1.REDIS_STREAMS.RAW_EVENTS, CONSUMER_GROUP, ...ids);
                    }
                }
            }
            catch (err) {
                if (running) {
                    logger_1.logger.error({ err }, 'Live ingestion worker loop error');
                    await new Promise((r) => setTimeout(r, 2000));
                }
            }
        }
    };
    void loop();
}
function stopLiveIngestionWorker() {
    running = false;
}
