# SochIoT Independent BMS & Industrial IoT Platform — System Architecture & Audit Plan

## 1. Workspace Audit Findings
- **Workspace**: `d:\New-Bms-project` (greenfield monorepo initialization).
- **Runtime Environment**: Node.js `v24.18.0`, npm `11.16.0`, Docker `29.6.1`, Docker Compose `v5.3.0`, Git `2.55.0`.
- **Missing External Integration Dependencies (Adapter Pattern Applied)**:
  1. **External Auth Database (`tenant_id`, `user_id`)**: No existing Auth DB schema is present in the workspace. We implement `IAuthAdapter` (`backend/src/modules/auth/auth.adapter.ts`) supporting `AUTH_ADAPTER_MODE=local|external`, backed by local PostgreSQL tables (`tenants`, `users`, `audit_logs`) with JWT + RBAC out of the box, and a documented adapter contract for external Auth DB/API integration.
  2. **External Location Database (`location_id`)**: No existing Location DB schema is present in the workspace. We implement `ILocationAdapter` (`backend/src/modules/locations/location.adapter.ts`) supporting `LOCATION_ADAPTER_MODE=local|external`, backed by a local `locations` table and hierarchical site/building/floor metadata.
  3. **Physical Field Hardware**: No physical ESP32 CDI/FHD, RS485, BACnet, or OPC UA hardware is connected during development. Built-in protocol simulators and automated integration test suites verify all protocol stacks deterministically.

---

## 2. Backend Repository Architecture

```text
backend/                       # Independent Node.js + Express + TypeScript modular backend
├── prisma/                    # PostgreSQL 16 schema, migrations & seed
├── infrastructure/            # Dockerfiles, Nginx TLS/Proxy, EMQX ACL/Rules, Cloud & Local scripts
├── docs/                      # Architecture, DB, API, MQTT, Flows, Deployment, Testing, Troubleshooting
└── src/
    ├── shared/                # Shared TypeScript types, Zod schemas, constants, decoding engine
    ├── modules/               # auth, tenants, locations, clusters, devices, hardware-models,
    │                          # templates, event-fields, communication (rtu/tcp/bacnet/opcua),
    │                          # rules, commands, health, events, ota, provisioning, synchronization
    ├── workers/               # ingestion, bulk-events, third-party, protocol-collectors
    ├── mqtt/                  # EMQX client, Identity Controller, Command & Resync publisher
    ├── websocket/             # Live telemetry, health, command ACK, and scan frame WS server
    ├── database/              # Prisma client, MongoDB Time-Series client, Redis client
    ├── middleware/            # Auth, RBAC, tenant isolation, validation, rate limit, error, audit
    └── common/                # Safe expression engine, event decoder, pin validator, crypto, logger
```

---

## 3. Frontend Route Structure (Strictly 6 Top-Level Sidebar Entries)

1. **Dashboard** (`/dashboard`) — Screen 1: Fleet Overview & Server Mode Dashboard
2. **Clusters** (`/clusters`) — Cluster Registry Table + `+ New Cluster` Wizard
   - **Cluster Workspace** (`/clusters/:uuid/*`) — Sticky Header (Name, hwId, HW Model badge -> Pin Map Preview Drawer, Location, Online/Offline, Config & Pin Map Version/Sync Pills, `Push Pin Map & Config Now`)
     - `Settings` (`/clusters/:uuid/settings`) — Screen 2: Cluster Onboarding & Settings
     - `Communications` (`/clusters/:uuid/comms/*`) — Conditional Sub-Tabs (only shown when enabled in Settings):
       - `Modbus RTU` (`/clusters/:uuid/comms/modbus-rtu`) — Screen 11
       - `Modbus TCP` (`/clusters/:uuid/comms/modbus-tcp`) — Screen 12
       - `BACnet` (`/clusters/:uuid/comms/bacnet`) — Screen 13
       - `OPC UA` (`/clusters/:uuid/comms/opcua`) — Screen 14
     - `Sub-Devices` (`/clusters/:uuid/devices`) — Screen 3: Native, LAN/BMS & 3rd-Party MQTT Devices
     - `Local Rules` (`/clusters/:uuid/rules`) — Screen 6: Offline Rule Engine Builder
     - `Health & Control` (`/clusters/:uuid/health`) — Screen 7: Diagnostics, Live Commands & Audit
3. **Hardware Models** (`/hardware-models`, `/hardware-models/:id`) — Screen 10: Standalone Pin Mapping Studio
4. **Device Templates** (`/templates`, `/templates/:id`) — Screen 4: Template & Module Builder + Screen 5: Event Field Slide-Over Drawer
5. **OTA Firmware** (`/ota`) — Screen 8: Firmware Repository & Canary Rollouts
6. **Event Explorer** (`/events`) — Screen 9: Raw/Decoded Telemetry & Bulk Dump Monitor

---

## 4. Storage Separation & Database Plan

- **PostgreSQL 16 (Prisma ORM)**:
  - `tenants`, `users`, `locations` (adapter-managed references/local stores), `audit_logs`
  - `hardware_models`, `hardware_pin_mappings`, `hardware_i2c_expanders`
  - `clusters`, `cluster_comm_profiles`
  - `device_templates`, `template_modules`, `event_fields`, `bit_sections`
  - `devices`, `protocol_endpoint_mappings`, `third_party_credentials`, `third_party_mappings`
  - `local_rules`, `device_health_latest`, `device_health_history`, `device_commands`
  - `ota_releases`, `ota_deployments`, `ota_deployment_targets`, `protocol_diagnostics`
- **MongoDB 7 (Strictly Raw Telemetry Only)**:
  - Time-Series collection `raw_events` (`timeField: "generatedAt"`, `metaField: "meta"`, `granularity: "seconds"`).
  - Deduplication collection/index on `(deviceUuid, moduleId, generatedAt)` for `SD_BULK` and replay safety.
- **Redis**:
  - Streams: `stream:raw_events`, `stream:bulk_events`, `stream:third_party`
  - Hashes/Keys: online cluster/device presence, cached templates/modules/fields, cached hardware pin maps, `settings_version` & `pinmap_version` sync gate state.

---

## 5. MQTT & Identity Controller Architecture

- **EMQX Subscriptions**: `ICR/CLUSTER`, `ICR/DEVICE`, `hardware/status`, `device/ack`, plus EMQX Rules routing `event/logging` -> `stream:raw_events`, `event/bulk` -> `stream:bulk_events`, `ext/+/+/up` -> `stream:third_party`.
- **Downlink Topics**:
  - `IC/{hwId}`: Cluster/Device link responses
  - `{gatewayUuid}/cloud/settings`: Ordered sync payloads (`hw_pinmap`, `comm_config`, `config`, `setting`, `rules`)
  - `{gatewayUuid}/cloud/command`: Remote commands (`RESTART`, `UPDATE_TOPICS`, `TRIGGER_BULK_SYNC`, `RESYNC`, `WRITE_FIELD`, etc.)
  - `{gatewayUuid}/cloud/ota`: OTA firmware rollout notification + HTTPS `.bin` URL + SHA-256
  - `{gatewayUuid}/cloud/bulk-ack`: SD card bulk dump sequence acknowledgement
  - `{gatewayUuid}/cloud/scan`: Modbus RTU live bus scan request/frames
- **Resync Gate**: Edits increment `settings_version` (and `pinmap_version` when pins change) and mark `resync_required = TRUE`. Only cleared to `FALSE` upon verified `config-ack` on `device/ack`.
