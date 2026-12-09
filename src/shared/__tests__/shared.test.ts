import { describe, expect, it } from 'vitest';
import {
  buildHwPinMapPayload,
  decodeEventField,
  DEFAULT_LINUX_GATEWAY_CONFIG,
  eventFieldSchema,
  MCU_DEFINITIONS,
  REFERENCE_SOCHIOT_CDI_R21_PINS,
  safeEvaluateExpression,
  validateBitSections,
  validateHardwarePinMap,
  validateMathExpression,
} from '../index';

describe('Safe Math Expression Engine', () => {
  it('evaluates valid arithmetic expressions with x', () => {
    expect(safeEvaluateExpression('(x - 400) * 0.25', 800)).toBe(100);
    expect(safeEvaluateExpression('round(x / 10) + abs(-5)', 247)).toBe(30);
  });

  it('rejects unsafe JavaScript injection attempts', () => {
    expect(validateMathExpression('process.exit(1)').valid).toBe(false);
    expect(validateMathExpression('require("fs")').valid).toBe(false);
    expect(validateMathExpression('(() => 1)()').valid).toBe(false);
    expect(() => safeEvaluateExpression('window.alert(1)', 5)).toThrow();
  });
});

describe('Event Field Decoding Engine (4-Level Precedence)', () => {
  it('1. Boolean Override ignores float, signed, bitSplit, multiplier, customFunction', () => {
    const res = decodeEventField(5, {
      fieldName: 'chiller_run',
      displayName: 'Chiller Run',
      isBoolean: true,
      byteSize: 2,
      isIeeeFloat: true,
      isSigned: true,
      endianness: 'DCBA',
      bitSectionFlag: true,
      multiplier: 100,
      customFunction: 'x + 99',
    });
    expect(res.mode).toBe('BOOLEAN');
    expect(res.value).toBe(true);

    const resZero = decodeEventField(0, {
      fieldName: 'chiller_run',
      displayName: 'Chiller Run',
      isBoolean: true,
      byteSize: 1,
      isIeeeFloat: false,
      isSigned: false,
      endianness: 'ABCD',
      bitSectionFlag: false,
      multiplier: 1,
    });
    expect(resZero.value).toBe(false);
  });

  it('2. Bit Section Split extracts bit ranges and maps state labels', () => {
    const res = decodeEventField(0b0101, {
      fieldName: 'status_word',
      displayName: 'Status Word',
      isBoolean: false,
      byteSize: 2,
      isIeeeFloat: false,
      isSigned: false,
      endianness: 'ABCD',
      bitSectionFlag: true,
      bitSections: [
        { startBit: 0, bitLength: 1, fieldName: 'run', displayName: 'Run', stateLabels: { '0': 'OFF', '1': 'ON' } },
        { startBit: 1, bitLength: 2, fieldName: 'mode', displayName: 'Mode', stateLabels: { '2': 'COOL' } },
      ],
      multiplier: 1,
    });
    expect(res.mode).toBe('BIT_SPLIT');
    expect(res.sections?.[0]).toMatchObject({ fieldName: 'run', value: 1, label: 'ON' });
    expect(res.sections?.[1]).toMatchObject({ fieldName: 'mode', value: 2, label: 'COOL' });
  });

  it('validates bit section overlap and byte_size * 8 bounds', () => {
    expect(
      validateBitSections(
        [
          { startBit: 0, bitLength: 4, fieldName: 'a', displayName: 'A' },
          { startBit: 3, bitLength: 2, fieldName: 'b', displayName: 'B' },
        ],
        2
      ).valid
    ).toBe(false);

    expect(
      validateBitSections([{ startBit: 12, bitLength: 8, fieldName: 'c', displayName: 'C' }], 2).valid
    ).toBe(false);
  });

  it('3. IEEE-754 Float decoding with ABCD and CDAB endianness + multiplier + customFunction', () => {
    // 230.5 in IEEE-754 big-endian = 0x43668000 = 1130790912
    const res = decodeEventField(0x43668000, {
      fieldName: 'voltage_r',
      displayName: 'Voltage R',
      unit: 'V',
      isBoolean: false,
      byteSize: 4,
      isIeeeFloat: true,
      isSigned: false,
      endianness: 'ABCD',
      bitSectionFlag: false,
      multiplier: 1,
      customFunction: 'x + 0.5',
    });
    expect(res.mode).toBe('IEEE_FLOAT');
    expect(res.value).toBe(231);

    // Word-swapped CDAB for 0x43668000 -> bytes 0x80004366
    const resCdab = decodeEventField(0x80004366, {
      fieldName: 'voltage_cdab',
      displayName: 'Voltage CDAB',
      isBoolean: false,
      byteSize: 4,
      isIeeeFloat: true,
      isSigned: false,
      endianness: 'CDAB',
      bitSectionFlag: false,
      multiplier: 1,
    });
    expect(resCdab.value).toBe(230.5);
  });

  it('4. Signed/Unsigned Integer decoding with multiplier and customFunction', () => {
    // 0xFF9C (-100 in int16)
    const res = decodeEventField(0xff9c, {
      fieldName: 'temp_offset',
      displayName: 'Temp Offset',
      isBoolean: false,
      byteSize: 2,
      isIeeeFloat: false,
      isSigned: true,
      endianness: 'ABCD',
      bitSectionFlag: false,
      multiplier: 0.1,
      customFunction: 'x + 30',
    });
    expect(res.mode).toBe('INTEGER');
    expect(res.value).toBe(20);
  });
});

describe('Hardware Pin Mapping Validator & Payload Builder', () => {
  it('validates Reference SochIoT CDI R21 pinout cleanly (with strapping warnings only)', () => {
    const result = validateHardwarePinMap('ESP32-WROOM-32', REFERENCE_SOCHIOT_CDI_R21_PINS, [
      {
        chipAlias: 'PCF_1',
        chipType: 'PCF8574',
        i2cBus: 0,
        i2cHexAddr: '0x20',
        channelMap: { P0: 'DI_3', P1: 'DI_4' },
      },
    ]);
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);
    expect(result.warnings.length).toBeGreaterThan(0); // GPIO 2, 5, 12, 15 strapping advisories
  });

  it('blocks OUTPUT on input-only GPIO 34 and duplicate GPIO assignment', () => {
    const badPins = REFERENCE_SOCHIOT_CDI_R21_PINS.map((p) =>
      p.gpioNum === 34 ? { ...p, directionMode: 'OUTPUT', busFunction: '0/1', logicalTag: 'DO_99' } : p
    );
    const result = validateHardwarePinMap('ESP32-WROOM-32', badPins);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.code === 'INPUT_ONLY_VIOLATION')).toBe(true);
  });

  it('builds exact hw_pinmap payload contract', () => {
    const payload = buildHwPinMapPayload({
      modelCode: 'SOCHIOT_CDI_R21',
      pinMapVersion: 3,
      mcuFamily: 'ESP32-WROOM-32',
      pins: REFERENCE_SOCHIOT_CDI_R21_PINS,
      expanders: [],
    });
    expect(payload.msgType).toBe('hw_pinmap');
    expect(payload.directGpio.di).toHaveLength(2);
    expect(payload.directGpio.do).toHaveLength(2);
    expect(payload.directGpio.ai).toHaveLength(2);
    expect(payload.rs485[0]).toMatchObject({ port: 'UART2', rx: 26, tx: 27, deRe: 4 });
    expect(payload.i2c).toMatchObject({ bus: 0, sda: 21, scl: 22 });
  });

  it('defines Linux-Based Industrial IoT Gateway without bare GPIO pins (appliance ports & config)', () => {
    const def = MCU_DEFINITIONS['Linux-Based Industrial IoT Gateway'];
    expect(def.hasPinMatrix).toBe(false);
    expect(def.totalPins).toBe(0);
    expect(def.pins).toHaveLength(0);

    const result = validateHardwarePinMap('Linux-Based Industrial IoT Gateway', []);
    expect(result.valid).toBe(true);
    expect(result.errors).toHaveLength(0);

    expect(DEFAULT_LINUX_GATEWAY_CONFIG.rs485MaxSlaves).toBe(30);
    expect(DEFAULT_LINUX_GATEWAY_CONFIG.openVpnEnabled).toBe(true);
    expect(DEFAULT_LINUX_GATEWAY_CONFIG.tls13Enabled).toBe(true);
  });

  it('preserves Command Control commandProfiles (C/P & TEXT/MIXED_TEXT) in eventFieldSchema', () => {
    const parsed = eventFieldSchema.parse({
      addressMode: 'FC5',
      registerOrKey: '5,101',
      fieldName: 'ahu_mode_ctrl',
      displayName: 'AHU Mode Control',
      byteSize: 2,
      isCommand: true,
      commandOptions: {
        inputType: 'TOGGLE',
        bacnetPriority: 8,
        requireConfirmation: false,
        commandProfiles: [
          {
            id: 'cmd-1',
            kind: 'TEXT',
            rows: [
              { command: 'ON', commandText: 'CMD_ON', mode: 'C', value: '1' },
              { command: 'OFF', commandText: 'CMD_OFF', mode: 'P', value: '0' },
              { command: 'AUTO', commandText: 'CMD_AUTO', mode: 'C', value: 'AUTO_RUN' },
              { command: 'MANUAL', commandText: 'CMD_MAN', mode: 'P', value: 'MAN_PULSE' },
            ],
          },
          {
            id: 'cmd-2',
            kind: 'MIXED_TEXT',
            rows: [
              { command: 'ON', commandText: 'START_HEX', mode: 'C', value: '0xFF' },
              { command: 'OFF', commandText: 'STOP_HEX', mode: 'C', value: '0x00' },
              { command: 'AUTO', commandText: 'AUTO_JSON', mode: 'P', value: '{"mode":"auto"}' },
              { command: 'MANUAL', commandText: 'MAN_JSON', mode: 'P', value: '{"mode":"manual"}' },
            ],
          },
        ],
      },
    });
    expect(parsed.commandOptions?.commandProfiles).toHaveLength(2);
    expect(parsed.commandOptions?.commandProfiles?.[0].rows[1]).toEqual({
      command: 'OFF',
      commandText: 'CMD_OFF',
      mode: 'P',
      value: '0',
    });
    expect(parsed.commandOptions?.commandProfiles?.[1].kind).toBe('MIXED_TEXT');
  });
});
