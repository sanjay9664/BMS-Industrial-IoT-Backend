# SochIoT BMS Platform — Master Implementation Checklist (Verified Build)

## Milestone 1: Core Pipeline & Backend Infrastructure
- [x] Standalone backend config (`package.json`, `.env.example`, `docker-compose.yml`, `docker-compose.local.yml`, `README.md`)
- [x] Infrastructure configs (`infrastructure/nginx/nginx.conf`, `infrastructure/emqx/acl.conf`, `infrastructure/docker/mongo-init.js`, `infrastructure/docker/backend.Dockerfile`)
- [x] Shared domain module (`src/shared`): types, constants, Zod schemas, safe math expression parser, event field decoder, pin validator
- [x] Backend core: Express + TypeScript, Pino structured logging with secret redaction, OpenAPI/Swagger (`/api/docs`), Helmet, CORS, Rate Limiting, WebSocket server (`/ws`)
- [x] Auth & Location adapters (`IAuthAdapter`, `ILocationAdapter`) with tenant isolation & audit logging
- [x] Prisma schema (`backend/prisma/schema.prisma`) & seed (`backend/prisma/seed.ts`)
- [x] MongoDB 7 Time-Series `raw_events` setup & `raw_event_dedup` deduplication service
- [x] Redis Streams & caching client
- [x] Identity Controller (IC) MQTT subscriber (`ICR/CLUSTER`, `ICR/DEVICE`, `hardware/status`, `device/ack`)
- [x] Live Ingestion Worker (`stream:raw_events` -> batch `insertMany` up to 500)
- [x] Core REST APIs (`/api/v1`)

## Milestone 2: Hardware Abstraction, Template Builder & Resync Engine
- [x] Screen 10: Hardware Model & Pin Mapping Studio (`/hardware-models`, `/hardware-models/:id`) with Master Matrix, 6 Peripheral Bus Sub-Tabs, Pin Validator, CSV Import/Export, `hw_pinmap` JSON preview
- [x] Screen 2: Cluster Onboarding & Settings (`/clusters`, `/clusters/:uuid/settings`) + Sticky Cluster Workspace Header + Pin Map Preview Drawer
- [x] Screen 3: Sub-Device Management (`/clusters/:uuid/devices`) with 3 onboarding cards, conditional protocol addressing, 3rd-party MQTT ACL creds & Test Payload Simulator
- [x] Screen 4: Device Template & Module Builder (`/templates`, `/templates/:id`) 3-panel layout + Bulk CSV Import
- [x] Screen 5: Event Field Configuration Slide-Over Drawer (6 groups, Boolean master override, IEEE-754 float lock, Bit Section split validator, Safe math tester, Command control)
- [x] Resync Engine (`settings_version`, `pinmap_version`, `resync_required` gate, ordered MQTT publish, `device/ack` clearance)

## Milestone 3: Protocols, Fleet Operations & Rules
- [x] Screen 1: Fleet Overview Dashboard (`/dashboard`) with live KPIs, server mode badge, bridge state, filters, Recharts distributions, activity, alarms & health
- [x] Screen 11: Modbus RTU Communication (`/clusters/:uuid/comms/modbus-rtu`) + Serial framing + Slave registry + Live Bus Scanner & Frame Monitor Drawer
- [x] Screen 12: Modbus TCP Communication (`/clusters/:uuid/comms/modbus-tcp`) + Targets + TCP-to-RTU Bridge + Test Register Read + Socket Health
- [x] Screen 6: Local Rule Engine Builder (`/clusters/:uuid/rules`) with nested 1-level AND/OR groups, Hardware Model I/O tags, Modbus & RTC schedules
- [x] Screen 7: Device Health & Remote Command Console (`/clusters/:uuid/health`) with 35KB DRAM warning, SD stats, live command controls, command audit table
- [x] Screen 8: OTA Firmware Management (`/ota`) with `.bin` upload, SHA-256, multi-model compatibility, canary batch rollout, progress/retry
- [x] Screen 9: Raw Event Explorer & Bulk Dump Monitor (`/events`) with Decoded vs Raw JSON toggle, deep links, server pagination, CSV/XLSX export
- [x] SD Card Bulk Dump Worker (`stream:bulk_events`, CRC32 validation, deduplication, `bulk-ack`)
- [x] Third-Party Adapter Worker (`stream:third_party`, JSONPath/Key/Hex/CSV, EMQX ACL credentials)

## Milestone 4: Advanced Protocols, Hybrid Deployment & Scale
- [x] Screen 13: BACnet Communication (`/clusters/:uuid/comms/bacnet`) — BACnet/IP & MS/TP, BBMD, APDU, Who-Is/I-Am Discovery, Object Browser, COV/Poll, Priority 1–16
- [x] Screen 14: OPC UA Communication (`/clusters/:uuid/comms/opcua`) — Security Policies/Modes, X.509 Certs & Trust Store (no auto-trust), Node Browser, Subscriptions & Deadband, Quality Diagnostics
- [x] Multi-Protocol Edge Collector Worker (`backend/src/workers/protocol-collectors/collectorWorker.ts`)
- [x] Local On-Premise Offline-First Deployment Package (`docker-compose.local.yml`, `infrastructure/scripts/install-local-server.sh`) + EMQX Cloud Bridge + WireGuard/Cloudflare Tunnel profiles
- [x] Customer/Operator BMS Monitoring Extension documentation (`docs/architecture/EXTERNAL_INTEGRATIONS.md`)
- [x] 10k–50k simulated device load test script (`infrastructure/scripts/load-test-50k.mjs`)
- [x] Complete documentation suite with Mermaid diagrams (`docs/`)
