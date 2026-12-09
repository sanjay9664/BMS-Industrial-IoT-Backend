import http from 'http';
import { createApp } from './app';
import { env } from './config/env';
import { logger } from './common/logger';
import { connectMongo, disconnectMongo } from './database/mongo';
import { prisma } from './database/prisma';
import { redis } from './database/redis';
import { wsHub } from './websocket/wsServer';
import { mqttService } from './mqtt/mqttService';
import { startLiveIngestionWorker, stopLiveIngestionWorker } from './workers/ingestion/liveWorker';
import { startBulkEventsWorker, stopBulkEventsWorker } from './workers/bulk-events/bulkWorker';
import { startThirdPartyWorker, stopThirdPartyWorker } from './workers/third-party/thirdPartyWorker';
import {
  startProtocolCollectors,
  stopProtocolCollectors,
} from './workers/protocol-collectors/collectorWorker';

async function bootstrap() {
  const app = createApp();
  const server = http.createServer(app);

  wsHub.attach(server);

  await prisma.$connect();
  logger.info('Connected to PostgreSQL via Prisma');

  try {
    await connectMongo();
  } catch (err) {
    logger.warn({ err }, 'MongoDB initial connection failed; telemetry routes require MongoDB');
  }

  mqttService.connect();

  // Start Redis Stream Ingestion & Protocol Workers
  void startLiveIngestionWorker().catch((err) => logger.warn({ err }, 'Live worker skipped'));
  void startBulkEventsWorker().catch((err) => logger.warn({ err }, 'Bulk worker skipped'));
  void startThirdPartyWorker().catch((err) => logger.warn({ err }, '3rd-party worker skipped'));
  startProtocolCollectors();

  const onListen = () => {
    logger.info(
      { port: env.BACKEND_PORT, host: env.BACKEND_HOST, serverMode: env.SERVER_MODE },
      'SochIoT BMS Backend Server listening'
    );
  };

  // Use dual-stack binding when host is wildcard '0.0.0.0' so IPv6 localhost (::1) on Windows also resolves immediately
  if (!env.BACKEND_HOST || env.BACKEND_HOST === '0.0.0.0') {
    server.listen(env.BACKEND_PORT, onListen);
  } else {
    server.listen(env.BACKEND_PORT, env.BACKEND_HOST, onListen);
  }

  const shutdown = async () => {
    logger.info('Graceful shutdown initiated...');
    stopLiveIngestionWorker();
    stopBulkEventsWorker();
    stopThirdPartyWorker();
    stopProtocolCollectors();
    await mqttService.disconnect();
    await disconnectMongo();
    await prisma.$disconnect();
    redis.disconnect();
    server.close(() => process.exit(0));
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((err) => {
  logger.error({ err }, 'Fatal backend startup failure');
  process.exit(1);
});
