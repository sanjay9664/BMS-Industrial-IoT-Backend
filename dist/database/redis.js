"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.redis = exports.REDIS_STREAMS = void 0;
exports.ensureStreamGroup = ensureStreamGroup;
exports.setClusterOnlineState = setClusterOnlineState;
exports.cacheClusterSyncState = cacheClusterSyncState;
exports.getClusterSyncState = getClusterSyncState;
exports.cacheTemplateDefinition = cacheTemplateDefinition;
exports.getCachedTemplateDefinition = getCachedTemplateDefinition;
const ioredis_1 = __importDefault(require("ioredis"));
const env_1 = require("../config/env");
const logger_1 = require("../common/logger");
exports.REDIS_STREAMS = {
    RAW_EVENTS: 'stream:raw_events',
    BULK_EVENTS: 'stream:bulk_events',
    THIRD_PARTY: 'stream:third_party',
};
exports.redis = new ioredis_1.default(env_1.env.REDIS_URL, {
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
    retryStrategy(times) {
        return Math.min(times * 250, 5000);
    },
});
exports.redis.on('connect', () => {
    logger_1.logger.info('Connected to Redis');
});
exports.redis.on('error', (err) => {
    logger_1.logger.error({ err }, 'Redis connection error');
});
async function ensureStreamGroup(stream, group) {
    try {
        await exports.redis.xgroup('CREATE', stream, group, '0', 'MKSTREAM');
    }
    catch (err) {
        if (!String(err?.message).includes('BUSYGROUP')) {
            throw err;
        }
    }
}
async function setClusterOnlineState(gatewayUuid, online, tenantId) {
    const key = `cluster:online:${gatewayUuid}`;
    if (online) {
        await exports.redis.hset(key, {
            status: 'ONLINE',
            lastSeen: new Date().toISOString(),
            ...(tenantId ? { tenantId } : {}),
        });
        await exports.redis.expire(key, 600);
        await exports.redis.sadd('clusters:online_set', gatewayUuid);
    }
    else {
        await exports.redis.hset(key, { status: 'OFFLINE', lastSeen: new Date().toISOString() });
        await exports.redis.srem('clusters:online_set', gatewayUuid);
    }
}
async function cacheClusterSyncState(gatewayUuid, data) {
    await exports.redis.set(`cluster:sync:${gatewayUuid}`, JSON.stringify(data), 'EX', 3600);
}
async function getClusterSyncState(gatewayUuid) {
    const raw = await exports.redis.get(`cluster:sync:${gatewayUuid}`);
    return raw ? JSON.parse(raw) : null;
}
async function cacheTemplateDefinition(templateId, payload) {
    await exports.redis.set(`template:compiled:${templateId}`, JSON.stringify(payload), 'EX', 3600);
}
async function getCachedTemplateDefinition(templateId) {
    const raw = await exports.redis.get(`template:compiled:${templateId}`);
    return raw ? JSON.parse(raw) : null;
}
