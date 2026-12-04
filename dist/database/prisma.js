"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.prisma = void 0;
const client_1 = require("@prisma/client");
const logger_1 = require("../common/logger");
exports.prisma = new client_1.PrismaClient({
    log: [
        { emit: 'event', level: 'error' },
        { emit: 'event', level: 'warn' },
    ],
});
exports.prisma.$on('error', (e) => {
    logger_1.logger.error({ err: e }, 'Prisma error');
});
exports.prisma.$on('warn', (e) => {
    logger_1.logger.warn({ warn: e }, 'Prisma warning');
});
