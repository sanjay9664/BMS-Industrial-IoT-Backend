// MongoDB 7 Initialization Script: Strictly Raw Telemetry Events Time-Series Collection
const dbName = process.env.MONGO_INITDB_DATABASE || 'sochiot_events';
const targetDb = db.getSiblingDB(dbName);

const existingCollections = targetDb.getCollectionNames();
if (!existingCollections.includes('raw_events')) {
  targetDb.createCollection('raw_events', {
    timeseries: {
      timeField: 'generatedAt',
      metaField: 'meta',
      granularity: 'seconds'
    }
  });
}

targetDb.raw_events.createIndex({ 'meta.deviceUuid': 1, 'meta.moduleId': 1, generatedAt: -1 });
targetDb.raw_events.createIndex({ 'meta.parentUuid': 1, generatedAt: -1 });
targetDb.raw_events.createIndex({ 'meta.locationId': 1, generatedAt: -1 });

// Deduplication guard collection for SD_BULK and replay protection
if (!existingCollections.includes('raw_event_dedup')) {
  targetDb.createCollection('raw_event_dedup');
}
targetDb.raw_event_dedup.createIndex(
  { deviceUuid: 1, moduleId: 1, generatedAt: 1 },
  { unique: true, name: 'uq_device_module_generated_at' }
);
// TTL index to expire dedup keys after 30 days so storage stays bounded
targetDb.raw_event_dedup.createIndex(
  { createdAt: 1 },
  { expireAfterSeconds: 2592000, name: 'ttl_dedup_30d' }
);
