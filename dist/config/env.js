"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.env = void 0;
const dotenv_1 = __importDefault(require("dotenv"));
const path_1 = __importDefault(require("path"));
dotenv_1.default.config({ path: path_1.default.resolve(process.cwd(), '.env') });
dotenv_1.default.config({ path: path_1.default.resolve(process.cwd(), '../.env') });
exports.env = {
    NODE_ENV: process.env.NODE_ENV || 'development',
    SERVER_MODE: (process.env.SERVER_MODE || 'CLOUD_HOSTED'),
    BACKEND_PORT: Number(process.env.BACKEND_PORT || 4000),
    BACKEND_HOST: process.env.BACKEND_HOST || '0.0.0.0',
    CORS_ORIGIN: process.env.CORS_ORIGIN || 'http://localhost:3000',
    LOG_LEVEL: process.env.LOG_LEVEL || 'info',
    DATABASE_URL: process.env.DATABASE_URL || 'postgresql://sochiot:change_me_postgres_password@localhost:5432/sochiot_bms?schema=public',
    MONGODB_URI: process.env.MONGODB_URI || 'mongodb://sochiot:change_me_mongo_password@localhost:27017/sochiot_events?authSource=admin',
    MONGODB_DB_NAME: process.env.MONGODB_DB_NAME || 'sochiot_events',
    REDIS_URL: process.env.REDIS_URL || 'redis://localhost:6379',
    MQTT_BROKER_URL: process.env.MQTT_BROKER_URL || 'mqtt://localhost:1883',
    MQTT_USERNAME: process.env.MQTT_USERNAME || 'sochiot_backend',
    MQTT_PASSWORD: process.env.MQTT_PASSWORD || 'change_me_mqtt_password',
    MQTT_CLIENT_ID_PREFIX: process.env.MQTT_CLIENT_ID_PREFIX || 'sochiot-core',
    CLOUD_BRIDGE_ENABLED: process.env.CLOUD_BRIDGE_ENABLED === 'true',
    CLOUD_BRIDGE_HOST: process.env.CLOUD_BRIDGE_HOST || 'bms.sochiot.com',
    CLOUD_BRIDGE_PORT: Number(process.env.CLOUD_BRIDGE_PORT || 8883),
    JWT_SECRET: process.env.JWT_SECRET || 'dev_only_fallback_secret_change_in_prod_32chars',
    JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '12h',
    ENCRYPTION_KEY_HEX: process.env.ENCRYPTION_KEY_HEX ||
        '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    AUTH_ADAPTER_MODE: (process.env.AUTH_ADAPTER_MODE || 'local'),
    EXTERNAL_AUTH_API_URL: process.env.EXTERNAL_AUTH_API_URL || '',
    EXTERNAL_AUTH_API_KEY: process.env.EXTERNAL_AUTH_API_KEY || '',
    LOCATION_ADAPTER_MODE: (process.env.LOCATION_ADAPTER_MODE || 'local'),
    EXTERNAL_LOCATION_API_URL: process.env.EXTERNAL_LOCATION_API_URL || '',
    EXTERNAL_LOCATION_API_KEY: process.env.EXTERNAL_LOCATION_API_KEY || '',
    OTA_STORAGE_DIR: path_1.default.resolve(process.cwd(), process.env.OTA_STORAGE_DIR || './storage/ota'),
    OTA_PUBLIC_BASE_URL: process.env.OTA_PUBLIC_BASE_URL || 'http://localhost:4000/ota-files',
    CERTS_STORAGE_DIR: path_1.default.resolve(process.cwd(), process.env.CERTS_STORAGE_DIR || './storage/certs'),
    PROTOCOL_SIMULATOR_ENABLED: process.env.PROTOCOL_SIMULATOR_ENABLED !== 'false',
    BACNET_UDP_PORT: Number(process.env.BACNET_UDP_PORT || 47808),
};
