"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.processBulkPacket = processBulkPacket;
exports.startBulkEventsWorker = startBulkEventsWorker;
exports.stopBulkEventsWorker = stopBulkEventsWorker;
const crypto_1 = require("../../common/crypto");
const logger_1 = require("../../common/logger");
const mongo_1 = require("../../database/mongo");
const prisma_1 = require("../../database/prisma");
const redis_1 = require("../../database/redis");
const mqttService_1 = require("../../mqtt/mqttService");
const CONSUMER_GROUP = 'bulk-events-group';
const CONSUMER_NAME = `bulk-worker-${process.pid}`;
async function processBulkPacket(packet) {
    // Validate CRC32 if provided
    if (packet.crc32 !== undefined) {
        const calculated = (0, crypto_1.computeCrc32)(JSON.stringify(packet.events));
        if (calculated !== packet.crc32) {
            logger_1.logger.warn({ batchId: packet.batchId, expected: packet.crc32, calculated }, 'SD Bulk packet CRC32 mismatch');
            await mqttService_1.mqttService.publish(`${packet.parentUuid}/cloud/bulk-ack`, {
                msgType: 'bulk-ack',
                batchId: packet.batchId,
                seqEnd: packet.seqEnd,
                status: 'CRC_MISMATCH',
            });
            return { inserted: 0, deduplicated: 0, status: 'CRC_MISMATCH' };
        }
    }
    const cluster = await prisma_1.prisma.cluster.findUnique({
        where: { gatewayUuid: packet.parentUuid },
        select: { tenantId: true, locationId: true },
    });
    const tenantId = cluster?.tenantId || 'unknown';
    const locationId = cluster?.locationId || 'unknown';
    const now = new Date();
    const dedupCol = (0, mongo_1.getRawEventDedupCollection)();
    const rawCol = (0, mongo_1.getRawEventsCollection)();
    const docsToInsert = [];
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
        }
        catch (err) {
            if (err?.code === 11000) {
                deduplicated++;
            }
            else {
                throw err;
            }
        }
    }
    if (docsToInsert.length > 0) {
        await rawCol.insertMany(docsToInsert, { ordered: false });
    }
    await mqttService_1.mqttService.publish(`${packet.parentUuid}/cloud/bulk-ack`, {
        msgType: 'bulk-ack',
        batchId: packet.batchId,
        seqEnd: packet.seqEnd,
        status: 'OK',
    });
    return { inserted: docsToInsert.length, deduplicated, status: 'OK' };
}
let running = false;
async function startBulkEventsWorker() {
    running = true;
    await (0, redis_1.ensureStreamGroup)(redis_1.REDIS_STREAMS.BULK_EVENTS, CONSUMER_GROUP);
    logger_1.logger.info('Started SD Bulk Dump Worker');
    const loop = async () => {
        while (running) {
            try {
                const res = await redis_1.redis.xreadgroup('GROUP', CONSUMER_GROUP, CONSUMER_NAME, 'COUNT', 50, 'BLOCK', 2000, 'STREAMS', redis_1.REDIS_STREAMS.BULK_EVENTS, '>');
                if (!res)
                    continue;
                for (const [, entries] of res) {
                    for (const [id, fields] of entries) {
                        const idx = fields.indexOf('payload');
                        if (idx !== -1 && fields[idx + 1]) {
                            try {
                                const packet = JSON.parse(fields[idx + 1]);
                                await processBulkPacket(packet);
                            }
                            catch (err) {
                                logger_1.logger.error({ err, id }, 'Failed to process SD bulk packet');
                            }
                        }
                        await redis_1.redis.xack(redis_1.REDIS_STREAMS.BULK_EVENTS, CONSUMER_GROUP, id);
                    }
                }
            }
            catch (err) {
                if (running) {
                    logger_1.logger.error({ err }, 'Bulk events worker loop error');
                    await new Promise((r) => setTimeout(r, 2000));
                }
            }
        }
    };
    void loop();
}
function stopBulkEventsWorker() {
    running = false;
}
