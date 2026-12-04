"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.wsHub = void 0;
const ws_1 = require("ws");
const logger_1 = require("../common/logger");
class RealtimeWsHub {
    wss = null;
    attach(server) {
        this.wss = new ws_1.WebSocketServer({ server, path: '/ws' });
        this.wss.on('connection', (ws, req) => {
            logger_1.logger.debug({ ip: req.socket.remoteAddress }, 'WebSocket client connected');
            ws.send(JSON.stringify({
                type: 'CONNECTED',
                timestamp: new Date().toISOString(),
            }));
            ws.on('error', (err) => {
                logger_1.logger.warn({ err }, 'WebSocket client error');
            });
        });
        logger_1.logger.info('WebSocket server attached at /ws');
    }
    broadcast(event) {
        if (!this.wss)
            return;
        const message = JSON.stringify({
            ...event,
            timestamp: new Date().toISOString(),
        });
        for (const client of this.wss.clients) {
            if (client.readyState === ws_1.WebSocket.OPEN) {
                client.send(message);
            }
        }
    }
    getClientCount() {
        return this.wss ? this.wss.clients.size : 0;
    }
}
exports.wsHub = new RealtimeWsHub();
