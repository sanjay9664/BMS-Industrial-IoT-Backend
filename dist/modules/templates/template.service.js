"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.templateService = exports.TemplateService = void 0;
const shared_1 = require("@sochiot/shared");
const prisma_1 = require("../../database/prisma");
const errors_1 = require("../../common/errors");
const resync_service_1 = require("../synchronization/resync.service");
class TemplateService {
    async list(tenantId) {
        return prisma_1.prisma.deviceTemplate.findMany({
            where: { tenantId },
            include: {
                _count: { select: { modules: true, devices: true } },
            },
            orderBy: { updatedAt: 'desc' },
        });
    }
    async getById(tenantId, id) {
        const template = await prisma_1.prisma.deviceTemplate.findFirst({
            where: { id, tenantId },
            include: {
                modules: {
                    orderBy: { modNumber: 'asc' },
                    include: {
                        fields: {
                            orderBy: { createdAt: 'asc' },
                            include: { bitSections: { orderBy: { startBit: 'asc' } } },
                        },
                    },
                },
                _count: { select: { devices: true } },
            },
        });
        if (!template)
            throw new errors_1.AppError(404, 'TEMPLATE_NOT_FOUND', 'Device template not found');
        return template;
    }
    async create(tenantId, rawBody) {
        const body = shared_1.createTemplateSchema.parse(rawBody);
        return prisma_1.prisma.deviceTemplate.create({
            data: {
                tenantId,
                name: body.name,
                category: body.category,
                protocol: body.protocol,
                description: body.description ?? null,
            },
            include: {
                _count: { select: { modules: true, devices: true } },
            },
        });
    }
    async update(tenantId, id, body) {
        const existing = await prisma_1.prisma.deviceTemplate.findFirst({
            where: { id, tenantId },
        });
        if (!existing)
            throw new errors_1.AppError(404, 'TEMPLATE_NOT_FOUND', 'Device template not found');
        const updated = await prisma_1.prisma.deviceTemplate.update({
            where: { id },
            data: {
                name: body.name ?? existing.name,
                category: body.category ?? existing.category,
                protocol: body.protocol ?? existing.protocol,
                description: body.description !== undefined ? body.description : existing.description,
                isActive: body.isActive ?? existing.isActive,
                version: { increment: 1 },
            },
        });
        if (body.resyncLinkedDevices) {
            await resync_service_1.resyncService.markTemplateDevicesForResync(id);
        }
        return updated;
    }
    async delete(tenantId, id) {
        const existing = await prisma_1.prisma.deviceTemplate.findFirst({
            where: { id, tenantId },
            include: { _count: { select: { devices: true } } },
        });
        if (!existing)
            throw new errors_1.AppError(404, 'TEMPLATE_NOT_FOUND', 'Device template not found');
        if (existing._count.devices > 0) {
            throw new errors_1.AppError(409, 'TEMPLATE_IN_USE', `Template is linked to ${existing._count.devices} device(s)`);
        }
        await prisma_1.prisma.deviceTemplate.delete({ where: { id } });
    }
    async addModule(tenantId, templateId, body) {
        const template = await prisma_1.prisma.deviceTemplate.findFirst({
            where: { id: templateId, tenantId },
        });
        if (!template)
            throw new errors_1.AppError(404, 'TEMPLATE_NOT_FOUND', 'Device template not found');
        const mod = await prisma_1.prisma.templateModule.create({
            data: {
                templateId,
                name: body.name,
                modNumber: Number(body.modNumber),
                moduleType: body.moduleType,
                subType: body.subType ?? null,
                pollIntervalSec: Number(body.pollIntervalSec ?? 5),
                mqttPublishIntervalSec: Number(body.mqttPublishIntervalSec ?? 30),
            },
        });
        await prisma_1.prisma.deviceTemplate.update({
            where: { id: templateId },
            data: { version: { increment: 1 } },
        });
        return mod;
    }
    async updateModule(tenantId, moduleId, body) {
        const mod = await prisma_1.prisma.templateModule.findFirst({
            where: { id: moduleId, template: { tenantId } },
        });
        if (!mod)
            throw new errors_1.AppError(404, 'MODULE_NOT_FOUND', 'Module not found');
        return prisma_1.prisma.templateModule.update({
            where: { id: moduleId },
            data: {
                name: body.name ?? mod.name,
                modNumber: body.modNumber ?? mod.modNumber,
                moduleType: body.moduleType ?? mod.moduleType,
                subType: body.subType !== undefined ? body.subType : mod.subType,
                pollIntervalSec: body.pollIntervalSec ?? mod.pollIntervalSec,
                mqttPublishIntervalSec: body.mqttPublishIntervalSec ?? mod.mqttPublishIntervalSec,
            },
        });
    }
    async deleteModule(tenantId, moduleId) {
        const mod = await prisma_1.prisma.templateModule.findFirst({
            where: { id: moduleId, template: { tenantId } },
        });
        if (!mod)
            throw new errors_1.AppError(404, 'MODULE_NOT_FOUND', 'Module not found');
        await prisma_1.prisma.templateModule.delete({ where: { id: moduleId } });
    }
    normalizeAndValidateField(rawBody) {
        const parsed = shared_1.eventFieldSchema.parse(rawBody);
        // Enforce PRD Precedence Rules on Backend
        const isBoolean = parsed.isBoolean;
        const isIeeeFloat = !isBoolean && parsed.isIeeeFloat;
        const byteSize = isIeeeFloat ? 4 : parsed.byteSize;
        const isSigned = !isBoolean && !isIeeeFloat ? parsed.isSigned : false;
        const bitSectionFlag = !isBoolean && !isIeeeFloat ? parsed.bitSectionFlag : false;
        const multiplier = isBoolean ? 1 : parsed.multiplier;
        const customFunction = isBoolean ? null : parsed.customFunction;
        if (customFunction) {
            const check = (0, shared_1.validateMathExpression)(customFunction);
            if (!check.valid) {
                throw new errors_1.AppError(400, 'INVALID_CUSTOM_FUNCTION', check.error || 'Invalid math expression');
            }
        }
        if (bitSectionFlag) {
            const bitCheck = (0, shared_1.validateBitSections)(parsed.bitSections, byteSize);
            if (!bitCheck.valid) {
                throw new errors_1.AppError(400, 'INVALID_BIT_SECTIONS', bitCheck.error || 'Invalid bit sections');
            }
        }
        return {
            ...parsed,
            isBoolean,
            isIeeeFloat,
            byteSize,
            isSigned,
            bitSectionFlag,
            multiplier,
            customFunction,
        };
    }
    async addField(tenantId, moduleId, rawBody) {
        const mod = await prisma_1.prisma.templateModule.findFirst({
            where: { id: moduleId, template: { tenantId } },
        });
        if (!mod)
            throw new errors_1.AppError(404, 'MODULE_NOT_FOUND', 'Module not found');
        const data = this.normalizeAndValidateField(rawBody);
        const created = await prisma_1.prisma.eventField.create({
            data: {
                moduleId,
                addressMode: data.addressMode,
                registerOrKey: data.registerOrKey,
                fieldName: data.fieldName,
                displayName: data.displayName,
                unit: data.unit ?? null,
                isBoolean: data.isBoolean,
                byteSize: data.byteSize,
                isIeeeFloat: data.isIeeeFloat,
                isSigned: data.isSigned,
                endianness: data.endianness,
                bitSectionFlag: data.bitSectionFlag,
                multiplier: data.multiplier,
                customFunction: data.customFunction ?? null,
                covThreshold: data.covThreshold,
                isCommand: data.isCommand,
                commandOptionsJson: (data.commandOptions ?? undefined),
                bitSections: data.bitSectionFlag
                    ? {
                        create: data.bitSections.map((b) => ({
                            startBit: b.startBit,
                            bitLength: b.bitLength,
                            fieldName: b.fieldName,
                            displayName: b.displayName,
                            stateLabelsJson: b.stateLabels ?? {},
                        })),
                    }
                    : undefined,
            },
            include: { bitSections: true },
        });
        await resync_service_1.resyncService.markTemplateDevicesForResync(mod.templateId);
        return created;
    }
    async updateField(tenantId, moduleId, fieldId, rawBody) {
        const existing = await prisma_1.prisma.eventField.findFirst({
            where: { id: fieldId, moduleId, module: { template: { tenantId } } },
            include: { module: true },
        });
        if (!existing)
            throw new errors_1.AppError(404, 'FIELD_NOT_FOUND', 'Event field not found');
        const data = this.normalizeAndValidateField(rawBody);
        const updated = await prisma_1.prisma.$transaction(async (tx) => {
            await tx.bitSection.deleteMany({ where: { eventFieldId: fieldId } });
            return tx.eventField.update({
                where: { id: fieldId },
                data: {
                    addressMode: data.addressMode,
                    registerOrKey: data.registerOrKey,
                    fieldName: data.fieldName,
                    displayName: data.displayName,
                    unit: data.unit ?? null,
                    isBoolean: data.isBoolean,
                    byteSize: data.byteSize,
                    isIeeeFloat: data.isIeeeFloat,
                    isSigned: data.isSigned,
                    endianness: data.endianness,
                    bitSectionFlag: data.bitSectionFlag,
                    multiplier: data.multiplier,
                    customFunction: data.customFunction ?? null,
                    covThreshold: data.covThreshold,
                    isCommand: data.isCommand,
                    commandOptionsJson: (data.commandOptions ?? undefined),
                    bitSections: data.bitSectionFlag
                        ? {
                            create: data.bitSections.map((b) => ({
                                startBit: b.startBit,
                                bitLength: b.bitLength,
                                fieldName: b.fieldName,
                                displayName: b.displayName,
                                stateLabelsJson: b.stateLabels ?? {},
                            })),
                        }
                        : undefined,
                },
                include: { bitSections: true },
            });
        });
        await resync_service_1.resyncService.markTemplateDevicesForResync(existing.module.templateId);
        return updated;
    }
    async deleteField(tenantId, moduleId, fieldId) {
        const existing = await prisma_1.prisma.eventField.findFirst({
            where: { id: fieldId, moduleId, module: { template: { tenantId } } },
            include: { module: true },
        });
        if (!existing)
            throw new errors_1.AppError(404, 'FIELD_NOT_FOUND', 'Event field not found');
        await prisma_1.prisma.eventField.delete({ where: { id: fieldId } });
        await resync_service_1.resyncService.markTemplateDevicesForResync(existing.module.templateId);
    }
    async bulkImportFieldsCsv(tenantId, moduleId, csvText) {
        const mod = await prisma_1.prisma.templateModule.findFirst({
            where: { id: moduleId, template: { tenantId } },
        });
        if (!mod)
            throw new errors_1.AppError(404, 'MODULE_NOT_FOUND', 'Module not found');
        const lines = csvText
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean);
        if (lines.length < 2) {
            throw new errors_1.AppError(400, 'INVALID_CSV', 'CSV requires header and at least one field row');
        }
        const createdFields = [];
        for (let i = 1; i < lines.length; i++) {
            const cols = lines[i].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
            if (cols.length < 5)
                continue;
            // Expected CSV columns: addressMode,registerOrKey,fieldName,displayName,unit,dataMode,byteSize,endianness,multiplier
            const dataMode = (cols[5] || 'INTEGER').toUpperCase();
            const fieldPayload = {
                addressMode: cols[0] || 'FC3',
                registerOrKey: cols[1],
                fieldName: cols[2],
                displayName: cols[3],
                unit: cols[4] || null,
                isBoolean: dataMode === 'BOOLEAN',
                isIeeeFloat: dataMode === 'FLOAT' || dataMode === 'IEEE_FLOAT',
                isSigned: dataMode === 'SIGNED',
                byteSize: Number(cols[6] || 2),
                endianness: (cols[7] || 'ABCD'),
                multiplier: Number(cols[8] || 1),
            };
            const f = await this.addField(tenantId, moduleId, fieldPayload);
            createdFields.push(f);
        }
        return createdFields;
    }
    testExpression(body) {
        if (body.customFunction) {
            const check = (0, shared_1.validateMathExpression)(body.customFunction);
            if (!check.valid) {
                return { valid: false, error: check.error };
            }
            try {
                const output = (0, shared_1.safeEvaluateExpression)(body.customFunction, Number(body.testValue));
                return { valid: true, output };
            }
            catch (err) {
                return { valid: false, error: err?.message || 'Evaluation failed' };
            }
        }
        if (body.fieldConfig) {
            const decoded = (0, shared_1.decodeEventField)(body.testValue, body.fieldConfig);
            return { valid: true, decoded };
        }
        return { valid: true, output: body.testValue };
    }
}
exports.TemplateService = TemplateService;
exports.templateService = new TemplateService();
