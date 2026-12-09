# External Integrations, Security Matrix & Future Customer BMS Extension

## 1. Existing Auth & Location Database Adapters

PRD v2.0 specifies integration with existing **Auth** (`tenant_id`, `user_id`) and **Location** (`location_id`) databases. Because their external schemas/APIs are outside this repository, clean adapter interfaces are implemented:

- **Auth Adapter**: `backend/src/modules/auth/auth.adapter.ts` (`IAuthAdapter`)
  - `AUTH_ADAPTER_MODE=local`: Uses standalone PostgreSQL `tenants` and `users` tables with bcrypt + JWT.
  - `AUTH_ADAPTER_MODE=external`: Delegates `authenticate()`, `verifyToken()`, and `listTenants()` to `EXTERNAL_AUTH_API_URL` using `EXTERNAL_AUTH_API_KEY`.
- **Location Adapter**: `backend/src/modules/locations/location.adapter.ts` (`ILocationAdapter`)
  - `LOCATION_ADAPTER_MODE=local`: Uses standalone PostgreSQL `locations` table.
  - `LOCATION_ADAPTER_MODE=external`: Fetches tenant-scoped locations from `EXTERNAL_LOCATION_API_URL`.

### RBAC Permissions Requiring Product Approval
The current middleware (`backend/src/middleware/auth.middleware.ts`) enforces four baseline roles (`ADMIN`, `ENGINEER`, `OPERATOR`, `VIEWER`):
- `ADMIN`: Full CRUD + destructive deletes + user/tenant configuration.
- `ENGINEER`: Hardware Models, Templates, Clusters, Sub-Devices, Protocols, Rules, OTA uploads/rollouts.
- `OPERATOR`: Remote commands, gateway restart, force resync, OTA triggers, alarm acknowledgement.
- `VIEWER`: Read-only access across Dashboard, Health, and Event Explorer.

> **Pending Product Approval**: Location-scoped operator restrictions (e.g., restricting an Operator to specific `locationId` buildings) should be finalized against the external Auth RBAC schema before production cutover.

---

## 2. Future Customer / Operator BMS Monitoring Experience (Modular Isolation)

In accordance with Section 27, the 14 engineering & fleet screens are kept strictly isolated from future customer-facing views (Site Overview, Building Overview, Floor/Area View, AC/AHU/Chiller/Pump/DG/Energy Meter Dashboards, Alarm Inbox, Energy Reports).

- Future customer routes should live under a dedicated route group (`frontend/app/(customer)/sites/...`) and consume the **identical** `/api/v1/devices/:deviceUuid/events?decoded=true` and `/api/v1/devices/:deviceUuid/commands` endpoints without altering PostgreSQL, MongoDB `raw_events`, or the 6-entry engineering sidebar.
