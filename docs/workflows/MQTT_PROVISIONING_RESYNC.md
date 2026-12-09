# MQTT Topics, Identity Controller Provisioning & Resync Flows

## 1. MQTT Topic Matrix

| Topic | Direction | Purpose |
|---|---|---|
| `ICR/CLUSTER` | Device → Server | Gateway boot link request (`hwId`, `settingsVersion`, `pinMapVersion`) |
| `ICR/DEVICE` | Device → Server | Sub-device link validation (`parentUuid`, `hwId`) |
| `IC/{hwId}` | Server → Device | Provisioning response (`gatewayUuid`, `hardwareModelId`, `resyncRequired`) |
| `{gatewayUuid}/cloud/settings` | Server → Device | Ordered sync: `hw_pinmap`, `comm_config`, `config`, `setting`, `rules` |
| `{gatewayUuid}/cloud/command` | Server → Device | Remote control, `RESTART`, `TRIGGER_SD_BULK_SYNC`, `modbus_rtu_scan` |
| `{gatewayUuid}/cloud/ota` | Server → Device | Signed `.bin` URL + SHA-256 + `deploymentId` |
| `{gatewayUuid}/cloud/bulk-ack` | Server → Device | SD card bulk sequence ACK (`batchId`, `seqEnd`, `status`) |
| `device/ack` | Device → Server | `config-ack`, `command-ack`, `ota-status` |
| `hardware/status`, `device/health` | Device → Server | LWT Online/Offline + RAM/DRAM/SD/RSSI/I2C health snapshots |
| `event/logging`, `event/bulk` | Device → Server | Live telemetry & CRC32-verified SD bulk dumps |
| `ext/{tenantId}/{deviceUuid}/up` | 3rd-Party → Server | Scoped ACL ingestion topic for third-party MQTT hardware |

## 2. Provisioning & Resync Sequence

```mermaid
sequenceDiagram
  participant GW as Unified ESP32 Gateway
  participant EMQX as EMQX Broker
  participant IC as Identity Controller & Resync Gate
  participant DB as PostgreSQL + Redis

  GW->>EMQX: Publish ICR/CLUSTER {hwId, settingsVersion, pinMapVersion}
  EMQX->>IC: Deliver
  IC->>DB: Lookup hwId & compare versions
  IC->>EMQX: Publish IC/{hwId} {gatewayUuid, resyncRequired}
  alt Version Mismatch OR resyncRequired == TRUE
    IC->>EMQX: Publish hw_pinmap -> {gatewayUuid}/cloud/settings
    IC->>EMQX: Publish comm_config -> {gatewayUuid}/cloud/settings
    IC->>EMQX: Publish config -> {gatewayUuid}/cloud/settings
    IC->>EMQX: Publish setting (per module) -> {gatewayUuid}/cloud/settings
    IC->>EMQX: Publish rules -> {gatewayUuid}/cloud/settings
    GW-->>IC: Publish device/ack {msgType: config-ack, settingsVersion, pinMapVersion}
    IC->>DB: Clear resync_required = FALSE
  else Versions Match & resyncRequired == FALSE
    Note over IC,GW: Zero config payloads pushed (bandwidth optimized)
  end
```
