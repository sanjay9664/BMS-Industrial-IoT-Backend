# Database Schema & Storage Separation Architecture

## Strict Storage Separation Mandate
1. **PostgreSQL 16 (Prisma ORM)**: Stores all structured configuration, hardware pinouts, clusters, devices, templates, rules, health snapshots, command audits, and OTA state.
2. **MongoDB 7 (`raw_events` Time-Series)**: Stores **only** immutable raw telemetry packets (`timeField: generatedAt`, `metaField: meta`, `granularity: seconds`). Zero config, pinout, or user documents exist in MongoDB.
3. **Redis 7**: Ingestion buffers (`stream:raw_events`, `stream:bulk_events`, `stream:third_party`), online presence sets, and version/template caches.

```mermaid
erDiagram
  TENANTS ||--o{ LOCATIONS : owns
  TENANTS ||--o{ CLUSTERS : owns
  TENANTS ||--o{ DEVICE_TEMPLATES : owns
  HARDWARE_MODELS ||--o{ HARDWARE_PIN_MAPPINGS : defines
  HARDWARE_MODELS ||--o{ HARDWARE_I2C_EXPANDERS : defines
  HARDWARE_MODELS ||--o{ CLUSTERS : binds
  LOCATIONS ||--o{ CLUSTERS : hosts
  CLUSTERS ||--o{ CLUSTER_COMM_PROFILES : configures
  CLUSTERS ||--o{ DEVICES : manages
  CLUSTERS ||--o{ LOCAL_RULES : executes
  CLUSTERS ||--o| DEVICE_HEALTH_LATEST : reports
  CLUSTERS ||--o{ DEVICE_COMMANDS : receives
  DEVICE_TEMPLATES ||--o{ TEMPLATE_MODULES : contains
  TEMPLATE_MODULES ||--o{ EVENT_FIELDS : defines
  EVENT_FIELDS ||--o{ BIT_SECTIONS : splits
  DEVICE_TEMPLATES ||--o{ DEVICES : blueprints
```

## MongoDB Indexes
- `{ "meta.deviceUuid": 1, "meta.moduleId": 1, "generatedAt": -1 }`
- `{ "meta.parentUuid": 1, "generatedAt": -1 }`
- `{ "meta.locationId": 1, "generatedAt": -1 }`
- Deduplication guard (`raw_event_dedup`): unique index on `(deviceUuid, moduleId, generatedAt)` with 30-day TTL.
