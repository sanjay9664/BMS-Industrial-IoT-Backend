"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.locationAdapter = exports.ExternalLocationAdapter = exports.LocalLocationAdapter = void 0;
const prisma_1 = require("../../database/prisma");
const env_1 = require("../../config/env");
const errors_1 = require("../../common/errors");
class LocalLocationAdapter {
    async listLocations(tenantId) {
        return prisma_1.prisma.location.findMany({
            where: { tenantId },
            orderBy: { name: 'asc' },
        });
    }
    async getLocationById(tenantId, locationId) {
        return prisma_1.prisma.location.findFirst({
            where: { id: locationId, tenantId },
        });
    }
}
exports.LocalLocationAdapter = LocalLocationAdapter;
class ExternalLocationAdapter {
    async listLocations(tenantId) {
        if (!env_1.env.EXTERNAL_LOCATION_API_URL) {
            throw new errors_1.AppError(503, 'LOCATION_INTEGRATION_MISSING', 'EXTERNAL_LOCATION_API_URL is not configured');
        }
        const resp = await fetch(`${env_1.env.EXTERNAL_LOCATION_API_URL}/locations?tenantId=${encodeURIComponent(tenantId)}`, {
            headers: { 'X-API-Key': env_1.env.EXTERNAL_LOCATION_API_KEY },
        });
        if (!resp.ok)
            throw new errors_1.AppError(502, 'LOCATION_API_ERROR', 'Failed to fetch locations from external DB');
        return (await resp.json());
    }
    async getLocationById(tenantId, locationId) {
        const all = await this.listLocations(tenantId);
        return all.find((l) => l.id === locationId) ?? null;
    }
}
exports.ExternalLocationAdapter = ExternalLocationAdapter;
exports.locationAdapter = env_1.env.LOCATION_ADAPTER_MODE === 'external'
    ? new ExternalLocationAdapter()
    : new LocalLocationAdapter();
