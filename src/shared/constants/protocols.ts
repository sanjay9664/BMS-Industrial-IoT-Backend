export const SERVER_MODES = ['CLOUD_HOSTED', 'LOCAL_ON_PREM_ONLINE', 'LOCAL_ON_PREM_OFFLINE'] as const;
export type ServerMode = (typeof SERVER_MODES)[number];

export const BRIDGE_STATES = ['CONNECTED', 'BUFFERING', 'DISCONNECTED'] as const;
export type BridgeState = (typeof BRIDGE_STATES)[number];

export const NETWORK_MODES = ['WIFI', '4G_LTE', 'ETHERNET'] as const;
export type NetworkMode = (typeof NETWORK_MODES)[number];

export const PROTOCOL_TYPES = [
  'MODBUS_RTU',
  'MODBUS_TCP',
  'BACNET_IP',
  'BACNET_MSTP',
  'OPC_UA',
  'ONBOARD_IO',
  'THIRD_PARTY',
] as const;
export type ProtocolType = (typeof PROTOCOL_TYPES)[number];

export const TEMPLATE_CATEGORIES = [
  'Energy Meter',
  'AHU',
  'Chiller',
  'DG Set',
  'IO Controller',
  'PLC / Production Machine',
] as const;
export type TemplateCategory = (typeof TEMPLATE_CATEGORIES)[number];

export const ENDIANNESS_OPTIONS = ['ABCD', 'DCBA', 'BADC', 'CDAB'] as const;
export type Endianness = (typeof ENDIANNESS_OPTIONS)[number];

export const EVENT_SOURCES = [
  'LIVE',
  'SD_BULK',
  'THIRD_PARTY',
  'MODBUS_TCP',
  'BACNET',
  'OPC_UA',
] as const;
export type EventSource = (typeof EVENT_SOURCES)[number];

export const COMMAND_STATUSES = ['QUEUED', 'SENT', 'ACKED', 'TIMEOUT'] as const;
export type CommandStatus = (typeof COMMAND_STATUSES)[number];

export const OTA_STATUSES = [
  'PENDING',
  'DOWNLOADING',
  'INSTALLED',
  'ROLLED_BACK',
  'FAILED',
] as const;
export type OtaStatus = (typeof OTA_STATUSES)[number];

export const MCU_FAMILIES = [
  'ESP32-WROOM-32',
  'ESP32-WROVER',
  'ESP32-S3-WROOM',
  'ESP32-C6',
  'Linux-Based Industrial IoT Gateway',
] as const;
export type McuFamily = (typeof MCU_FAMILIES)[number];

export const DIRECTION_MODES = [
  'PASSIVE',
  'INPUT_ONLY',
  'INPUT',
  'INPUT_PULLUP',
  'INPUT_PULLDOWN',
  'OUTPUT',
  'INPUT/OUTPUT',
  'I/O',
  'RX-0',
  'TX-0',
  'RX-2',
  'TX-2',
  'SDA',
  'SCL',
] as const;
export type DirectionMode = (typeof DIRECTION_MODES)[number];

export const BUS_FUNCTIONS = [
  'GND',
  '3V3',
  'RESET',
  'ANALOG INPUT',
  '0/1',
  'UART',
  'I2C',
  'SPI',
  'PWM',
  'NOT USE',
] as const;
export type BusFunction = (typeof BUS_FUNCTIONS)[number];

export const PIN_DATA_TYPES = [
  'PASSIVE',
  'ANALOG',
  'DIGITAL',
  'UART',
  'I2C',
  'SPI',
  '0',
] as const;
export type PinDataType = (typeof PIN_DATA_TYPES)[number];

export const MODBUS_EXCEPTION_CODES: Record<number, string> = {
  0x01: 'Illegal Function',
  0x02: 'Illegal Data Address',
  0x03: 'Illegal Data Value',
  0x04: 'Server Device Failure',
  0x05: 'Acknowledge',
  0x06: 'Server Device Busy',
  0x08: 'Memory Parity Error',
  0x0a: 'Gateway Path Unavailable',
  0x0b: 'Gateway Target Device Failed to Respond',
};
