import { Server as HttpServer } from 'http';
import { WebSocket, WebSocketServer } from 'ws';
import { logger } from '../common/logger';

export interface WsEventPayload {
  type:
    | 'CLUSTER_STATUS'
    | 'RAW_EVENT'
    | 'HEALTH_UPDATE'
    | 'COMMAND_ACK'
    | 'MODBUS_SCAN_FRAME'
    | 'OTA_PROGRESS'
    | 'ALARM';
  clusterUuid?: string;
  deviceUuid?: string;
  tenantId?: string;
  data: unknown;
  timestamp: string;
}

class RealtimeWsHub {
  private wss: WebSocketServer | null = null;

  attach(server: HttpServer) {
    this.wss = new WebSocketServer({ server, path: '/ws' });

    this.wss.on('connection', (ws, req) => {
      logger.debug({ ip: req.socket.remoteAddress }, 'WebSocket client connected');
      ws.send(
        JSON.stringify({
          type: 'CONNECTED',
          timestamp: new Date().toISOString(),
        })
      );

      ws.on('error', (err) => {
        logger.warn({ err }, 'WebSocket client error');
      });
    });

    logger.info('WebSocket server attached at /ws');
  }

  broadcast(event: Omit<WsEventPayload, 'timestamp'>) {
    if (!this.wss) return;
    const message = JSON.stringify({
      ...event,
      timestamp: new Date().toISOString(),
    });
    for (const client of this.wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(message);
      }
    }
  }

  getClientCount(): number {
    return this.wss ? this.wss.clients.size : 0;
  }
}

export const wsHub = new RealtimeWsHub();
