"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createApp = createApp;
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const helmet_1 = __importDefault(require("helmet"));
const express_rate_limit_1 = __importDefault(require("express-rate-limit"));
const pino_http_1 = __importDefault(require("pino-http"));
const swagger_ui_express_1 = __importDefault(require("swagger-ui-express"));
const env_1 = require("./config/env");
const logger_1 = require("./common/logger");
const errors_1 = require("./common/errors");
const openapi_1 = require("./common/openapi");
const auth_middleware_1 = require("./middleware/auth.middleware");
const auth_routes_1 = require("./modules/auth/auth.routes");
const location_routes_1 = require("./modules/locations/location.routes");
const hardwareModel_routes_1 = require("./modules/hardware-models/hardwareModel.routes");
const cluster_routes_1 = require("./modules/clusters/cluster.routes");
const cluster_service_1 = require("./modules/clusters/cluster.service");
const device_routes_1 = require("./modules/devices/device.routes");
const template_routes_1 = require("./modules/templates/template.routes");
const comms_routes_1 = require("./modules/communication/comms.routes");
const rules_routes_1 = require("./modules/rules/rules.routes");
const commands_routes_1 = require("./modules/commands/commands.routes");
const health_routes_1 = require("./modules/health/health.routes");
const events_routes_1 = require("./modules/events/events.routes");
const ota_routes_1 = require("./modules/ota/ota.routes");
function createApp() {
    const app = (0, express_1.default)();
    const allowedOrigins = env_1.env.CORS_ORIGIN.split(',')
        .map((o) => o.trim())
        .filter(Boolean);
    app.use((0, helmet_1.default)({
        crossOriginResourcePolicy: { policy: 'cross-origin' },
    }));
    app.use((0, cors_1.default)({
        origin: (origin, callback) => {
            if (!origin)
                return callback(null, true);
            if (allowedOrigins.includes(origin) ||
                /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(origin)) {
                return callback(null, true);
            }
            return callback(new Error(`Origin ${origin} not allowed by CORS`));
        },
        credentials: true,
    }));
    app.use(express_1.default.json({ limit: '5mb' }));
    app.use((0, pino_http_1.default)({ logger: logger_1.logger }));
    app.use('/api', (0, express_rate_limit_1.default)({
        windowMs: 60 * 1000,
        max: 600,
        standardHeaders: true,
        legacyHeaders: false,
    }));
    // Healthcheck
    app.get('/healthz', (_req, res) => {
        res.json({ ok: true, serverMode: env_1.env.SERVER_MODE, timestamp: new Date().toISOString() });
    });
    // Static OTA firmware downloads
    app.use('/ota-files', express_1.default.static(env_1.env.OTA_STORAGE_DIR));
    // OpenAPI / Swagger Docs
    app.use('/api/docs', swagger_ui_express_1.default.serve, swagger_ui_express_1.default.setup(openapi_1.openApiSpec));
    // API v1 Routes
    const v1 = express_1.default.Router();
    v1.use('/auth', auth_routes_1.authRouter);
    v1.use('/locations', location_routes_1.locationRouter);
    v1.get('/dashboard/overview', auth_middleware_1.requireAuth, async (req, res, next) => {
        try {
            const data = await cluster_service_1.clusterService.getDashboardOverview(req.auth.tenantId, {
                locationId: req.query.locationId,
                hardwareModelId: req.query.hardwareModelId,
                protocol: req.query.protocol,
                status: req.query.status,
                syncState: req.query.syncState,
            });
            res.json({ success: true, data });
        }
        catch (err) {
            next(err);
        }
    });
    v1.use('/hardware-models', hardwareModel_routes_1.hardwareModelRouter);
    v1.use('/clusters', cluster_routes_1.clusterRouter);
    v1.use('/clusters/:uuid/devices', device_routes_1.clusterDeviceRouter);
    v1.use('/clusters/:uuid/comms', comms_routes_1.clusterCommsRouter);
    v1.use('/clusters/:uuid/rules', rules_routes_1.clusterRulesRouter);
    v1.use('/clusters/:uuid/health', health_routes_1.clusterHealthRouter);
    v1.use('/comms', comms_routes_1.globalCommsRouter);
    v1.use('/devices', device_routes_1.deviceRouter);
    v1.use('/templates', template_routes_1.templateRouter);
    v1.use('/modules', template_routes_1.moduleRouter);
    v1.use('/fields', template_routes_1.fieldRouter);
    v1.use('/ota', ota_routes_1.otaRouter);
    v1.use('/', commands_routes_1.commandRouter);
    v1.use('/', events_routes_1.eventsRouter);
    app.use('/api/v1', v1);
    app.use(errors_1.errorMiddleware);
    return app;
}
