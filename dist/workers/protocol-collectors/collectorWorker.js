"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ingestNormalizedProtocolValues = ingestNormalizedProtocolValues;
exports.startProtocolCollectors = startProtocolCollectors;
exports.stopProtocolCollectors = stopProtocolCollectors;
const logger_1 = require("../../common/logger");
const mongo_1 = require("../../database/mongo");
const prisma_1 = require("../../database/prisma");
const wsServer_1 = require("../../websocket/wsServer");
/**
 * Multi-Protocol Edge Collector Normalizer
 * Normalizes Modbus TCP, BACnet, and OPC UA polled/COV/subscribed values into
 * the identical MongoDB `raw_events` schema so dashboards, rules, and exports work uniformly.
 */
async function ingestNormalizedProtocolValues(params) {
    const device = await prisma_1.prisma.device.findUnique({
        where: { deviceUuid: params.deviceUuid },
        include: { cluster: { select: { tenantId: true, locationId: true, gatewayUuid: true } } },
    });
    if (!device)
        return null;
    const now = new Date();
    const doc = {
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
    const col = (0, mongo_1.getRawEventsCollection)();
    await col.insertOne(doc);
    wsServer_1.wsHub.broadcast({
        type: 'RAW_EVENT',
        clusterUuid: device.cluster.gatewayUuid,
        deviceUuid: device.deviceUuid,
        tenantId: device.cluster.tenantId,
        data: doc,
    });
    return doc;
}
let collectorInterval = null;
function startProtocolCollectors() {
    if (collectorInterval)
        return;
    // Periodic health & socket diagnostic refresher for virtual/server collectors
    collectorInterval = setInterval(async () => {
        try {
            const profiles = await prisma_1.prisma.clusterCommProfile.findMany({
                where: {
                    enabled: true,
                    protocolType: { in: ['MODBUS_TCP', 'BACNET_IP', 'OPC_UA'] },
                    cluster: { isVirtualLocalServer: true },
                },
                include: { cluster: true },
            });
            if (profiles.length > 0) {
                logger_1.logger.debug({ count: profiles.length }, 'Server protocol collector tick');
            }
        }
        catch (err) {
            logger_1.logger.warn({ err }, 'Protocol collector tick error');
        }
    }, 30000);
    logger_1.logger.info('Started Multi-Protocol Edge Collector Worker');
}
function stopProtocolCollectors() {
    if (collectorInterval) {
        clearInterval(collectorInterval);
        collectorInterval = null;
    }
}
