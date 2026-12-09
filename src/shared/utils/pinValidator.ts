import { McuFamily } from '../constants/protocols';
import {
  I2cExpanderConfig,
  MCU_DEFINITIONS,
  PinMappingRow,
} from '../constants/mcuDefinitions';

export interface PinValidationIssue {
  severity: 'ERROR' | 'WARNING';
  pinNumber?: number;
  gpioNum?: number | null;
  code: string;
  message: string;
}

export interface PinValidationResult {
  valid: boolean;
  errors: PinValidationIssue[];
  warnings: PinValidationIssue[];
}

const INPUT_ONLY_DISALLOWED_DIRECTIONS = new Set([
  'OUTPUT',
  'INPUT_PULLUP',
  'INPUT_PULLDOWN',
  'INPUT/OUTPUT',
  'I/O',
  'TX-0',
  'TX-2',
  'SCL',
]);

export function validateHardwarePinMap(
  mcuFamily: McuFamily,
  pins: PinMappingRow[],
  expanders: I2cExpanderConfig[] = []
): PinValidationResult {
  const mcuDef = MCU_DEFINITIONS[mcuFamily];
  const errors: PinValidationIssue[] = [];
  const warnings: PinValidationIssue[] = [];

  const activeGpioAssignments = new Map<number, PinMappingRow>();
  const activeLogicalTags = new Map<string, number>();

  let hasI2cSda = false;
  let hasI2cScl = false;
  let hasUart2Rx = false;
  let hasUart2Tx = false;
  let hasSpiSck = false;
  let hasSpiMiso = false;
  let hasSpiMosi = false;
  let hasSpiCs = false;

  for (const row of pins) {
    const isUnused = row.busFunction === 'NOT USE' || row.busFunction === 'GND' || row.busFunction === '3V3' || row.busFunction === 'RESET';

    if (!isUnused && row.gpioNum !== null && row.gpioNum !== undefined) {
      // 1. Duplicate GPIO guard
      const existing = activeGpioAssignments.get(row.gpioNum);
      if (existing) {
        errors.push({
          severity: 'ERROR',
          pinNumber: row.pinNumber,
          gpioNum: row.gpioNum,
          code: 'DUPLICATE_GPIO',
          message: `GPIO ${row.gpioNum} is assigned twice (Pin ${existing.pinNumber} "${existing.logicalTag || existing.busFunction}" and Pin ${row.pinNumber} "${row.logicalTag || row.busFunction}").`,
        });
      } else {
        activeGpioAssignments.set(row.gpioNum, row);
      }

      // 2. MCU-specific Input-Only Pin Guardrail (GPIO 34, 35, 36, 39)
      if (mcuDef && mcuDef.inputOnlyGpios.includes(row.gpioNum)) {
        if (INPUT_ONLY_DISALLOWED_DIRECTIONS.has(row.directionMode)) {
          errors.push({
            severity: 'ERROR',
            pinNumber: row.pinNumber,
            gpioNum: row.gpioNum,
            code: 'INPUT_ONLY_VIOLATION',
            message: `GPIO ${row.gpioNum} on ${mcuFamily} is hardware input-only; "${row.directionMode}" is not supported.`,
          });
        }
        if (['I2C', 'SPI', 'PWM'].includes(row.busFunction)) {
          errors.push({
            severity: 'ERROR',
            pinNumber: row.pinNumber,
            gpioNum: row.gpioNum,
            code: 'INPUT_ONLY_BUS_VIOLATION',
            message: `GPIO ${row.gpioNum} cannot drive ${row.busFunction} output clocks/lines.`,
          });
        }
      }

      // 3. Integrated SPI Flash pins on ESP32-WROOM-32/WROVER (GPIO 6..11)
      const descriptor = mcuDef?.pins.find((p) => p.gpioNum === row.gpioNum);
      if (descriptor?.flashSpiRestricted) {
        errors.push({
          severity: 'ERROR',
          pinNumber: row.pinNumber,
          gpioNum: row.gpioNum,
          code: 'FLASH_SPI_RESTRICTED',
          message: `GPIO ${row.gpioNum} is connected to internal SPI flash on ${mcuFamily} and must remain unused.`,
        });
      }

      // 4. Boot-sensitive strapping pin warning (non-blocking)
      if (mcuDef && mcuDef.strappingGpios.includes(row.gpioNum)) {
        warnings.push({
          severity: 'WARNING',
          pinNumber: row.pinNumber,
          gpioNum: row.gpioNum,
          code: 'STRAPPING_PIN_ADVISORY',
          message: `GPIO ${row.gpioNum} is a boot strapping pin on ${mcuFamily}; verify external pull resistors do not alter boot mode.`,
        });
      }
    }

    // 5. Logical tag uniqueness
    const tag = (row.logicalTag || '').trim();
    if (!isUnused && tag) {
      if (activeLogicalTags.has(tag)) {
        errors.push({
          severity: 'ERROR',
          pinNumber: row.pinNumber,
          gpioNum: row.gpioNum,
          code: 'DUPLICATE_LOGICAL_TAG',
          message: `Logical role "${tag}" is already assigned on Pin ${activeLogicalTags.get(tag)}.`,
        });
      } else {
        activeLogicalTags.set(tag, row.pinNumber);
      }
    }

    // 6. Track bus pairs
    if (row.busFunction === 'I2C') {
      if (row.directionMode === 'SDA' || tag === 'I2C_SDA') hasI2cSda = true;
      if (row.directionMode === 'SCL' || tag === 'I2C_SCL') hasI2cScl = true;
    }
    if (row.busFunction === 'UART' && (row.directionMode === 'RX-2' || tag.includes('RS485_RX'))) {
      hasUart2Rx = true;
    }
    if (row.busFunction === 'UART' && (row.directionMode === 'TX-2' || tag.includes('RS485_TX'))) {
      hasUart2Tx = true;
    }
    if (row.busFunction === 'SPI') {
      if (tag.includes('SCK')) hasSpiSck = true;
      if (tag.includes('MISO')) hasSpiMiso = true;
      if (tag.includes('MOSI')) hasSpiMosi = true;
      if (tag.includes('CS')) hasSpiCs = true;
    }
  }

  // Pair completeness validation
  if (hasI2cSda !== hasI2cScl) {
    errors.push({
      severity: 'ERROR',
      code: 'INCOMPLETE_I2C_PAIR',
      message: 'I2C bus requires both SDA and SCL pins to be assigned.',
    });
  }
  if (hasUart2Rx !== hasUart2Tx) {
    errors.push({
      severity: 'ERROR',
      code: 'INCOMPLETE_UART_PAIR',
      message: 'RS485 / UART2 requires both RX and TX pins to be assigned.',
    });
  }
  if ((hasSpiSck || hasSpiMiso || hasSpiMosi || hasSpiCs) && !(hasSpiSck && hasSpiMiso && hasSpiMosi && hasSpiCs)) {
    errors.push({
      severity: 'ERROR',
      code: 'INCOMPLETE_SPI_BUS',
      message: 'SPI peripheral bus requires SCK, MISO, MOSI, and at least one CS pin.',
    });
  }

  // 7. I2C Expander Address collision check
  const busAddrSet = new Set<string>();
  for (const exp of expanders) {
    const key = `${exp.i2cBus}:${exp.i2cHexAddr.toLowerCase()}`;
    if (busAddrSet.has(key)) {
      errors.push({
        severity: 'ERROR',
        code: 'DUPLICATE_I2C_ADDRESS',
        message: `Duplicate I2C address ${exp.i2cHexAddr} on I2C Bus ${exp.i2cBus} (${exp.chipAlias}).`,
      });
    } else {
      busAddrSet.add(key);
    }
    if (!hasI2cSda || !hasI2cScl) {
      errors.push({
        severity: 'ERROR',
        code: 'MISSING_I2C_BUS_FOR_EXPANDER',
        message: `I2C expander "${exp.chipAlias}" configured, but I2C SDA/SCL pins are not mapped on MCU.`,
      });
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

/**
 * Generates the exact firmware payload contract (`msgType: "hw_pinmap"`) per PRD Section 10E.
 */
export function buildHwPinMapPayload(params: {
  modelCode: string;
  pinMapVersion: number;
  mcuFamily: McuFamily;
  pins: PinMappingRow[];
  expanders: I2cExpanderConfig[];
  i2cFreqHz?: number;
}) {
  const { modelCode, pinMapVersion, mcuFamily, pins, expanders, i2cFreqHz = 100000 } = params;

  const di = pins
    .filter((p) => p.logicalTag.startsWith('DI_') && p.gpioNum !== null)
    .map((p) => ({
      tag: p.logicalTag,
      gpio: p.gpioNum,
      mode: p.directionMode,
      debounceMs: 50,
    }));

  const doPins = pins
    .filter((p) => p.logicalTag.startsWith('DO_') && p.gpioNum !== null)
    .map((p) => ({
      tag: p.logicalTag,
      gpio: p.gpioNum,
      default: p.defaultState === 'HIGH' ? 1 : 0,
    }));

  const ai = pins
    .filter((p) => p.logicalTag.startsWith('AI_') && p.gpioNum !== null)
    .map((p) => ({
      tag: p.logicalTag,
      gpio: p.gpioNum,
      type: p.circuitUse.includes('0–10V') || p.circuitUse.includes('0-10V') ? '0_10V' : '4_20MA',
    }));

  const findGpio = (tag: string) => pins.find((p) => p.logicalTag === tag)?.gpioNum ?? null;

  const rs485Rx = findGpio('MODBUS_RS485_RX');
  const rs485Tx = findGpio('MODBUS_RS485_TX');
  const rs485DeRe = findGpio('MODBUS_DE_RE');

  const spiSck = findGpio('ETH_SCK') ?? findGpio('SPI_SCK');
  const spiMiso = findGpio('ETH_MISO') ?? findGpio('SPI_MISO');
  const spiMosi = findGpio('ETH_MOSI') ?? findGpio('SPI_MOSI');
  const ethCs = findGpio('ETH_CS');
  const sdCs = findGpio('SD_CS');

  const spiDevices: Array<{ type: string; cs: number }> = [];
  if (ethCs !== null) spiDevices.push({ type: 'ETHERNET_W5500', cs: ethCs });
  if (sdCs !== null) spiDevices.push({ type: 'SD_CARD', cs: sdCs });

  const sda = findGpio('I2C_SDA');
  const scl = findGpio('I2C_SCL');

  const pcf = expanders
    .filter((e) => e.chipType.startsWith('PCF'))
    .map((e) => ({
      alias: e.chipAlias,
      chip: e.chipType,
      addr: e.i2cHexAddr,
      intGpio: e.intGpio ?? undefined,
      pins: e.channelMap,
    }));

  const ads = expanders
    .filter((e) => e.chipType.startsWith('ADS'))
    .map((e) => ({
      alias: e.chipAlias,
      chip: e.chipType,
      addr: e.i2cHexAddr,
      pga: e.pgaGain || '4.096V',
      sps: e.dataRateSps || 128,
      channels: e.channelMap,
    }));

  return {
    msgType: 'hw_pinmap' as const,
    hardwareModelCode: modelCode,
    pinMapVersion,
    mcu: mcuFamily,
    directGpio: {
      di,
      do: doPins,
      ai,
      system: {
        hwdtPulse: findGpio('HWDT_PULSE'),
        ltePwrKey: findGpio('LTE_PWR_KEY'),
        lteRstKey: findGpio('LTE_RST_KEY'),
        statusLed: findGpio('STATUS_LED'),
      },
    },
    rs485:
      rs485Rx !== null && rs485Tx !== null
        ? [
            {
              port: 'UART2',
              alias: 'RS485_1',
              rx: rs485Rx,
              tx: rs485Tx,
              deRe: rs485DeRe,
              role: 'MODBUS_RTU_MASTER',
            },
          ]
        : [],
    spi:
      spiSck !== null && spiMiso !== null && spiMosi !== null
        ? {
            bus: 'VSPI',
            sck: spiSck,
            miso: spiMiso,
            mosi: spiMosi,
            devices: spiDevices,
          }
        : null,
    i2c:
      sda !== null && scl !== null
        ? {
            bus: 0,
            sda,
            scl,
            freqHz: i2cFreqHz,
            pcf,
            ads,
          }
        : null,
  };
}
