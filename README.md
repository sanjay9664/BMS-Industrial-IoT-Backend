# BMS-Industrial-IoT-Backend

Enterprise-grade, self-hosted **SochIoT Building Management System (BMS) & Industrial IoT Platform v2.0** backend supporting unified ESP32 CDI/FHD gateways (dynamic GPIO/I2C/PCF/ADS/RS485/SPI pin mapping), Modbus RTU, Modbus TCP, BACnet/IP, BACnet MS/TP, OPC UA, and Third-Party MQTT hardware across both **Cloud Hosted Mode** and **Local On-Premise Offline-First Mode**.

## Architecture Highlights
- **Backend**: Modular Node.js + Express + TypeScript + Prisma + MongoDB 7 + Redis 7 + EMQX 5.
- **Storage Separation**:
  - **PostgreSQL 16**: All structured entities (Clusters, Devices, Templates, Hardware Models, Pin Maps, Protocol Profiles, Rules, Commands, Health, OTA).
  - **MongoDB 7**: Strictly immutable `raw_events` Time-Series collection with read-time decoding.
  - **Redis 7**: Ingestion streams (`stream:raw_events`, `stream:bulk_events`, `stream:third_party`), online presence, template/pinmap caches, resync states.

## Quick Start (Development)
1. Copy `.env.example` to `.env`.
2. Start PostgreSQL, MongoDB, Redis, and EMQX:
   ```bash
   docker compose up -d postgres mongodb redis emqx
   ```
3. Install dependencies, push Prisma schema, and seed reference data:
   ```bash
   npm install
   npx prisma db push
   npm run prisma:seed
   ```
4. Run Backend (and tests):
   ```bash
   npm run dev
   npm test
   npm run build
   ```
   Or run the full stack via `./start-sochiot.ps1`.
   Default development seed credentials: `admin@sochiot.com` / `SochIoT@2026!`.

## Documentation Index
- [System Architecture](docs/architecture/SYSTEM_ARCHITECTURE.md)
- [External Integrations & Customer Portal Extension](docs/architecture/EXTERNAL_INTEGRATIONS.md)
- [Implementation Checklist](docs/architecture/IMPLEMENTATION_CHECKLIST.md)
- [Database Schema](docs/database/DATABASE_SCHEMA.md)
- [REST API Documentation](docs/api/API_DOCUMENTATION.md)
- [MQTT Topics, Provisioning & Resync Flows](docs/workflows/MQTT_PROVISIONING_RESYNC.md)
- [Cloud, Local Server, Protocol & Testing Guide](docs/deployment/DEPLOYMENT_GUIDE.md)
