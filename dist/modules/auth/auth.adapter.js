"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.authAdapter = exports.ExternalAuthAdapter = exports.LocalAuthAdapter = void 0;
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const prisma_1 = require("../../database/prisma");
const env_1 = require("../../config/env");
const errors_1 = require("../../common/errors");
/**
 * Local standalone Auth Adapter backed by PostgreSQL `users` & `tenants`.
 * Used when AUTH_ADAPTER_MODE=local (or when external Auth DB is not attached).
 */
class LocalAuthAdapter {
    async authenticate(email, password) {
        const user = await prisma_1.prisma.user.findUnique({ where: { email } });
        if (!user || !user.isActive) {
            throw new errors_1.AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
        }
        const match = await bcryptjs_1.default.compare(password, user.passwordHash);
        if (!match) {
            throw new errors_1.AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
        }
        const context = {
            userId: user.id,
            tenantId: user.tenantId,
            email: user.email,
            name: user.name,
            role: user.role,
        };
        const token = jsonwebtoken_1.default.sign(context, env_1.env.JWT_SECRET, {
            expiresIn: env_1.env.JWT_EXPIRES_IN,
        });
        return { token, user: context };
    }
    async verifyToken(token) {
        try {
            const decoded = jsonwebtoken_1.default.verify(token, env_1.env.JWT_SECRET);
            return decoded;
        }
        catch {
            throw new errors_1.AppError(401, 'UNAUTHORIZED', 'Invalid or expired authentication token');
        }
    }
    async listTenants() {
        return prisma_1.prisma.tenant.findMany({
            where: { isActive: true },
            select: { id: true, code: true, name: true },
            orderBy: { name: 'asc' },
        });
    }
}
exports.LocalAuthAdapter = LocalAuthAdapter;
/**
 * External Auth Service Adapter Skeleton.
 * Calls configured EXTERNAL_AUTH_API_URL when AUTH_ADAPTER_MODE=external.
 */
class ExternalAuthAdapter {
    async authenticate(email, password) {
        if (!env_1.env.EXTERNAL_AUTH_API_URL) {
            throw new errors_1.AppError(503, 'AUTH_INTEGRATION_MISSING', 'EXTERNAL_AUTH_API_URL is not configured');
        }
        const resp = await fetch(`${env_1.env.EXTERNAL_AUTH_API_URL}/auth/login`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-API-Key': env_1.env.EXTERNAL_AUTH_API_KEY,
            },
            body: JSON.stringify({ email, password }),
        });
        if (!resp.ok) {
            throw new errors_1.AppError(401, 'EXTERNAL_AUTH_FAILED', 'External authentication rejected');
        }
        return (await resp.json());
    }
    async verifyToken(token) {
        if (!env_1.env.EXTERNAL_AUTH_API_URL) {
            throw new errors_1.AppError(503, 'AUTH_INTEGRATION_MISSING', 'EXTERNAL_AUTH_API_URL is not configured');
        }
        const resp = await fetch(`${env_1.env.EXTERNAL_AUTH_API_URL}/auth/verify`, {
            method: 'GET',
            headers: {
                Authorization: `Bearer ${token}`,
                'X-API-Key': env_1.env.EXTERNAL_AUTH_API_KEY,
            },
        });
        if (!resp.ok) {
            throw new errors_1.AppError(401, 'UNAUTHORIZED', 'External token verification failed');
        }
        return (await resp.json());
    }
    async listTenants() {
        if (!env_1.env.EXTERNAL_AUTH_API_URL)
            return [];
        const resp = await fetch(`${env_1.env.EXTERNAL_AUTH_API_URL}/tenants`, {
            headers: { 'X-API-Key': env_1.env.EXTERNAL_AUTH_API_KEY },
        });
        if (!resp.ok)
            return [];
        return (await resp.json());
    }
}
exports.ExternalAuthAdapter = ExternalAuthAdapter;
exports.authAdapter = env_1.env.AUTH_ADAPTER_MODE === 'external' ? new ExternalAuthAdapter() : new LocalAuthAdapter();
