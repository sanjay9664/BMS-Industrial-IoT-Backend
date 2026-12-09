# REST API v1 Documentation

All endpoints are prefixed with `/api/v1` and require a valid JWT `Authorization: Bearer <token>` (except `/healthz` and `POST /api/v1/auth/login`). Interactive OpenAPI/Swagger UI is served at `/api/docs`.

| Domain | Endpoints |
|---|---|
| **Auth & Locations** | `POST /auth/login`, `GET /auth/me`, `GET /auth/tenants`, `GET /auth/audit-logs`, `GET/POST /locations` |
| **Dashboard** | `GET /dashboard/overview` |
| **Hardware Models** | `GET/POST /hardware-models`, `GET/PATCH/DELETE /hardware-models/:id`, `POST /hardware-models/:id/clone`, `POST /hardware-models/:id/validate-pins`, `POST /hardware-models/import-csv`, `GET /clusters/:uuid/pinmap-payload` |
| **Clusters** | `GET/POST /clusters`, `GET/PATCH/DELETE /clusters/:uuid`, `POST /clusters/:uuid/resync`, `POST /clusters/:uuid/restart` |
| **Comms: Modbus RTU** | `GET/PUT /clusters/:uuid/comms/modbus-rtu`, `POST /clusters/:uuid/comms/modbus-rtu/scan` |
| **Comms: Modbus TCP** | `GET/POST/PATCH /clusters/:uuid/comms/modbus-tcp`, `DELETE /clusters/:uuid/comms/modbus-tcp/:targetId`, `POST /comms/modbus-tcp/test-read` |
| **Comms: BACnet** | `GET/PUT /clusters/:uuid/comms/bacnet`, `POST /clusters/:uuid/comms/bacnet/discover`, `POST /clusters/:uuid/comms/bacnet/objects` |
| **Comms: OPC UA** | `GET/POST /comms/opcua/endpoints`, `PATCH/DELETE /comms/opcua/endpoints/:id`, `POST /comms/opcua/:id/trust-cert`, `POST /comms/opcua/:id/browse`, `POST /comms/opcua/:id/subscriptions` |
| **Devices** | `GET/POST /clusters/:uuid/devices`, `PATCH/DELETE /devices/:deviceUuid`, `POST /devices/:deviceUuid/third-party-creds`, `POST /devices/:deviceUuid/test-third-party-payload` |
| **Templates & Fields** | `GET/POST /templates`, `GET/PATCH/DELETE /templates/:id`, `POST /templates/:id/modules`, `PATCH/DELETE /modules/:id`, `POST/PATCH/DELETE /modules/:id/fields`, `POST /modules/:id/fields/import-csv`, `POST /fields/test-expression` |
| **Rules & Commands** | `GET/POST/PATCH/DELETE /clusters/:uuid/rules`, `POST /devices/:deviceUuid/commands`, `GET /commands` |
| **Health & Events** | `GET /clusters/:uuid/health`, `GET /clusters/:uuid/health/history`, `POST /clusters/:uuid/health/trigger-bulk-sync`, `GET /events`, `GET /devices/:deviceUuid/events`, `GET /events/export?format=csv\|xlsx` |
| **OTA Firmware** | `GET/POST /ota/releases`, `GET/POST /ota/deployments`, `GET /ota/deployments/:id`, `POST /ota/deployments/:id/retry` |
