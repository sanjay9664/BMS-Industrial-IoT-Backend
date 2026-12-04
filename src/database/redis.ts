import Redis from 'ioredis';
import { env } from '../config/env';
import { logger } from '../common/logger';

export const REDIS_STREAMS = {
  RAW_EVENTS: 'stream:raw_events',
  BULK_EVENTS: 'stream:bulk_events',
  THIRD_PARTY: 'stream:third_party',
} as const;

export const redis = new Redis(env.REDIS_URL, {
  maxRetriesPerRequest: null,
  enableReadyCheck: true,
  retryStrategy(times) {
    return Math.min(times * 250, 5000);
  },
});

redis.on('connect', () => {
  logger.info('Connected to Redis');
});

redis.on('error', (err) => {
  logger.error({ err }, 'Redis connection error');
});

export async function ensureStreamGroup(stream: string, group: string): Promise<void> {
  try {
    await redis.xgroup('CREATE', stream, group, '0', 'MKSTREAM');
  } catch (err: any) {
    if (!String(err?.message).includes('BUSYGROUP')) {
      throw err;
    }
  }
}

export async function setClusterOnlineState(
  gatewayUuid: string,
  online: boolean,
  tenantId?: string
): Promise<void> {
  const key = `cluster:online:${gatewayUuid}`;
  if (online) {
    await redis.hset(key, {
      status: 'ONLINE',
      lastSeen: new Date().toISOString(),
      ...(tenantId ? { tenantId } : {}),
    });
    await redis.expire(key, 600);
    await redis.sadd('clusters:online_set', gatewayUuid);
  } else {
    await redis.hset(key, { status: 'OFFLINE', lastSeen: new Date().toISOString() });
    await redis.srem('clusters:online_set', gatewayUuid);
  }
}

export async function cacheClusterSyncState(
  gatewayUuid: string,
  data: {
    tenantId: string;
    locationId: string;
    settingsVersion: number;
    pinMapVersion: number;
    resyncRequired: boolean;
    pinmapResyncRequired: boolean;
  }
): Promise<void> {
  await redis.set(`cluster:sync:${gatewayUuid}`, JSON.stringify(data), 'EX', 3600);
}

export async function getClusterSyncState(gatewayUuid: string) {
  const raw = await redis.get(`cluster:sync:${gatewayUuid}`);
  return raw ? JSON.parse(raw) : null;
}

export async function cacheTemplateDefinition(templateId: string, payload: unknown): Promise<void> {
  await redis.set(`template:compiled:${templateId}`, JSON.stringify(payload), 'EX', 3600);
}

export async function getCachedTemplateDefinition(templateId: string) {
  const raw = await redis.get(`template:compiled:${templateId}`);
  return raw ? JSON.parse(raw) : null;
}
