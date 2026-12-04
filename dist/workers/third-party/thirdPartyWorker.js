"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.extractJsonPath = extractJsonPath;
exports.mapThirdPartyPayload = mapThirdPartyPayload;
exports.processThirdPartyMessage = processThirdPartyMessage;
exports.startThirdPartyWorker = startThirdPartyWorker;
exports.stopThirdPartyWorker = stopThirdPartyWorker;
const logger_1 = require("../../common/logger");
const mongo_1 = require("../../database/mongo");
const prisma_1 = require("../../database/prisma");
const redis_1 = require("../../database/redis");
const wsServer_1 = require("../../websocket/wsServer");
const CONSUMER_GROUP = 'third-party-group';
const CONSUMER_NAME = `tp-worker-${process.pid}`;
/**
 * Resolves simple JSONPath expressions like "$.telemetry.v_r" or key paths "telemetry.v_r"
 */
function extractJsonPath(obj, pathExpr) {
    const cleaned = pathExpr.replace(/^\$\.?/, '');
    if (!cleaned)
        return obj;
    const parts = cleaned.split('.');
    let cur = obj;
    for (const part of parts) {
        if (cur === null || cur === undefined)
            return undefined;
        cur = cur[part];
    }
    return cur;
}
/**
 * Pure payload transformer supporting JSON, CSV, and HEX_OFFSET mappings.
 */
function mapThirdPartyPayload(rawPayloadStr, format, mappings) {
    const result = {};
    if (format === 'JSON') {
        const parsed = JSON.parse(rawPayloadStr);
        for (const m of mappings) {
            const val = extractJsonPath(parsed, m.incomingPath);
            if (val !== undefined && val !== null) {
                result[m.templateFieldName] = typeof val === 'object' ? JSON.stringify(val) : val;
            }
        }
        return result;
    }
    if (format === 'CSV') {
        const cells = rawPayloadStr.trim().split(',').map((s) => s.trim());
        for (const m of mappings) {
            const idx = Number(m.incomingPath);
            if (Number.isInteger(idx) && idx >= 0 && idx < cells.length) {
                const num = Number(cells[idx]);
                result[m.templateFieldName] = Number.isFinite(num) ? num : cells[idx];
            }
        }
        return result;
    }
    if (format === 'HEX') {
        const cleanHex = rawPayloadStr.replace(/\s+/g, '').replace(/^0x/i, '');
        const buf = Buffer.from(cleanHex, 'hex');
        for (const m of mappings) {
            // incomingPath format: "offset:byteSize" e.g. "0:2" or "2:4"
            const [offsetStr, sizeStr] = m.incomingPath.split(':');
            const offset = Number(offsetStr);
            const size = Number(sizeStr || 2);
            if (Number.isInteger(offset) && offset + size <= buf.length) {
                if (size === 1)
                    result[m.templateFieldName] = buf.readUInt8(offset);
                else if (size === 2)
                    result[m.templateFieldName] = buf.readUInt16BE(offset);
                else if (size === 4)
                    result[m.templateFieldName] = buf.readUInt32BE(offset);
            }
        }
        return result;
    }
    return result;
}
async function processThirdPartyMessage(topic, payloadStr) {
    // Topic format: ext/{tenantId}/{deviceUuid}/up
    const parts = topic.split('/');
    if (parts.length !== 4 || parts[0] !== 'ext' || parts[3] !== 'up')
        return;
    const [, tenantId, deviceUuid] = parts;
    const device = await prisma_1.prisma.device.findUnique({
        where: { deviceUuid },
        include: {
            cluster: true,
            thirdPartyCredentials: true,
            thirdPartyMappings: true,
            template: { include: { modules: true } },
        },
    });
    if (!device || device.cluster.tenantId !== tenantId) {
        logger_1.logger.warn({ topic }, 'Unknown third-party device or tenant mismatch');
        return;
    }
    const format = (device.thirdPartyCredentials?.payloadFormat || 'JSON');
    const mappedRaw = mapThirdPartyPayload(payloadStr, format, device.thirdPartyMappings);
    const now = new Date();
    const moduleId = device.template.modules[0]?.modNumber ?? 1;
    const doc = {
        generatedAt: now,
        receivedAt: now,
        meta: {
            tenantId,
            locationId: device.cluster.locationId,
            parentUuid: device.clusterUuid,
            deviceUuid: device.deviceUuid,
            moduleId,
            source: 'THIRD_PARTY',
        },
        persist: 1,
        eventSync: 1,
        batchId: null,
        raw: mappedRaw,
    };
    const col = (0, mongo_1.getRawEventsCollection)();
    await col.insertOne(doc);
    await prisma_1.prisma.device.update({
        where: { deviceUuid },
        data: { status: 'ONLINE', lastSeenAt: now },
    });
    wsServer_1.wsHub.broadcast({
        type: 'RAW_EVENT',
        clusterUuid: device.clusterUuid,
        deviceUuid: device.deviceUuid,
        tenantId,
        data: doc,
    });
}
let running = false;
async function startThirdPartyWorker() {
    running = true;
    await (0, redis_1.ensureStreamGroup)(redis_1.REDIS_STREAMS.THIRD_PARTY, CONSUMER_GROUP);
    logger_1.logger.info('Started Third-Party Adapter Worker');
    const loop = async () => {
        while (running) {
            try {
                const res = await redis_1.redis.xreadgroup('GROUP', CONSUMER_GROUP, CONSUMER_NAME, 'COUNT', 200, 'BLOCK', 2000, 'STREAMS', redis_1.REDIS_STREAMS.THIRD_PARTY, '>');
                if (!res)
                    continue;
                for (const [, entries] of res) {
                    for (const [id, fields] of entries) {
                        const pIdx = fields.indexOf('payload');
                        const tIdx = fields.indexOf('topic');
                        if (pIdx !== -1 && tIdx !== -1) {
                            try {
                                await processThirdPartyMessage(fields[tIdx + 1], fields[pIdx + 1]);
                            }
                            catch (err) {
                                logger_1.logger.error({ err, id }, 'Third-party worker failed message');
                            }
                        }
                        await redis_1.redis.xack(redis_1.REDIS_STREAMS.THIRD_PARTY, CONSUMER_GROUP, id);
                    }
                }
            }
            catch (err) {
                if (running) {
                    logger_1.logger.error({ err }, 'Third-party worker loop error');
                    await new Promise((r) => setTimeout(r, 2000));
                }
            }
        }
    };
    void loop();
}
function stopThirdPartyWorker() {
    running = false;
}
