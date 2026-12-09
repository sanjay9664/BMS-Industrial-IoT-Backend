"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const http_1 = __importDefault(require("http"));
const app_1 = require("./app");
const env_1 = require("./config/env");
const logger_1 = require("./common/logger");
const mongo_1 = require("./database/mongo");
const prisma_1 = require("./database/prisma");
const redis_1 = require("./database/redis");
const wsServer_1 = require("./websocket/wsServer");
const mqttService_1 = require("./mqtt/mqttService");
const liveWorker_1 = require("./workers/ingestion/liveWorker");
const bulkWorker_1 = require("./workers/bulk-events/bulkWorker");
const thirdPartyWorker_1 = require("./workers/third-party/thirdPartyWorker");
const collectorWorker_1 = require("./workers/protocol-collectors/collectorWorker");
async function bootstrap() {
    const app = (0, app_1.createApp)();
    const server = http_1.default.createServer(app);
    wsServer_1.wsHub.attach(server);
    await prisma_1.prisma.$connect();
    logger_1.logger.info('Connected to PostgreSQL via Prisma');
    try {
        await (0, mongo_1.connectMongo)();
    }
    catch (err) {
        logger_1.logger.warn({ err }, 'MongoDB initial connection failed; telemetry routes require MongoDB');
    }
    mqttService_1.mqttService.connect();
    // Start Redis Stream Ingestion & Protocol Workers
    void (0, liveWorker_1.startLiveIngestionWorker)().catch((err) => logger_1.logger.warn({ err }, 'Live worker skipped'));
    void (0, bulkWorker_1.startBulkEventsWorker)().catch((err) => logger_1.logger.warn({ err }, 'Bulk worker skipped'));
    void (0, thirdPartyWorker_1.startThirdPartyWorker)().catch((err) => logger_1.logger.warn({ err }, '3rd-party worker skipped'));
    (0, collectorWorker_1.startProtocolCollectors)();
    const onListen = () => {
        logger_1.logger.info({ port: env_1.env.BACKEND_PORT, host: env_1.env.BACKEND_HOST, serverMode: env_1.env.SERVER_MODE }, 'SochIoT BMS Backend Server listening');
    };
    // Use dual-stack binding when host is wildcard '0.0.0.0' so IPv6 localhost (::1) on Windows also resolves immediately
    if (!env_1.env.BACKEND_HOST || env_1.env.BACKEND_HOST === '0.0.0.0') {
        server.listen(env_1.env.BACKEND_PORT, onListen);
    }
    else {
        server.listen(env_1.env.BACKEND_PORT, env_1.env.BACKEND_HOST, onListen);
    }
    const shutdown = async () => {
        logger_1.logger.info('Graceful shutdown initiated...');
        (0, liveWorker_1.stopLiveIngestionWorker)();
        (0, bulkWorker_1.stopBulkEventsWorker)();
        (0, thirdPartyWorker_1.stopThirdPartyWorker)();
        (0, collectorWorker_1.stopProtocolCollectors)();
        await mqttService_1.mqttService.disconnect();
        await (0, mongo_1.disconnectMongo)();
        await prisma_1.prisma.$disconnect();
        redis_1.redis.disconnect();
        server.close(() => process.exit(0));
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
}
bootstrap().catch((err) => {
    logger_1.logger.error({ err }, 'Fatal backend startup failure');
    process.exit(1);
});
