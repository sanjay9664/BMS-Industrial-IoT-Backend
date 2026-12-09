import { Endianness } from '../constants/protocols';
import { safeEvaluateExpression } from './safeMath';

export interface BitSectionDefinition {
  startBit: number;
  bitLength: number;
  fieldName: string;
  displayName: string;
  stateLabels?: Record<string, string>;
}

export interface EventFieldConfig {
  fieldName: string;
  displayName: string;
  unit?: string | null;
  isBoolean: boolean;
  byteSize: number; // 1 | 2 | 4 | 8
  isIeeeFloat: boolean;
  isSigned: boolean;
  endianness: Endianness;
  bitSectionFlag: boolean;
  bitSections?: BitSectionDefinition[];
  multiplier: number;
  customFunction?: string | null;
}

export interface DecodedSectionResult {
  fieldName: string;
  displayName: string;
  value: number;
  label?: string;
}

export interface DecodedFieldResult {
  fieldName: string;
  displayName: string;
  unit?: string | null;
  value: number | boolean | Record<string, DecodedSectionResult>;
  mode: 'BOOLEAN' | 'BIT_SPLIT' | 'IEEE_FLOAT' | 'INTEGER';
  sections?: DecodedSectionResult[];
}

function reorderBytes(bytes: Uint8Array, endianness: Endianness): Uint8Array {
  const len = bytes.length;
  if (len === 1) return bytes;

  if (len === 2) {
    // 16-bit: ABCD / BADC (big endian) vs DCBA / CDAB (byte-swapped little endian)
    if (endianness === 'DCBA' || endianness === 'BADC') {
      return new Uint8Array([bytes[1], bytes[0]]);
    }
    return new Uint8Array([bytes[0], bytes[1]]);
  }

  if (len === 4) {
    const [a, b, c, d] = bytes;
    switch (endianness) {
      case 'ABCD':
        return new Uint8Array([a, b, c, d]);
      case 'DCBA':
        return new Uint8Array([d, c, b, a]);
      case 'BADC':
        return new Uint8Array([b, a, d, c]);
      case 'CDAB':
        return new Uint8Array([c, d, a, b]);
    }
  }

  if (len === 8) {
    if (endianness === 'DCBA') {
      return new Uint8Array([...bytes].reverse());
    }
    return bytes;
  }

  return bytes;
}

function rawValueToBigEndianBytes(raw: number | bigint, byteSize: number): Uint8Array {
  const buf = new Uint8Array(byteSize);
  let val = typeof raw === 'bigint' ? raw : BigInt(Math.trunc(raw));
  for (let i = byteSize - 1; i >= 0; i--) {
    buf[i] = Number(val & 0xffn);
    val >>= 8n;
  }
  return buf;
}

/**
 * Validates bit sections to guarantee no overlaps and no range exceeding byteSize * 8.
 */
export function validateBitSections(
  sections: BitSectionDefinition[],
  byteSize: number
): { valid: boolean; error?: string } {
  const maxBits = byteSize * 8;
  const usedBits = new Set<number>();

  for (const sec of sections) {
    if (sec.startBit < 0 || sec.bitLength < 1) {
      return { valid: false, error: `Section "${sec.fieldName}" has invalid bit bounds` };
    }
    if (sec.startBit + sec.bitLength > maxBits) {
      return {
        valid: false,
        error: `Section "${sec.fieldName}" exceeds ${maxBits}-bit boundary (${byteSize} bytes)`,
      };
    }
    for (let b = sec.startBit; b < sec.startBit + sec.bitLength; b++) {
      if (usedBits.has(b)) {
        return { valid: false, error: `Bit ${b} overlaps across multiple bit sections` };
      }
      usedBits.add(b);
    }
  }
  return { valid: true };
}

/**
 * PRD Section 3.3 & 20 Strict Read-Time Event Field Decoding Engine.
 *
 * Precedence:
 * 1. is_boolean == true: Ignore all parsing flags except byte_size. Return raw !== 0.
 * 2. Else if bit_section_flag == true: Split raw via (raw >> startBit) & ((1 << bitLength) - 1).
 * 3. Else if is_ieee_float == true: Enforce byte_size = 4, apply endianness, decode IEEE-754 float,
 *    apply multiplier, then evaluate custom_function safely.
 * 4. Else: Decode integer using byte_size, endianness, is_signed, apply multiplier and custom_function.
 */
export function decodeEventField(
  rawInput: number | boolean | string,
  field: EventFieldConfig
): DecodedFieldResult {
  const numericRaw =
    typeof rawInput === 'boolean'
      ? rawInput
        ? 1
        : 0
      : typeof rawInput === 'string'
        ? Number(rawInput)
        : rawInput;

  // 1. Boolean Master Override
  if (field.isBoolean) {
    const mask =
      field.byteSize === 1
        ? 0xff
        : field.byteSize === 2
          ? 0xffff
          : field.byteSize === 4
            ? 0xffffffff
            : Number.MAX_SAFE_INTEGER;
    const masked =
      field.byteSize <= 4 ? (Math.trunc(numericRaw) & mask) !== 0 : numericRaw !== 0;
    return {
      fieldName: field.fieldName,
      displayName: field.displayName,
      unit: field.unit,
      value: masked,
      mode: 'BOOLEAN',
    };
  }

  // 2. Bit Section Split
  if (field.bitSectionFlag) {
    const rawBig = BigInt(Math.trunc(numericRaw));
    const sections = (field.bitSections || []).map((sec) => {
      const mask = (1n << BigInt(sec.bitLength)) - 1n;
      const extracted = Number((rawBig >> BigInt(sec.startBit)) & mask);
      const label = sec.stateLabels?.[String(extracted)];
      return {
        fieldName: sec.fieldName,
        displayName: sec.displayName,
        value: extracted,
        label,
      };
    });

    const sectionMap: Record<string, DecodedSectionResult> = {};
    for (const s of sections) sectionMap[s.fieldName] = s;

    return {
      fieldName: field.fieldName,
      displayName: field.displayName,
      unit: field.unit,
      value: sectionMap,
      mode: 'BIT_SPLIT',
      sections,
    };
  }

  // 3. IEEE-754 Float (enforces byteSize = 4)
  if (field.isIeeeFloat) {
    const bytes = rawValueToBigEndianBytes(numericRaw, 4);
    const ordered = reorderBytes(bytes, field.endianness);
    const view = new DataView(ordered.buffer, ordered.byteOffset, 4);
    let val = view.getFloat32(0, false); // big-endian after reordering
    val = val * (field.multiplier ?? 1);
    if (field.customFunction && field.customFunction.trim()) {
      val = safeEvaluateExpression(field.customFunction, val);
    }
    return {
      fieldName: field.fieldName,
      displayName: field.displayName,
      unit: field.unit,
      value: Number(val.toFixed(6)),
      mode: 'IEEE_FLOAT',
    };
  }

  // 4. Integer Mode
  const byteSize = [1, 2, 4, 8].includes(field.byteSize) ? field.byteSize : 2;
  const bytes = rawValueToBigEndianBytes(numericRaw, byteSize);
  const ordered = reorderBytes(bytes, field.endianness);
  const view = new DataView(ordered.buffer, ordered.byteOffset, byteSize);

  let decodedNum: number;
  if (byteSize === 1) {
    decodedNum = field.isSigned ? view.getInt8(0) : view.getUint8(0);
  } else if (byteSize === 2) {
    decodedNum = field.isSigned ? view.getInt16(0, false) : view.getUint16(0, false);
  } else if (byteSize === 4) {
    decodedNum = field.isSigned ? view.getInt32(0, false) : view.getUint32(0, false);
  } else {
    decodedNum = field.isSigned
      ? Number(view.getBigInt64(0, false))
      : Number(view.getBigUint64(0, false));
  }

  decodedNum = decodedNum * (field.multiplier ?? 1);
  if (field.customFunction && field.customFunction.trim()) {
    decodedNum = safeEvaluateExpression(field.customFunction, decodedNum);
  }

  return {
    fieldName: field.fieldName,
    displayName: field.displayName,
    unit: field.unit,
    value: Number(decodedNum.toFixed(6)),
    mode: 'INTEGER',
  };
}
