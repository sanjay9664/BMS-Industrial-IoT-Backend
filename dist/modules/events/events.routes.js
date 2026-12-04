"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.eventsRouter = void 0;
const express_1 = require("express");
const exceljs_1 = __importDefault(require("exceljs"));
const http_1 = require("../../common/http");
const shared_1 = require("@sochiot/shared");
const prisma_1 = require("../../database/prisma");
const mongo_1 = require("../../database/mongo");
const auth_middleware_1 = require("../../middleware/auth.middleware");
const errors_1 = require("../../common/errors");
async function loadFieldMapForDevice(deviceUuid) {
    const device = await prisma_1.prisma.device.findUnique({
        where: { deviceUuid },
        include: {
            template: {
                include: {
                    modules: {
                        include: {
                            fields: { include: { bitSections: true } },
                        },
                    },
                },
            },
        },
    });
    if (!device)
        return null;
    const byModuleAndKey = new Map();
    for (const mod of device.template.modules) {
        for (const f of mod.fields) {
            const cfg = {
                fieldName: f.fieldName,
                displayName: f.displayName,
                unit: f.unit,
                isBoolean: f.isBoolean,
                byteSize: f.byteSize,
                isIeeeFloat: f.isIeeeFloat,
                isSigned: f.isSigned,
                endianness: f.endianness,
                bitSectionFlag: f.bitSectionFlag,
                bitSections: f.bitSections.map((b) => ({
                    startBit: b.startBit,
                    bitLength: b.bitLength,
                    fieldName: b.fieldName,
                    displayName: b.displayName,
                    stateLabels: b.stateLabelsJson || {},
                })),
                multiplier: f.multiplier,
                customFunction: f.customFunction,
            };
            byModuleAndKey.set(`${mod.modNumber}:${f.registerOrKey}`, cfg);
            byModuleAndKey.set(`${mod.modNumber}:${f.fieldName}`, cfg);
        }
    }
    return { device, byModuleAndKey };
}
function decodeEventRows(events, deviceLookup) {
    const rows = [];
    for (const ev of events) {
        const devMeta = deviceLookup.get(ev.meta.deviceUuid);
        const deviceName = devMeta?.device.name || ev.meta.deviceUuid;
        for (const [key, rawVal] of Object.entries(ev.raw || {})) {
            const cfg = devMeta?.byModuleAndKey.get(`${ev.meta.moduleId}:${key}`);
            if (cfg) {
                const decoded = (0, shared_1.decodeEventField)(rawVal, cfg);
                if (decoded.mode === 'BIT_SPLIT' && decoded.sections) {
                    for (const sec of decoded.sections) {
                        rows.push({
                            timestamp: ev.generatedAt,
                            receivedAt: ev.receivedAt,
                            deviceUuid: ev.meta.deviceUuid,
                            deviceName,
                            moduleId: ev.meta.moduleId,
                            field: sec.fieldName,
                            displayName: sec.displayName,
                            value: sec.label ? `${sec.value} (${sec.label})` : sec.value,
                            rawValue: rawVal,
                            unit: cfg.unit || '',
                            source: ev.meta.source,
                            batchId: ev.batchId,
                        });
                    }
                }
                else {
                    rows.push({
                        timestamp: ev.generatedAt,
                        receivedAt: ev.receivedAt,
                        deviceUuid: ev.meta.deviceUuid,
                        deviceName,
                        moduleId: ev.meta.moduleId,
                        field: decoded.fieldName,
                        displayName: decoded.displayName,
                        value: decoded.value,
                        rawValue: rawVal,
                        unit: decoded.unit || '',
                        source: ev.meta.source,
                        batchId: ev.batchId,
                    });
                }
            }
            else {
                rows.push({
                    timestamp: ev.generatedAt,
                    receivedAt: ev.receivedAt,
                    deviceUuid: ev.meta.deviceUuid,
                    deviceName,
                    moduleId: ev.meta.moduleId,
                    field: key,
                    displayName: key,
                    value: rawVal,
                    rawValue: rawVal,
                    unit: '',
                    source: ev.meta.source,
                    batchId: ev.batchId,
                });
            }
        }
    }
    return rows;
}
exports.eventsRouter = (0, express_1.Router)();
exports.eventsRouter.use(auth_middleware_1.requireAuth);
async function queryRawEvents(tenantId, queryParams) {
    const page = Math.max(1, Number(queryParams.page || 1));
    const pageSize = Math.min(200, Math.max(1, Number(queryParams.pageSize || 50)));
    const filter = { 'meta.tenantId': tenantId };
    if (queryParams.clusterUuid)
        filter['meta.parentUuid'] = queryParams.clusterUuid;
    if (queryParams.deviceUuid)
        filter['meta.deviceUuid'] = queryParams.deviceUuid;
    if (queryParams.moduleId)
        filter['meta.moduleId'] = Number(queryParams.moduleId);
    if (queryParams.source && queryParams.source !== 'ALL') {
        filter['meta.source'] = queryParams.source;
    }
    if (queryParams.from || queryParams.to) {
        filter.generatedAt = {};
        if (queryParams.from)
            filter.generatedAt.$gte = new Date(queryParams.from);
        if (queryParams.to)
            filter.generatedAt.$lte = new Date(queryParams.to);
    }
    const col = (0, mongo_1.getRawEventsCollection)();
    const [items, total] = await Promise.all([
        col
            .find(filter)
            .sort({ generatedAt: -1 })
            .skip((page - 1) * pageSize)
            .limit(pageSize)
            .toArray(),
        col.countDocuments(filter),
    ]);
    const uniqueDeviceIds = [...new Set(items.map((i) => i.meta.deviceUuid))];
    const deviceLookup = new Map();
    await Promise.all(uniqueDeviceIds.map(async (id) => {
        deviceLookup.set(id, await loadFieldMapForDevice(id));
    }));
    const decodedRows = decodeEventRows(items, deviceLookup);
    return { items, decodedRows, total, page, pageSize };
}
exports.eventsRouter.get('/events', async (req, res, next) => {
    try {
        const result = await queryRawEvents(req.auth.tenantId, req.query);
        res.json({ success: true, data: result });
    }
    catch (err) {
        next(err);
    }
});
exports.eventsRouter.get('/devices/:deviceUuid/events', async (req, res, next) => {
    try {
        const deviceUuid = (0, http_1.getParam)(req, 'deviceUuid');
        const device = await prisma_1.prisma.device.findFirst({
            where: { deviceUuid, cluster: { tenantId: req.auth.tenantId } },
        });
        if (!device)
            throw new errors_1.AppError(404, 'DEVICE_NOT_FOUND', 'Device not found');
        const result = await queryRawEvents(req.auth.tenantId, {
            ...req.query,
            deviceUuid,
        });
        res.json({
            success: true,
            data: req.query.decoded === 'true' ? { ...result, rows: result.decodedRows } : result,
        });
    }
    catch (err) {
        next(err);
    }
});
exports.eventsRouter.get('/events/export', async (req, res, next) => {
    try {
        const format = req.query.format || 'csv';
        const result = await queryRawEvents(req.auth.tenantId, {
            ...req.query,
            page: 1,
            pageSize: 200,
        });
        if (format === 'xlsx') {
            const workbook = new exceljs_1.default.Workbook();
            const sheet = workbook.addWorksheet('SochIoT Telemetry');
            sheet.columns = [
                { header: 'Timestamp', key: 'timestamp', width: 24 },
                { header: 'Device', key: 'deviceName', width: 26 },
                { header: 'Module ID', key: 'moduleId', width: 12 },
                { header: 'Field', key: 'field', width: 22 },
                { header: 'Display Name', key: 'displayName', width: 26 },
                { header: 'Value', key: 'value', width: 16 },
                { header: 'Unit', key: 'unit', width: 10 },
                { header: 'Source', key: 'source', width: 14 },
            ];
            sheet.addRows(result.decodedRows);
            res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
            res.setHeader('Content-Disposition', 'attachment; filename="sochiot-events.xlsx"');
            await workbook.xlsx.write(res);
            res.end();
            return;
        }
        const header = 'Timestamp,Device,ModuleId,Field,DisplayName,Value,Unit,Source';
        const lines = result.decodedRows.map((r) => [
            new Date(r.timestamp).toISOString(),
            `"${String(r.deviceName).replace(/"/g, '""')}"`,
            r.moduleId,
            r.field,
            `"${String(r.displayName).replace(/"/g, '""')}"`,
            r.value,
            r.unit,
            r.source,
        ].join(','));
        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', 'attachment; filename="sochiot-events.csv"');
        res.send([header, ...lines].join('\n'));
    }
    catch (err) {
        next(err);
    }
});
