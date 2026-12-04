import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { prisma } from '../../database/prisma';
import { env } from '../../config/env';
import { AppError } from '../../common/errors';

export interface AuthContext {
  userId: string;
  tenantId: string;
  email: string;
  name: string;
  role: 'ADMIN' | 'ENGINEER' | 'OPERATOR' | 'VIEWER';
}

export interface IAuthAdapter {
  authenticate(email: string, password: string): Promise<{ token: string; user: AuthContext }>;
  verifyToken(token: string): Promise<AuthContext>;
  listTenants(): Promise<Array<{ id: string; code: string; name: string }>>;
}

/**
 * Local standalone Auth Adapter backed by PostgreSQL `users` & `tenants`.
 * Used when AUTH_ADAPTER_MODE=local (or when external Auth DB is not attached).
 */
export class LocalAuthAdapter implements IAuthAdapter {
  async authenticate(email: string, password: string) {
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user || !user.isActive) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    const match = await bcrypt.compare(password, user.passwordHash);
    if (!match) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }

    const context: AuthContext = {
      userId: user.id,
      tenantId: user.tenantId,
      email: user.email,
      name: user.name,
      role: user.role as AuthContext['role'],
    };

    const token = jwt.sign(context, env.JWT_SECRET, {
      expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
    });

    return { token, user: context };
  }

  async verifyToken(token: string): Promise<AuthContext> {
    try {
      const decoded = jwt.verify(token, env.JWT_SECRET) as AuthContext;
      return decoded;
    } catch {
      throw new AppError(401, 'UNAUTHORIZED', 'Invalid or expired authentication token');
    }
  }

  async listTenants() {
    return prisma.tenant.findMany({
      where: { isActive: true },
      select: { id: true, code: true, name: true },
      orderBy: { name: 'asc' },
    });
  }
}

/**
 * External Auth Service Adapter Skeleton.
 * Calls configured EXTERNAL_AUTH_API_URL when AUTH_ADAPTER_MODE=external.
 */
export class ExternalAuthAdapter implements IAuthAdapter {
  async authenticate(email: string, password: string) {
    if (!env.EXTERNAL_AUTH_API_URL) {
      throw new AppError(503, 'AUTH_INTEGRATION_MISSING', 'EXTERNAL_AUTH_API_URL is not configured');
    }
    const resp = await fetch(`${env.EXTERNAL_AUTH_API_URL}/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key': env.EXTERNAL_AUTH_API_KEY,
      },
      body: JSON.stringify({ email, password }),
    });
    if (!resp.ok) {
      throw new AppError(401, 'EXTERNAL_AUTH_FAILED', 'External authentication rejected');
    }
    return (await resp.json()) as { token: string; user: AuthContext };
  }

  async verifyToken(token: string): Promise<AuthContext> {
    if (!env.EXTERNAL_AUTH_API_URL) {
      throw new AppError(503, 'AUTH_INTEGRATION_MISSING', 'EXTERNAL_AUTH_API_URL is not configured');
    }
    const resp = await fetch(`${env.EXTERNAL_AUTH_API_URL}/auth/verify`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        'X-API-Key': env.EXTERNAL_AUTH_API_KEY,
      },
    });
    if (!resp.ok) {
      throw new AppError(401, 'UNAUTHORIZED', 'External token verification failed');
    }
    return (await resp.json()) as AuthContext;
  }

  async listTenants() {
    if (!env.EXTERNAL_AUTH_API_URL) return [];
    const resp = await fetch(`${env.EXTERNAL_AUTH_API_URL}/tenants`, {
      headers: { 'X-API-Key': env.EXTERNAL_AUTH_API_KEY },
    });
    if (!resp.ok) return [];
    return (await resp.json()) as Array<{ id: string; code: string; name: string }>;
  }
}

export const authAdapter: IAuthAdapter =
  env.AUTH_ADAPTER_MODE === 'external' ? new ExternalAuthAdapter() : new LocalAuthAdapter();
