"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.connectMongo = connectMongo;
exports.getRawEventsCollection = getRawEventsCollection;
exports.getRawEventDedupCollection = getRawEventDedupCollection;
exports.disconnectMongo = disconnectMongo;
const mongodb_1 = require("mongodb");
const env_1 = require("../config/env");
const logger_1 = require("../common/logger");
let client = null;
let db = null;
async function connectMongo() {
    if (db)
        return db;
    client = new mongodb_1.MongoClient(env_1.env.MONGODB_URI, {
        maxPoolSize: 50,
        minPoolSize: 5,
    });
    await client.connect();
    db = client.db(env_1.env.MONGODB_DB_NAME);
    const collections = await db.listCollections({ name: 'raw_events' }).toArray();
    if (collections.length === 0) {
        await db.createCollection('raw_events', {
            timeseries: {
                timeField: 'generatedAt',
                metaField: 'meta',
                granularity: 'seconds',
            },
        });
        logger_1.logger.info('Created MongoDB Time-Series collection: raw_events');
    }
    const rawCol = db.collection('raw_events');
    await rawCol.createIndex({ 'meta.deviceUuid': 1, 'meta.moduleId': 1, generatedAt: -1 });
    await rawCol.createIndex({ 'meta.parentUuid': 1, generatedAt: -1 });
    await rawCol.createIndex({ 'meta.locationId': 1, generatedAt: -1 });
    const dedupCol = db.collection('raw_event_dedup');
    await dedupCol.createIndex({ deviceUuid: 1, moduleId: 1, generatedAt: 1 }, { unique: true, name: 'uq_device_module_generated_at' });
    await dedupCol.createIndex({ createdAt: 1 }, { expireAfterSeconds: 2592000, name: 'ttl_dedup_30d' });
    logger_1.logger.info('Connected to MongoDB raw telemetry store');
    return db;
}
function getRawEventsCollection() {
    if (!db)
        throw new Error('MongoDB is not connected');
    return db.collection('raw_events');
}
function getRawEventDedupCollection() {
    if (!db)
        throw new Error('MongoDB is not connected');
    return db.collection('raw_event_dedup');
}
async function disconnectMongo() {
    if (client) {
        await client.close();
        client = null;
        db = null;
    }
}
