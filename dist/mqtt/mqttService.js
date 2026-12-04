"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.mqttService = void 0;
const mqtt_1 = __importDefault(require("mqtt"));
const env_1 = require("../config/env");
const logger_1 = require("../common/logger");
const redis_1 = require("../database/redis");
const ic_service_1 = require("../modules/provisioning/ic.service");
const resync_service_1 = require("../modules/synchronization/resync.service");
const wsServer_1 = require("../websocket/wsServer");
class MqttService {
    client = null;
    connected = false;
    activeConnectionsCount = 0;
    connect() {
        if (this.client)
            return;
        const clientId = `${env_1.env.MQTT_CLIENT_ID_PREFIX}-${process.pid}`;
        this.client = mqtt_1.default.connect(env_1.env.MQTT_BROKER_URL, {
            clientId,
            username: env_1.env.MQTT_USERNAME || undefined,
            password: env_1.env.MQTT_PASSWORD || undefined,
            clean: false,
            reconnectPeriod: 3000,
            connectTimeout: 10000,
        });
        this.client.on('connect', () => {
            this.connected = true;
            logger_1.logger.info({ broker: env_1.env.MQTT_BROKER_URL }, 'Connected to EMQX MQTT broker');
            const topics = [
                'ICR/CLUSTER',
                'ICR/DEVICE',
                'hardware/status',
                'device/ack',
                'device/health',
                'event/logging',
                'event/bulk',
                'ext/+/+/up',
                '+/device/scan',
            ];
            this.client?.subscribe(topics, { qos: 1 }, (err) => {
                if (err)
                    logger_1.logger.error({ err }, 'Failed to subscribe to MQTT topics');
                else
                    logger_1.logger.info({ topics }, 'Subscribed to core MQTT topics');
            });
        });
        this.client.on('reconnect', () => {
            logger_1.logger.warn('Reconnecting to EMQX MQTT broker...');
        });
        this.client.on('close', () => {
            this.connected = false;
        });
        this.client.on('error', (err) => {
            logger_1.logger.error({ err }, 'MQTT client error');
        });
        this.client.on('message', async (topic, payloadBuffer) => {
            const payloadStr = payloadBuffer.toString('utf8');
            try {
                await this.routeMessage(topic, payloadStr);
            }
            catch (err) {
                logger_1.logger.error({ err, topic }, 'Error routing incoming MQTT message');
            }
        });
    }
    async routeMessage(topic, payloadStr) {
        // Route telemetry streams into Redis Streams (fallback/parity with EMQX Rules)
        if (topic === 'event/logging') {
            await redis_1.redis.xadd(redis_1.REDIS_STREAMS.RAW_EVENTS, '*', 'payload', payloadStr, 'topic', topic);
            return;
        }
        if (topic === 'event/bulk') {
            await redis_1.redis.xadd(redis_1.REDIS_STREAMS.BULK_EVENTS, '*', 'payload', payloadStr, 'topic', topic);
            return;
        }
        if (topic.startsWith('ext/') && topic.endsWith('/up')) {
            await redis_1.redis.xadd(redis_1.REDIS_STREAMS.THIRD_PARTY, '*', 'payload', payloadStr, 'topic', topic);
            return;
        }
        let json;
        try {
            json = JSON.parse(payloadStr);
        }
        catch {
            logger_1.logger.warn({ topic }, 'Non-JSON MQTT payload received on control topic');
            return;
        }
        if (topic === 'ICR/CLUSTER') {
            await ic_service_1.icService.handleClusterLink(json);
        }
        else if (topic === 'ICR/DEVICE') {
            await ic_service_1.icService.handleDeviceLink(json);
        }
        else if (topic === 'hardware/status' || topic === 'device/health') {
            await ic_service_1.icService.handleHardwareStatus(json);
        }
        else if (topic === 'device/ack') {
            await resync_service_1.resyncService.handleDeviceAck(json);
        }
        else if (topic.endsWith('/device/scan')) {
            const clusterUuid = topic.split('/')[0];
            wsServer_1.wsHub.broadcast({
                type: 'MODBUS_SCAN_FRAME',
                clusterUuid,
                data: json,
            });
        }
    }
    publish(topic, payload, qos = 1) {
        return new Promise((resolve, reject) => {
            const body = typeof payload === 'string' ? payload : JSON.stringify(payload);
            if (!this.client || !this.connected) {
                logger_1.logger.warn({ topic }, 'MQTT not connected; publish queued/skipped');
                resolve();
                return;
            }
            this.client.publish(topic, body, { qos }, (err) => {
                if (err)
                    reject(err);
                else
                    resolve();
            });
        });
    }
    isConnected() {
        return this.connected;
    }
    setActiveConnectionsCount(count) {
        this.activeConnectionsCount = count;
    }
    getActiveConnectionsCount() {
        return this.activeConnectionsCount;
    }
    async disconnect() {
        if (this.client) {
            await new Promise((resolve) => {
                this.client?.end(false, {}, () => resolve());
            });
            this.client = null;
            this.connected = false;
        }
    }
}
exports.mqttService = new MqttService();
