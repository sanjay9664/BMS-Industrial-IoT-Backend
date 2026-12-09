# Deployment, Protocol Configuration, Testing & Troubleshooting Guide

## 1. Cloud Hosting Mode (`bms.sochiot.com`)
Recommended starting spec: **8 vCPU, 32 GB RAM, 500 GB NVMe SSD, Ubuntu 24.04 LTS**.
1. Configure `.env` from `.env.example` with `SERVER_MODE=CLOUD_HOSTED` and strong secrets.
2. Place TLS certificates in `infrastructure/nginx/certs/`.
3. Run:
   ```bash
   docker compose up -d --build
   docker compose exec backend npx prisma db push
   docker compose exec backend npm run prisma:seed
   ```

## 2. Local On-Premise Offline-First Mode
Recommended starting spec: **4 vCPU, 16 GB RAM, 250 GB NVMe SSD**.
All local ingestion, MongoDB `raw_events`, rules, Modbus TCP, BACnet/IP, and OPC UA collectors run 100% offline. When internet is present, EMQX MQTT Bridge (`docker-compose.local.yml`) forwards events to `bms.sochiot.com:8883`, and optional `cloudflared` or `wireguard` profiles provide remote access:
```bash
bash infrastructure/scripts/install-local-server.sh
# Optional Cloudflare Tunnel:
docker compose -f docker-compose.yml -f docker-compose.local.yml --profile tunnel up -d
```

## 3. Environment Variables Reference
See `.env.example` for all supported variables (`SERVER_MODE`, `DATABASE_URL`, `MONGODB_URI`, `REDIS_URL`, `MQTT_BROKER_URL`, `CLOUD_BRIDGE_ENABLED`, `JWT_SECRET`, `ENCRYPTION_KEY_HEX`, `AUTH_ADAPTER_MODE`, `LOCATION_ADAPTER_MODE`, `PROTOCOL_SIMULATOR_ENABLED`).

## 4. Protocol Configuration Quick Reference
- **Modbus RTU**: Enable in Cluster Settings -> configure UART RX/TX/DE-RE via Hardware Model -> tune Baud/Timeout/Coalescing in `Communications -> Modbus RTU`.
- **Modbus TCP**: Configure Edge or Local Server collector, add targets, optionally enable TCP-to-RTU Bridge on port 502 with CIDR whitelist.
- **BACnet**: Choose `BACnet/IP` (UDP 47808 + optional BBMD) or `BACnet MS/TP`, run `Who-Is` discovery, inspect objects, configure Poll vs COV and Write Priority (1–16).
- **OPC UA**: Configure endpoint + Security Policy (`Basic256Sha256`), explicitly approve server certificate thumbprint via **Trust Server Cert**, browse Address Space, configure Monitored Items.

## 5. Testing & 50k Load Simulation
- Run all unit/integration tests: `npm test`
- Run 10k–50k simulated device stream load test:
  ```bash
  LOAD_DEVICES=50000 node infrastructure/scripts/load-test-50k.mjs
  ```

## 6. Troubleshooting
- **Gateway stuck in `Pending` sync**: Verify gateway publishes `device/ack` with `msgType: "config-ack"` and matching `settingsVersion` / `pinMapVersion`.
- **Internal DRAM Warning (< 35 KB)**: Reduce active Modbus poll blocks or enable register coalescing in Screen 11.
- **OPC UA Browse Blocked (`OPCUA_CERT_UNTRUSTED`)**: Inspect the server certificate thumbprint in Screen 14 and explicitly click **Trust Server Cert**.
