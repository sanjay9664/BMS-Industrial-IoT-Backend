import { Collection, Db, MongoClient } from 'mongodb';
import { env } from '../config/env';
import { logger } from '../common/logger';

export interface RawEventDocument {
  generatedAt: Date;
  receivedAt: Date;
  meta: {
    tenantId: string;
    locationId: string;
    parentUuid: string;
    deviceUuid: string;
    moduleId: number;
    source: 'LIVE' | 'SD_BULK' | 'THIRD_PARTY' | 'MODBUS_TCP' | 'BACNET' | 'OPC_UA';
  };
  persist: number;
  eventSync: number;
  batchId: string | null;
  raw: Record<string, number | string | boolean>;
}

let client: MongoClient | null = null;
let db: Db | null = null;

export async function connectMongo(): Promise<Db> {
  if (db) return db;
  client = new MongoClient(env.MONGODB_URI, {
    maxPoolSize: 50,
    minPoolSize: 5,
  });
  await client.connect();
  db = client.db(env.MONGODB_DB_NAME);

  const collections = await db.listCollections({ name: 'raw_events' }).toArray();
  if (collections.length === 0) {
    await db.createCollection('raw_events', {
      timeseries: {
        timeField: 'generatedAt',
        metaField: 'meta',
        granularity: 'seconds',
      },
    });
    logger.info('Created MongoDB Time-Series collection: raw_events');
  }

  const rawCol = db.collection<RawEventDocument>('raw_events');
  await rawCol.createIndex({ 'meta.deviceUuid': 1, 'meta.moduleId': 1, generatedAt: -1 });
  await rawCol.createIndex({ 'meta.parentUuid': 1, generatedAt: -1 });
  await rawCol.createIndex({ 'meta.locationId': 1, generatedAt: -1 });

  const dedupCol = db.collection('raw_event_dedup');
  await dedupCol.createIndex(
    { deviceUuid: 1, moduleId: 1, generatedAt: 1 },
    { unique: true, name: 'uq_device_module_generated_at' }
  );
  await dedupCol.createIndex(
    { createdAt: 1 },
    { expireAfterSeconds: 2592000, name: 'ttl_dedup_30d' }
  );

  logger.info('Connected to MongoDB raw telemetry store');
  return db;
}

export function getRawEventsCollection(): Collection<RawEventDocument> {
  if (!db) throw new Error('MongoDB is not connected');
  return db.collection<RawEventDocument>('raw_events');
}

export function getRawEventDedupCollection(): Collection<{
  deviceUuid: string;
  moduleId: number;
  generatedAt: Date;
  createdAt: Date;
}> {
  if (!db) throw new Error('MongoDB is not connected');
  return db.collection('raw_event_dedup');
}

export async function disconnectMongo(): Promise<void> {
  if (client) {
    await client.close();
    client = null;
    db = null;
  }
}
