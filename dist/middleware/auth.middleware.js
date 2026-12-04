"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.requireAuth = requireAuth;
exports.requireRole = requireRole;
const auth_adapter_1 = require("../modules/auth/auth.adapter");
const errors_1 = require("../common/errors");
async function requireAuth(req, _res, next) {
    try {
        const header = req.headers.authorization;
        if (!header || !header.startsWith('Bearer ')) {
            throw new errors_1.AppError(401, 'UNAUTHORIZED', 'Missing Bearer token');
        }
        const token = header.slice(7);
        req.auth = await auth_adapter_1.authAdapter.verifyToken(token);
        next();
    }
    catch (err) {
        next(err);
    }
}
function requireRole(...allowedRoles) {
    return (req, _res, next) => {
        if (!req.auth) {
            next(new errors_1.AppError(401, 'UNAUTHORIZED', 'Authentication required'));
            return;
        }
        if (!allowedRoles.includes(req.auth.role)) {
            next(new errors_1.AppError(403, 'FORBIDDEN', 'Insufficient permissions for this operation'));
            return;
        }
        next();
    };
}
