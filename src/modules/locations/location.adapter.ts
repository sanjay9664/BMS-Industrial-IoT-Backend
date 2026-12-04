import { prisma } from '../../database/prisma';
import { env } from '../../config/env';
import { AppError } from '../../common/errors';

export interface LocationDto {
  id: string;
  tenantId: string;
  code: string;
  name: string;
  siteType: string;
  address?: string | null;
  city?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  timezone: string;
}

export interface ILocationAdapter {
  listLocations(tenantId: string): Promise<LocationDto[]>;
  getLocationById(tenantId: string, locationId: string): Promise<LocationDto | null>;
}

export class LocalLocationAdapter implements ILocationAdapter {
  async listLocations(tenantId: string): Promise<LocationDto[]> {
    return prisma.location.findMany({
      where: { tenantId },
      orderBy: { name: 'asc' },
    });
  }

  async getLocationById(tenantId: string, locationId: string): Promise<LocationDto | null> {
    return prisma.location.findFirst({
      where: { id: locationId, tenantId },
    });
  }
}

export class ExternalLocationAdapter implements ILocationAdapter {
  async listLocations(tenantId: string): Promise<LocationDto[]> {
    if (!env.EXTERNAL_LOCATION_API_URL) {
      throw new AppError(503, 'LOCATION_INTEGRATION_MISSING', 'EXTERNAL_LOCATION_API_URL is not configured');
    }
    const resp = await fetch(`${env.EXTERNAL_LOCATION_API_URL}/locations?tenantId=${encodeURIComponent(tenantId)}`, {
      headers: { 'X-API-Key': env.EXTERNAL_LOCATION_API_KEY },
    });
    if (!resp.ok) throw new AppError(502, 'LOCATION_API_ERROR', 'Failed to fetch locations from external DB');
    return (await resp.json()) as LocationDto[];
  }

  async getLocationById(tenantId: string, locationId: string): Promise<LocationDto | null> {
    const all = await this.listLocations(tenantId);
    return all.find((l) => l.id === locationId) ?? null;
  }
}

export const locationAdapter: ILocationAdapter =
  env.LOCATION_ADAPTER_MODE === 'external'
    ? new ExternalLocationAdapter()
    : new LocalLocationAdapter();
