import mqtt, { MqttClient } from 'mqtt';
import { env } from '../config/env';
import { logger } from '../common/logger';
import { REDIS_STREAMS, redis } from '../database/redis';
import { icService } from '../modules/provisioning/ic.service';
import { resyncService } from '../modules/synchronization/resync.service';
import { wsHub } from '../websocket/wsServer';

class MqttService {
  private client: MqttClient | null = null;
  private connected = false;
  private activeConnectionsCount = 0;

  connect(): void {
    if (this.client) return;

    const clientId = `${env.MQTT_CLIENT_ID_PREFIX}-${process.pid}`;
    this.client = mqtt.connect(env.MQTT_BROKER_URL, {
      clientId,
      username: env.MQTT_USERNAME || undefined,
      password: env.MQTT_PASSWORD || undefined,
      clean: false,
      reconnectPeriod: 3000,
      connectTimeout: 10000,
    });

    this.client.on('connect', () => {
      this.connected = true;
      logger.info({ broker: env.MQTT_BROKER_URL }, 'Connected to EMQX MQTT broker');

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
        if (err) logger.error({ err }, 'Failed to subscribe to MQTT topics');
        else logger.info({ topics }, 'Subscribed to core MQTT topics');
      });
    });

    this.client.on('reconnect', () => {
      logger.warn('Reconnecting to EMQX MQTT broker...');
    });

    this.client.on('close', () => {
      this.connected = false;
    });

    this.client.on('error', (err) => {
      logger.error({ err }, 'MQTT client error');
    });

    this.client.on('message', async (topic, payloadBuffer) => {
      const payloadStr = payloadBuffer.toString('utf8');
      try {
        await this.routeMessage(topic, payloadStr);
      } catch (err) {
        logger.error({ err, topic }, 'Error routing incoming MQTT message');
      }
    });
  }

  private async routeMessage(topic: string, payloadStr: string) {
    // Route telemetry streams into Redis Streams (fallback/parity with EMQX Rules)
    if (topic === 'event/logging') {
      await redis.xadd(REDIS_STREAMS.RAW_EVENTS, '*', 'payload', payloadStr, 'topic', topic);
      return;
    }
    if (topic === 'event/bulk') {
      await redis.xadd(REDIS_STREAMS.BULK_EVENTS, '*', 'payload', payloadStr, 'topic', topic);
      return;
    }
    if (topic.startsWith('ext/') && topic.endsWith('/up')) {
      await redis.xadd(REDIS_STREAMS.THIRD_PARTY, '*', 'payload', payloadStr, 'topic', topic);
      return;
    }

    let json: any;
    try {
      json = JSON.parse(payloadStr);
    } catch {
      logger.warn({ topic }, 'Non-JSON MQTT payload received on control topic');
      return;
    }

    if (topic === 'ICR/CLUSTER') {
      await icService.handleClusterLink(json);
    } else if (topic === 'ICR/DEVICE') {
      await icService.handleDeviceLink(json);
    } else if (topic === 'hardware/status' || topic === 'device/health') {
      await icService.handleHardwareStatus(json);
    } else if (topic === 'device/ack') {
      await resyncService.handleDeviceAck(json);
    } else if (topic.endsWith('/device/scan')) {
      const clusterUuid = topic.split('/')[0];
      wsHub.broadcast({
        type: 'MODBUS_SCAN_FRAME',
        clusterUuid,
        data: json,
      });
    }
  }

  publish(topic: string, payload: unknown, qos: 0 | 1 | 2 = 1): Promise<void> {
    return new Promise((resolve, reject) => {
      const body = typeof payload === 'string' ? payload : JSON.stringify(payload);
      if (!this.client || !this.connected) {
        logger.warn({ topic }, 'MQTT not connected; publish queued/skipped');
        resolve();
        return;
      }
      this.client.publish(topic, body, { qos }, (err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  }

  isConnected(): boolean {
    return this.connected;
  }

  setActiveConnectionsCount(count: number) {
    this.activeConnectionsCount = count;
  }

  getActiveConnectionsCount(): number {
    return this.activeConnectionsCount;
  }

  async disconnect(): Promise<void> {
    if (this.client) {
      await new Promise<void>((resolve) => {
        this.client?.end(false, {}, () => resolve());
      });
      this.client = null;
      this.connected = false;
    }
  }
}

export const mqttService = new MqttService();
