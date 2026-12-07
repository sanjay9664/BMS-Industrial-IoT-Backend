import {
  buildHwPinMapPayload,
  DEFAULT_LINUX_GATEWAY_CONFIG,
  I2cExpanderConfig,
  LinuxGatewayConfig,
  MCU_DEFINITIONS,
  McuFamily,
  PinMappingRow,
  validateHardwarePinMap,
} from '@sochiot/shared';
import { prisma } from '../../database/prisma';
import { AppError } from '../../common/errors';
import { resyncService } from '../synchronization/resync.service';

export class HardwareModelService {
  async list() {
    return prisma.hardwareModel.findMany({
      include: {
        _count: { select: { clusters: true, pinMappings: true, i2cExpanders: true } },
      },
      orderBy: { updatedAt: 'desc' },
    });
  }

  async getById(id: string) {
    const model = await prisma.hardwareModel.findUnique({
      where: { id },
      include: {
        pinMappings: { orderBy: { pinNumber: 'asc' } },
        i2cExpanders: { orderBy: { chipAlias: 'asc' } },
        _count: { select: { clusters: true } },
      },
    });
    if (!model) throw new AppError(404, 'HARDWARE_MODEL_NOT_FOUND', 'Hardware model not found');
    return model;
  }

  async create(data: {
    name: string;
    modelCode: string;
    mcuFamily: McuFamily;
    pcbRevision: string;
    description?: string | null;
    i2cFreqHz?: number;
    pins?: PinMappingRow[];
    expanders?: I2cExpanderConfig[];
    gatewayConfig?: Partial<LinuxGatewayConfig>;
  }) {
    const existing = await prisma.hardwareModel.findUnique({
      where: { modelCode: data.modelCode },
    });
    if (existing) {
      throw new AppError(409, 'MODEL_CODE_EXISTS', `Model code "${data.modelCode}" already exists`);
    }

    const mcuDef = MCU_DEFINITIONS[data.mcuFamily];
    const hasPinMatrix = mcuDef.hasPinMatrix !== false;
    const defaultPins: PinMappingRow[] = !hasPinMatrix
      ? []
      : data.pins && data.pins.length > 0
        ? data.pins
        : mcuDef.defaultPins && mcuDef.defaultPins.length > 0
          ? mcuDef.defaultPins.map((p) => ({ ...p }))
          : mcuDef.pins.map((p) => ({
              pinNumber: p.pinNumber,
              gpioName: p.gpioName,
              gpioNum: p.gpioNum,
              directionMode: p.inputOnly ? 'INPUT_ONLY' : 'PASSIVE',
              busFunction: p.gpioName === 'GND' ? 'GND' : p.gpioName === '3V3' ? '3V3' : p.gpioName === 'EN' ? 'RESET' : 'NOT USE',
              dataType: 'PASSIVE',
              logicalTag: '',
              circuitUse: '',
              activeLogic: 'ACTIVE_HIGH',
              defaultState: 'FLOAT',
            }));

    const expanders = hasPinMatrix ? data.expanders || [] : [];
    const gatewayConfigJson = !hasPinMatrix
      ? { ...DEFAULT_LINUX_GATEWAY_CONFIG, ...(data.gatewayConfig || {}) }
      : undefined;
    const validation = validateHardwarePinMap(data.mcuFamily, defaultPins, expanders);
    if (!validation.valid) {
      throw new AppError(400, 'PIN_VALIDATION_FAILED', 'Hardware pin map validation failed', validation);
    }

    return prisma.hardwareModel.create({
      data: {
        name: data.name,
        modelCode: data.modelCode,
        mcuFamily: data.mcuFamily,
        pcbRevision: data.pcbRevision,
        description: data.description,
        i2cFreqHz: data.i2cFreqHz ?? 100000,
        ...(gatewayConfigJson ? { gatewayConfigJson: gatewayConfigJson as any } : {}),
        pinMappings: {
          create: defaultPins.map((p) => ({
            pinNumber: p.pinNumber,
            gpioName: p.gpioName,
            gpioNum: p.gpioNum,
            directionMode: p.directionMode,
            busFunction: p.busFunction,
            dataType: p.dataType,
            logicalTag: p.logicalTag || '',
            circuitUse: p.circuitUse || '',
            activeLogic: p.activeLogic || 'ACTIVE_HIGH',
            defaultState: p.defaultState || 'FLOAT',
            notes: p.notes ?? null,
          })),
        },
        i2cExpanders: {
          create: expanders.map((e) => ({
            chipAlias: e.chipAlias,
            chipType: e.chipType,
            i2cBus: e.i2cBus,
            i2cHexAddr: e.i2cHexAddr,
            intGpio: e.intGpio ?? null,
            pgaGain: e.pgaGain ?? null,
            dataRateSps: e.dataRateSps ?? null,
            channelMapJson: e.channelMap || {},
          })),
        },
      },
      include: {
        pinMappings: { orderBy: { pinNumber: 'asc' } },
        i2cExpanders: true,
        _count: { select: { clusters: true } },
      },
    });
  }

  async update(
    id: string,
    data: {
      name?: string;
      pcbRevision?: string;
      description?: string | null;
      i2cFreqHz?: number;
      pins?: PinMappingRow[];
      expanders?: I2cExpanderConfig[];
      gatewayConfig?: Partial<LinuxGatewayConfig>;
      resyncLinkedClusters?: boolean;
    }
  ) {
    const model = await this.getById(id);
    const hasPinMatrix = MCU_DEFINITIONS[model.mcuFamily as McuFamily]?.hasPinMatrix !== false;

    const pinsToValidate: PinMappingRow[] = !hasPinMatrix
      ? []
      : data.pins ??
        model.pinMappings.map((p) => ({
          pinNumber: p.pinNumber,
          gpioName: p.gpioName,
          gpioNum: p.gpioNum,
          directionMode: p.directionMode,
          busFunction: p.busFunction,
          dataType: p.dataType,
          logicalTag: p.logicalTag,
          circuitUse: p.circuitUse,
          activeLogic: p.activeLogic,
          defaultState: p.defaultState,
          notes: p.notes ?? undefined,
        }));

    const expandersToValidate: I2cExpanderConfig[] = !hasPinMatrix
      ? []
      : data.expanders ??
        model.i2cExpanders.map((e) => ({
          chipAlias: e.chipAlias,
          chipType: e.chipType as I2cExpanderConfig['chipType'],
          i2cBus: e.i2cBus,
          i2cHexAddr: e.i2cHexAddr,
          intGpio: e.intGpio,
          pgaGain: e.pgaGain,
          dataRateSps: e.dataRateSps,
          channelMap: (e.channelMapJson as Record<string, any>) || {},
        }));

    const validation = validateHardwarePinMap(
      model.mcuFamily as McuFamily,
      pinsToValidate,
      expandersToValidate
    );
    if (!validation.valid) {
      throw new AppError(400, 'PIN_VALIDATION_FAILED', 'Pin conflict validation failed', validation);
    }

    const pinsOrExpandersChanged = Boolean(
      data.pins || data.expanders || data.i2cFreqHz !== undefined || data.gatewayConfig
    );

    const updated = await prisma.$transaction(async (tx) => {
      if (!hasPinMatrix) {
        await tx.hardwarePinMapping.deleteMany({ where: { hardwareModelId: id } });
      } else if (data.pins) {
        await tx.hardwarePinMapping.deleteMany({ where: { hardwareModelId: id } });
        await tx.hardwarePinMapping.createMany({
          data: data.pins.map((p) => ({
            hardwareModelId: id,
            pinNumber: p.pinNumber,
            gpioName: p.gpioName,
            gpioNum: p.gpioNum,
            directionMode: p.directionMode,
            busFunction: p.busFunction,
            dataType: p.dataType,
            logicalTag: p.logicalTag || '',
            circuitUse: p.circuitUse || '',
            activeLogic: p.activeLogic || 'ACTIVE_HIGH',
            defaultState: p.defaultState || 'FLOAT',
            notes: p.notes ?? null,
          })),
        });
      }

      if (data.expanders) {
        await tx.hardwareI2cExpander.deleteMany({ where: { hardwareModelId: id } });
        await tx.hardwareI2cExpander.createMany({
          data: data.expanders.map((e) => ({
            hardwareModelId: id,
            chipAlias: e.chipAlias,
            chipType: e.chipType,
            i2cBus: e.i2cBus,
            i2cHexAddr: e.i2cHexAddr,
            intGpio: e.intGpio ?? null,
            pgaGain: e.pgaGain ?? null,
            dataRateSps: e.dataRateSps ?? null,
            channelMapJson: e.channelMap || {},
          })),
        });
      }

      return tx.hardwareModel.update({
        where: { id },
        data: {
          name: data.name ?? model.name,
          pcbRevision: data.pcbRevision ?? model.pcbRevision,
          description: data.description !== undefined ? data.description : model.description,
          i2cFreqHz: data.i2cFreqHz ?? model.i2cFreqHz,
          ...(data.gatewayConfig ? { gatewayConfigJson: data.gatewayConfig as any } : {}),
          pinMapVersion: pinsOrExpandersChanged ? { increment: 1 } : undefined,
        },
        include: {
          pinMappings: { orderBy: { pinNumber: 'asc' } },
          i2cExpanders: true,
          _count: { select: { clusters: true } },
        },
      });
    });

    let markedClusters = 0;
    if (pinsOrExpandersChanged && data.resyncLinkedClusters) {
      markedClusters = await resyncService.markModelClustersForResync(id);
    }

    return { model: updated, validation, markedClusters };
  }

  async delete(id: string) {
    const count = await prisma.cluster.count({ where: { hardwareModelId: id } });
    if (count > 0) {
      throw new AppError(
        409,
        'MODEL_IN_USE',
        `Cannot delete hardware model; ${count} cluster(s) currently reference it.`
      );
    }
    await prisma.hardwareModel.delete({ where: { id } });
  }

  async clone(id: string, newModelCode: string, newName: string) {
    const src = await this.getById(id);
    return this.create({
      name: newName,
      modelCode: newModelCode,
      mcuFamily: src.mcuFamily as McuFamily,
      pcbRevision: `${src.pcbRevision}-clone`,
      description: src.description,
      i2cFreqHz: src.i2cFreqHz,
      pins: src.pinMappings.map((p) => ({
        pinNumber: p.pinNumber,
        gpioName: p.gpioName,
        gpioNum: p.gpioNum,
        directionMode: p.directionMode,
        busFunction: p.busFunction,
        dataType: p.dataType,
        logicalTag: p.logicalTag,
        circuitUse: p.circuitUse,
        activeLogic: p.activeLogic,
        defaultState: p.defaultState,
        notes: p.notes ?? undefined,
      })),
      expanders: src.i2cExpanders.map((e) => ({
        chipAlias: e.chipAlias,
        chipType: e.chipType as I2cExpanderConfig['chipType'],
        i2cBus: e.i2cBus,
        i2cHexAddr: e.i2cHexAddr,
        intGpio: e.intGpio,
        pgaGain: e.pgaGain,
        dataRateSps: e.dataRateSps,
        channelMap: (e.channelMapJson as Record<string, any>) || {},
      })),
    });
  }

  async validatePins(
    id: string,
    override?: { mcuFamily?: McuFamily; pins?: PinMappingRow[]; expanders?: I2cExpanderConfig[] }
  ) {
    const model = await this.getById(id);
    const mcuFamily = (override?.mcuFamily || model.mcuFamily) as McuFamily;
    const pins: PinMappingRow[] =
      override?.pins ??
      model.pinMappings.map((p) => ({
        pinNumber: p.pinNumber,
        gpioName: p.gpioName,
        gpioNum: p.gpioNum,
        directionMode: p.directionMode,
        busFunction: p.busFunction,
        dataType: p.dataType,
        logicalTag: p.logicalTag,
        circuitUse: p.circuitUse,
        activeLogic: p.activeLogic,
        defaultState: p.defaultState,
      }));
    const expanders: I2cExpanderConfig[] =
      override?.expanders ??
      model.i2cExpanders.map((e) => ({
        chipAlias: e.chipAlias,
        chipType: e.chipType as I2cExpanderConfig['chipType'],
        i2cBus: e.i2cBus,
        i2cHexAddr: e.i2cHexAddr,
        intGpio: e.intGpio,
        pgaGain: e.pgaGain,
        dataRateSps: e.dataRateSps,
        channelMap: (e.channelMapJson as Record<string, any>) || {},
      }));

    return validateHardwarePinMap(mcuFamily, pins, expanders);
  }

  parsePinoutCsv(csvText: string): PinMappingRow[] {
    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 2) {
      throw new AppError(400, 'INVALID_CSV', 'CSV must include header and at least one pin row');
    }
    const rows: PinMappingRow[] = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
      if (cols.length < 6) continue;
      const pinNumber = Number(cols[0]);
      const gpioName = cols[1];
      const gpioNum = /^\d+$/.test(gpioName)
        ? Number(gpioName)
        : gpioName === 'RXD0'
          ? 3
          : gpioName === 'TXD0'
            ? 1
            : null;
      const circuitUse = cols[5] || '';
      const logicalTagMatch = circuitUse.match(/\b(DI_\d+|DO_\d+|AI_\d+|I2C_SDA|I2C_SCL|ETH_CS|ETH_SCK|ETH_MISO|ETH_MOSI|SD_CS|HWDT_PULSE|LTE_PWR_KEY|LTE_RST_KEY|STATUS_LED|MODBUS_RS485_RX|MODBUS_RS485_TX|MODBUS_DE_RE)\b/);
      rows.push({
        pinNumber,
        gpioName,
        gpioNum,
        directionMode: cols[2],
        busFunction: cols[3],
        dataType: cols[4],
        logicalTag: cols[6] || (logicalTagMatch ? logicalTagMatch[1] : ''),
        circuitUse,
        activeLogic: cols[7] || 'ACTIVE_HIGH',
        defaultState: cols[8] || 'FLOAT',
      });
    }
    return rows;
  }

  async getClusterPinmapPayload(clusterUuid: string, tenantId: string) {
    const cluster = await prisma.cluster.findFirst({
      where: { gatewayUuid: clusterUuid, tenantId },
      include: {
        hardwareModel: {
          include: { pinMappings: { orderBy: { pinNumber: 'asc' } }, i2cExpanders: true },
        },
      },
    });
    if (!cluster) throw new AppError(404, 'CLUSTER_NOT_FOUND', 'Cluster not found');

    const pins: PinMappingRow[] = cluster.hardwareModel.pinMappings.map((p) => ({
      pinNumber: p.pinNumber,
      gpioName: p.gpioName,
      gpioNum: p.gpioNum,
      directionMode: p.directionMode,
      busFunction: p.busFunction,
      dataType: p.dataType,
      logicalTag: p.logicalTag,
      circuitUse: p.circuitUse,
      activeLogic: p.activeLogic,
      defaultState: p.defaultState,
    }));

    const expanders: I2cExpanderConfig[] = cluster.hardwareModel.i2cExpanders.map((e) => ({
      chipAlias: e.chipAlias,
      chipType: e.chipType as I2cExpanderConfig['chipType'],
      i2cBus: e.i2cBus,
      i2cHexAddr: e.i2cHexAddr,
      intGpio: e.intGpio,
      pgaGain: e.pgaGain,
      dataRateSps: e.dataRateSps,
      channelMap: (e.channelMapJson as Record<string, any>) || {},
    }));

    const payload = buildHwPinMapPayload({
      modelCode: cluster.hardwareModel.modelCode,
      pinMapVersion: cluster.hardwareModel.pinMapVersion,
      mcuFamily: cluster.hardwareModel.mcuFamily as McuFamily,
      pins,
      expanders,
      i2cFreqHz: cluster.hardwareModel.i2cFreqHz,
    });

    const validation = validateHardwarePinMap(
      cluster.hardwareModel.mcuFamily as McuFamily,
      pins,
      expanders
    );

    const serialized = JSON.stringify(payload);
    return {
      payload,
      payloadBytes: Buffer.byteLength(serialized, 'utf8'),
      validation,
    };
  }
}

export const hardwareModelService = new HardwareModelService();
