import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import pinoHttp from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env';
import { logger } from './common/logger';
import { errorMiddleware } from './common/errors';
import { openApiSpec } from './common/openapi';
import { requireAuth } from './middleware/auth.middleware';
import { authRouter } from './modules/auth/auth.routes';
import { locationRouter } from './modules/locations/location.routes';
import { hardwareModelRouter } from './modules/hardware-models/hardwareModel.routes';
import { clusterRouter } from './modules/clusters/cluster.routes';
import { clusterService } from './modules/clusters/cluster.service';
import { clusterDeviceRouter, deviceRouter } from './modules/devices/device.routes';
import { fieldRouter, moduleRouter, templateRouter } from './modules/templates/template.routes';
import { clusterCommsRouter, globalCommsRouter } from './modules/communication/comms.routes';
import { clusterRulesRouter } from './modules/rules/rules.routes';
import { commandRouter } from './modules/commands/commands.routes';
import { clusterHealthRouter } from './modules/health/health.routes';
import { eventsRouter } from './modules/events/events.routes';
import { otaRouter } from './modules/ota/ota.routes';

export function createApp() {
  const app = express();

  const allowedOrigins = env.CORS_ORIGIN.split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (
          allowedOrigins.includes(origin) ||
          /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(origin)
        ) {
          return callback(null, true);
        }
        return callback(new Error(`Origin ${origin} not allowed by CORS`));
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: '5mb' }));
  app.use(pinoHttp({ logger }));

  app.use(
    '/api',
    rateLimit({
      windowMs: 60 * 1000,
      max: 600,
      standardHeaders: true,
      legacyHeaders: false,
    })
  );

  // Healthcheck
  app.get('/healthz', (_req, res) => {
    res.json({ ok: true, serverMode: env.SERVER_MODE, timestamp: new Date().toISOString() });
  });

  // Static OTA firmware downloads
  app.use('/ota-files', express.static(env.OTA_STORAGE_DIR));

  // OpenAPI / Swagger Docs
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));

  // API v1 Routes
  const v1 = express.Router();

  v1.use('/auth', authRouter);
  v1.use('/locations', locationRouter);

  v1.get('/dashboard/overview', requireAuth, async (req, res, next) => {
    try {
      const data = await clusterService.getDashboardOverview(req.auth!.tenantId, {
        locationId: req.query.locationId as string | undefined,
        hardwareModelId: req.query.hardwareModelId as string | undefined,
        protocol: req.query.protocol as string | undefined,
        status: req.query.status as string | undefined,
        syncState: req.query.syncState as string | undefined,
      });
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  });

  v1.use('/hardware-models', hardwareModelRouter);
  v1.use('/clusters', clusterRouter);
  v1.use('/clusters/:uuid/devices', clusterDeviceRouter);
  v1.use('/clusters/:uuid/comms', clusterCommsRouter);
  v1.use('/clusters/:uuid/rules', clusterRulesRouter);
  v1.use('/clusters/:uuid/health', clusterHealthRouter);

  v1.use('/comms', globalCommsRouter);
  v1.use('/devices', deviceRouter);
  v1.use('/templates', templateRouter);
  v1.use('/modules', moduleRouter);
  v1.use('/fields', fieldRouter);
  v1.use('/ota', otaRouter);
  v1.use('/', commandRouter);
  v1.use('/', eventsRouter);

  app.use('/api/v1', v1);

  app.use(errorMiddleware);
  return app;
}
