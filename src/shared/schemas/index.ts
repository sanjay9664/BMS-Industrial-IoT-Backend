import { z } from 'zod';
import {
  ENDIANNESS_OPTIONS,
  MCU_FAMILIES,
  NETWORK_MODES,
  PROTOCOL_TYPES,
  TEMPLATE_CATEGORIES,
} from '../constants/protocols';

export const createClusterSchema = z.object({
  name: z.string().min(2).max(120),
  hwId: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9_-]{6,32}$/, 'Hardware ID must be 6-32 alphanumeric characters (12-char MAC signature standard)'),
  hardwareModelId: z.string().uuid(),
  locationId: z.string().min(1),
  networkMode: z.enum(NETWORK_MODES),
  wifiSsid: z.string().optional().nullable(),
  wifiPassword: z.string().optional().nullable(),
  cellularApn: z.string().optional().nullable(),
  enabledProtocols: z.array(z.enum(PROTOCOL_TYPES)).min(1),
  maxSubDevices: z.number().int().min(1).max(256).default(32),
  mqttSaveIntervalSec: z.number().int().min(1).max(86400).default(30),
  healthReportIntervalSec: z.number().int().min(10).max(86400).default(300),
  enableOnboardIo: z.boolean().default(true),
  enableLocalRuleEngine: z.boolean().default(true),
  scheduledRestartTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Expected HH:MM')
    .optional()
    .nullable(),
  customTopics: z
    .object({
      event: z.string().optional(),
      bulk: z.string().optional(),
      health: z.string().optional(),
      status: z.string().optional(),
    })
    .optional(),
  isVirtualLocalServer: z.boolean().default(false),
});

export const createTemplateSchema = z.object({
  name: z.string().min(2).max(120),
  category: z.enum(TEMPLATE_CATEGORIES),
  protocol: z.enum(PROTOCOL_TYPES),
  description: z.string().max(500).optional().nullable(),
});

export const eventFieldSchema = z.object({
  addressMode: z.string().min(1),
  registerOrKey: z.string().min(1),
  fieldName: z
    .string()
    .min(1)
    .regex(/^[a-z][a-z0-9_]*$/, 'Field name must be snake_case'),
  displayName: z.string().min(1),
  unit: z.string().optional().nullable(),
  isBoolean: z.boolean().default(false),
  byteSize: z.number().int().refine((v) => [1, 2, 4, 8].includes(v), 'Byte size must be 1, 2, 4, or 8').default(2),
  isIeeeFloat: z.boolean().default(false),
  isSigned: z.boolean().default(false),
  endianness: z.enum(ENDIANNESS_OPTIONS).default('ABCD'),
  bitSectionFlag: z.boolean().default(false),
  bitSections: z
    .array(
      z.object({
        startBit: z.number().int().min(0).max(63),
        bitLength: z.number().int().min(1).max(32),
        fieldName: z.string().min(1),
        displayName: z.string().min(1),
        stateLabels: z.record(z.string()).optional(),
      })
    )
    .optional()
    .default([]),
  multiplier: z.number().default(1),
  customFunction: z.string().optional().nullable(),
  covThreshold: z.number().min(0).default(0),
  isCommand: z.boolean().default(false),
  commandOptions: z
    .object({
      inputType: z.enum(['TOGGLE', 'ENUM', 'RANGE']),
      enumOptions: z.array(z.object({ label: z.string(), value: z.number() })).optional(),
      min: z.number().optional(),
      max: z.number().optional(),
      step: z.number().optional(),
      bacnetPriority: z.number().int().min(1).max(16).optional(),
      bacnetRelinquish: z.boolean().optional(),
      requireConfirmation: z.boolean().default(false),
      commandProfiles: z
        .array(
          z.object({
            id: z.string().min(1),
            kind: z.enum(['TEXT', 'MIXED_TEXT']).default('TEXT'),
            title: z.string().optional(),
            rows: z.array(
              z.object({
                command: z.enum(['ON', 'OFF', 'AUTO', 'MANUAL']),
                commandText: z.string().default(''),
                mode: z.enum(['C', 'P']).default('C'),
                value: z.string().default(''),
              })
            ),
          })
        )
        .optional(),
    })
    .optional()
    .nullable(),
});

export const createHardwareModelSchema = z.object({
  name: z.string().min(2).max(150),
  modelCode: z
    .string()
    .min(2)
    .max(64)
    .regex(/^[A-Z0-9_]+$/, 'Model code must be uppercase alphanumeric with underscores'),
  mcuFamily: z.enum(MCU_FAMILIES),
  pcbRevision: z.string().min(1).max(40),
  description: z.string().max(1000).optional().nullable(),
});
