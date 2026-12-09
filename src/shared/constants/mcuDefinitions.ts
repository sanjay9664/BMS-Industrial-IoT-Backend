import { McuFamily } from './protocols';

export interface McuPinDescriptor {
  pinNumber: number;
  gpioName: string;
  gpioNum: number | null;
  inputOnly: boolean;
  strapping: boolean;
  flashSpiRestricted?: boolean;
  adcCapable?: boolean;
}

export interface McuSpecs {
  soc: string;
  os: string;
  memory: string;
  storage: string;
  powerInput: string;
  connectivity: string[];
  protocols: string[];
  referenceUrl?: string;
}

export interface LinuxGatewayConfig {
  rs485Enabled: boolean;
  rs485MaxSlaves: number;
  rs485BaudRate: number;
  ethernetSpeed: '10/100 Mbps LAN/WAN';
  ethernetMode: 'DHCP' | 'STATIC_IP';
  cellularLteEnabled: boolean;
  cellularCategory: 'CAT_1' | 'CAT_4';
  cellularFailover: boolean;
  wifiEnabled: boolean;
  convertModbusToJson: boolean;
  offlineBuffering: boolean;
  edgeFiltering: boolean;
  edgeScriptLanguage: 'NONE' | 'PYTHON' | 'CPP';
  edgeScriptEntry: string;
  cloudTarget:
    | 'SOCHIOT_MQTT'
    | 'AWS_IOT_CORE'
    | 'AZURE_IOT'
    | 'GOOGLE_CLOUD'
    | 'THINGSBOARD'
    | 'PRIVATE_MQTT'
    | 'HTTP_REST';
  openVpnEnabled: boolean;
  tls13Enabled: boolean;
  firewallEnabled: boolean;
  powerSupplyRange: string;
  operatingTempRange: string;
  esdSurgeProtection: boolean;
}

export const DEFAULT_LINUX_GATEWAY_CONFIG: LinuxGatewayConfig = {
  rs485Enabled: true,
  rs485MaxSlaves: 30,
  rs485BaudRate: 9600,
  ethernetSpeed: '10/100 Mbps LAN/WAN',
  ethernetMode: 'DHCP',
  cellularLteEnabled: true,
  cellularCategory: 'CAT_1',
  cellularFailover: true,
  wifiEnabled: true,
  convertModbusToJson: true,
  offlineBuffering: true,
  edgeFiltering: true,
  edgeScriptLanguage: 'PYTHON',
  edgeScriptEntry: '/opt/edge/telemetry_filter.py',
  cloudTarget: 'SOCHIOT_MQTT',
  openVpnEnabled: true,
  tls13Enabled: true,
  firewallEnabled: true,
  powerSupplyRange: '5V – 24V DC',
  operatingTempRange: '-6°C to +60°C',
  esdSurgeProtection: true,
};

export interface McuDefinition {
  family: McuFamily;
  displayName: string;
  hasPinMatrix?: boolean;
  totalPins: number;
  inputOnlyGpios: number[];
  strappingGpios: number[];
  pins: McuPinDescriptor[];
  defaultPins?: PinMappingRow[];
  specs?: McuSpecs;
}

const ESP32_WROOM_32_PINS: McuPinDescriptor[] = [
  { pinNumber: 1, gpioName: 'GND', gpioNum: null, inputOnly: false, strapping: false },
  { pinNumber: 2, gpioName: '3V3', gpioNum: null, inputOnly: false, strapping: false },
  { pinNumber: 3, gpioName: 'EN', gpioNum: null, inputOnly: true, strapping: false },
  { pinNumber: 4, gpioName: '36', gpioNum: 36, inputOnly: true, strapping: false, adcCapable: true },
  { pinNumber: 5, gpioName: '39', gpioNum: 39, inputOnly: true, strapping: false, adcCapable: true },
  { pinNumber: 6, gpioName: '34', gpioNum: 34, inputOnly: true, strapping: false, adcCapable: true },
  { pinNumber: 7, gpioName: '35', gpioNum: 35, inputOnly: true, strapping: false, adcCapable: true },
  { pinNumber: 8, gpioName: '32', gpioNum: 32, inputOnly: false, strapping: false, adcCapable: true },
  { pinNumber: 9, gpioName: '33', gpioNum: 33, inputOnly: false, strapping: false, adcCapable: true },
  { pinNumber: 10, gpioName: '25', gpioNum: 25, inputOnly: false, strapping: false, adcCapable: true },
  { pinNumber: 11, gpioName: '26', gpioNum: 26, inputOnly: false, strapping: false, adcCapable: true },
  { pinNumber: 12, gpioName: '27', gpioNum: 27, inputOnly: false, strapping: false, adcCapable: true },
  { pinNumber: 13, gpioName: '14', gpioNum: 14, inputOnly: false, strapping: false, adcCapable: true },
  { pinNumber: 14, gpioName: '12', gpioNum: 12, inputOnly: false, strapping: true, adcCapable: true },
  { pinNumber: 15, gpioName: 'GND', gpioNum: null, inputOnly: false, strapping: false },
  { pinNumber: 16, gpioName: '13', gpioNum: 13, inputOnly: false, strapping: false, adcCapable: true },
  { pinNumber: 17, gpioName: '9', gpioNum: 9, inputOnly: false, strapping: false, flashSpiRestricted: true },
  { pinNumber: 18, gpioName: '10', gpioNum: 10, inputOnly: false, strapping: false, flashSpiRestricted: true },
  { pinNumber: 19, gpioName: '11', gpioNum: 11, inputOnly: false, strapping: false, flashSpiRestricted: true },
  { pinNumber: 20, gpioName: '6', gpioNum: 6, inputOnly: false, strapping: false, flashSpiRestricted: true },
  { pinNumber: 21, gpioName: '7', gpioNum: 7, inputOnly: false, strapping: false, flashSpiRestricted: true },
  { pinNumber: 22, gpioName: '8', gpioNum: 8, inputOnly: false, strapping: false, flashSpiRestricted: true },
  { pinNumber: 23, gpioName: '15', gpioNum: 15, inputOnly: false, strapping: true, adcCapable: true },
  { pinNumber: 24, gpioName: '2', gpioNum: 2, inputOnly: false, strapping: true, adcCapable: true },
  { pinNumber: 25, gpioName: '0', gpioNum: 0, inputOnly: false, strapping: true, adcCapable: true },
  { pinNumber: 26, gpioName: '4', gpioNum: 4, inputOnly: false, strapping: false, adcCapable: true },
  { pinNumber: 27, gpioName: '16', gpioNum: 16, inputOnly: false, strapping: false },
  { pinNumber: 28, gpioName: '17', gpioNum: 17, inputOnly: false, strapping: false },
  { pinNumber: 29, gpioName: '5', gpioNum: 5, inputOnly: false, strapping: true },
  { pinNumber: 30, gpioName: '18', gpioNum: 18, inputOnly: false, strapping: false },
  { pinNumber: 31, gpioName: '19', gpioNum: 19, inputOnly: false, strapping: false },
  { pinNumber: 32, gpioName: 'NC', gpioNum: null, inputOnly: false, strapping: false },
  { pinNumber: 33, gpioName: '21', gpioNum: 21, inputOnly: false, strapping: false },
  { pinNumber: 34, gpioName: 'RXD0', gpioNum: 3, inputOnly: false, strapping: false },
  { pinNumber: 35, gpioName: 'TXD0', gpioNum: 1, inputOnly: false, strapping: false },
  { pinNumber: 36, gpioName: '22', gpioNum: 22, inputOnly: false, strapping: false },
  { pinNumber: 37, gpioName: '23', gpioNum: 23, inputOnly: false, strapping: false },
  { pinNumber: 38, gpioName: 'GND', gpioNum: null, inputOnly: false, strapping: false },
];

export const MCU_DEFINITIONS: Record<McuFamily, McuDefinition> = {
  'ESP32-WROOM-32': {
    family: 'ESP32-WROOM-32',
    displayName: 'ESP32-WROOM-32 (38-Pin)',
    totalPins: 38,
    inputOnlyGpios: [34, 35, 36, 39],
    strappingGpios: [0, 2, 5, 12, 15],
    pins: ESP32_WROOM_32_PINS,
  },
  'ESP32-WROVER': {
    family: 'ESP32-WROVER',
    displayName: 'ESP32-WROVER (PSRAM 38-Pin)',
    totalPins: 38,
    inputOnlyGpios: [34, 35, 36, 39],
    strappingGpios: [0, 2, 5, 12, 15],
    pins: ESP32_WROOM_32_PINS,
  },
  'ESP32-S3-WROOM': {
    family: 'ESP32-S3-WROOM',
    displayName: 'ESP32-S3-WROOM (44-Pin)',
    totalPins: 44,
    inputOnlyGpios: [],
    strappingGpios: [0, 3, 45, 46],
    pins: [
      { pinNumber: 1, gpioName: 'GND', gpioNum: null, inputOnly: false, strapping: false },
      { pinNumber: 2, gpioName: '3V3', gpioNum: null, inputOnly: false, strapping: false },
      { pinNumber: 3, gpioName: 'EN', gpioNum: null, inputOnly: true, strapping: false },
      ...[4, 5, 6, 7, 15, 16, 17, 18, 8, 3, 46, 9, 10, 11, 12, 13, 14, 21, 47, 48, 45, 0, 35, 36, 37, 38, 39, 40, 41, 42, 44, 43, 2, 1].map((g, i) => ({
        pinNumber: i + 4,
        gpioName: String(g),
        gpioNum: g,
        inputOnly: false,
        strapping: [0, 3, 45, 46].includes(g),
        adcCapable: g <= 20,
      })),
    ],
  },
  'ESP32-C6': {
    family: 'ESP32-C6',
    displayName: 'ESP32-C6-WROOM (RISC-V)',
    totalPins: 32,
    inputOnlyGpios: [],
    strappingGpios: [4, 5, 8, 9, 15],
    pins: [
      { pinNumber: 1, gpioName: 'GND', gpioNum: null, inputOnly: false, strapping: false },
      { pinNumber: 2, gpioName: '3V3', gpioNum: null, inputOnly: false, strapping: false },
      { pinNumber: 3, gpioName: 'EN', gpioNum: null, inputOnly: true, strapping: false },
      ...[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 18, 19, 20, 21, 22, 23].map((g, i) => ({
        pinNumber: i + 4,
        gpioName: String(g),
        gpioNum: g,
        inputOnly: false,
        strapping: [4, 5, 8, 9, 15].includes(g),
        adcCapable: g <= 6,
      })),
    ],
  },
  'Linux-Based Industrial IoT Gateway': {
    family: 'Linux-Based Industrial IoT Gateway',
    displayName: 'Linux-Based Industrial IoT Gateway (OpenWrt)',
    hasPinMatrix: false,
    totalPins: 0,
    inputOnlyGpios: [],
    strappingGpios: [],
    pins: [],
    defaultPins: [],
    specs: {
      soc: 'Embedded Linux Processor (OpenWrt Architecture)',
      os: 'Embedded Linux / OpenWrt (Python & C++ Edge Scripting)',
      memory: '128 MB RAM (Offline Buffering & Edge Filtering)',
      storage: 'On-Board Flash Storage',
      powerInput: 'DC 5V – 24V · Temp: -6°C to +60°C · Integrated ESD / Surge Protection',
      connectivity: [
        '4G LTE (Cat 1 / Cat 4 · Micro-SIM)',
        '10/100 Mbps Ethernet (LAN / WAN)',
        'RS-485 Serial (Up to 30 Modbus Slaves)',
        'Wi-Fi (Variant)',
      ],
      protocols: [
        'Modbus RTU → JSON',
        'Modbus TCP/IP',
        'MQTT (AWS / Azure / GCP / ThingsBoard / Private)',
        'HTTP / HTTPS REST',
        'OpenVPN & TLS 1.3',
      ],
      referenceUrl: 'https://www.hashstudioz.com/linux-based-industrial-iot-gateway.html',
    },
  },
};

export interface PinMappingRow {
  pinNumber: number;
  gpioName: string;
  gpioNum: number | null;
  directionMode: string;
  busFunction: string;
  dataType: string;
  logicalTag: string;
  circuitUse: string;
  activeLogic: string;
  defaultState: string;
  notes?: string;
}

export interface I2cExpanderConfig {
  id?: string;
  chipAlias: string;
  chipType: 'PCF8574' | 'PCF8574A' | 'PCF8575' | 'ADS1115' | 'ADS1015';
  i2cBus: number;
  i2cHexAddr: string;
  intGpio?: number | null;
  pgaGain?: string | null;
  dataRateSps?: number | null;
  channelMap: Record<string, any>;
}

/**
 * Reference Seed Hardware Model (PRD Section 10D)
 */
export const REFERENCE_SOCHIOT_CDI_R21_PINS: PinMappingRow[] = [
  { pinNumber: 1, gpioName: 'GND', gpioNum: null, directionMode: 'PASSIVE', busFunction: 'GND', dataType: 'PASSIVE', logicalTag: '', circuitUse: 'Ground Reference', activeLogic: 'N/A', defaultState: 'N/A' },
  { pinNumber: 2, gpioName: '3V3', gpioNum: null, directionMode: 'PASSIVE', busFunction: '3V3', dataType: 'PASSIVE', logicalTag: '', circuitUse: '3.3V Regulated Power Supply', activeLogic: 'N/A', defaultState: 'N/A' },
  { pinNumber: 3, gpioName: 'EN', gpioNum: null, directionMode: 'PASSIVE', busFunction: 'RESET', dataType: '0', logicalTag: '', circuitUse: 'Chip Enable / Hardware Reset', activeLogic: 'ACTIVE_LOW', defaultState: 'HIGH' },
  { pinNumber: 4, gpioName: '36', gpioNum: 36, directionMode: 'INPUT_ONLY', busFunction: 'ANALOG INPUT', dataType: 'ANALOG', logicalTag: 'AI_1', circuitUse: 'AI_1 — For 4–20 mA / 0–10V', activeLogic: 'ACTIVE_HIGH', defaultState: 'FLOAT' },
  { pinNumber: 5, gpioName: '39', gpioNum: 39, directionMode: 'INPUT_ONLY', busFunction: 'ANALOG INPUT', dataType: 'ANALOG', logicalTag: 'AI_2', circuitUse: 'AI_2 — For 4–20 mA / 0–10V', activeLogic: 'ACTIVE_HIGH', defaultState: 'FLOAT' },
  { pinNumber: 6, gpioName: '34', gpioNum: 34, directionMode: 'INPUT_ONLY', busFunction: 'NOT USE', dataType: 'PASSIVE', logicalTag: '', circuitUse: 'Reserved / Unused', activeLogic: 'N/A', defaultState: 'FLOAT' },
  { pinNumber: 7, gpioName: '35', gpioNum: 35, directionMode: 'INPUT_ONLY', busFunction: 'NOT USE', dataType: 'PASSIVE', logicalTag: '', circuitUse: 'Reserved / Unused', activeLogic: 'N/A', defaultState: 'FLOAT' },
  { pinNumber: 8, gpioName: '26', gpioNum: 26, directionMode: 'RX-2', busFunction: 'UART', dataType: 'UART', logicalTag: 'MODBUS_RS485_RX', circuitUse: 'For Modbus RS485 (UART2 RX)', activeLogic: 'ACTIVE_HIGH', defaultState: 'FLOAT' },
  { pinNumber: 9, gpioName: '27', gpioNum: 27, directionMode: 'TX-2', busFunction: 'UART', dataType: 'UART', logicalTag: 'MODBUS_RS485_TX', circuitUse: 'For Modbus RS485 (UART2 TX)', activeLogic: 'ACTIVE_HIGH', defaultState: 'HIGH' },
  { pinNumber: 10, gpioName: '25', gpioNum: 25, directionMode: 'OUTPUT', busFunction: '0/1', dataType: 'DIGITAL', logicalTag: 'HWDT_PULSE', circuitUse: 'For HWDT Pulse (External Watchdog)', activeLogic: 'ACTIVE_HIGH', defaultState: 'LOW' },
  { pinNumber: 11, gpioName: '32', gpioNum: 32, directionMode: 'OUTPUT', busFunction: '0/1', dataType: 'DIGITAL', logicalTag: 'LTE_PWR_KEY', circuitUse: 'For LTE Power Key', activeLogic: 'ACTIVE_HIGH', defaultState: 'LOW' },
  { pinNumber: 12, gpioName: '33', gpioNum: 33, directionMode: 'OUTPUT', busFunction: '0/1', dataType: 'DIGITAL', logicalTag: 'LTE_RST_KEY', circuitUse: 'For LTE Reset Key', activeLogic: 'ACTIVE_HIGH', defaultState: 'LOW' },
  { pinNumber: 13, gpioName: '14', gpioNum: 14, directionMode: 'OUTPUT', busFunction: '0/1', dataType: 'DIGITAL', logicalTag: 'DO_1', circuitUse: 'DO_1 (Digital Output 1)', activeLogic: 'ACTIVE_HIGH', defaultState: 'LOW' },
  { pinNumber: 14, gpioName: '12', gpioNum: 12, directionMode: 'INPUT_PULLUP', busFunction: '0/1', dataType: 'DIGITAL', logicalTag: 'DI_1', circuitUse: 'DI_1 (Digital Input 1)', activeLogic: 'ACTIVE_LOW', defaultState: 'FLOAT' },
  { pinNumber: 16, gpioName: '13', gpioNum: 13, directionMode: 'INPUT_PULLUP', busFunction: '0/1', dataType: 'DIGITAL', logicalTag: 'DI_2', circuitUse: 'DI_2 (Digital Input 2)', activeLogic: 'ACTIVE_LOW', defaultState: 'FLOAT' },
  { pinNumber: 23, gpioName: '15', gpioNum: 15, directionMode: 'OUTPUT', busFunction: '0/1', dataType: 'DIGITAL', logicalTag: 'DO_2', circuitUse: 'DO_2 (Digital Output 2)', activeLogic: 'ACTIVE_HIGH', defaultState: 'LOW' },
  { pinNumber: 24, gpioName: '2', gpioNum: 2, directionMode: 'OUTPUT', busFunction: '0/1', dataType: 'DIGITAL', logicalTag: 'STATUS_LED', circuitUse: 'LED for Status / Network Indication', activeLogic: 'ACTIVE_HIGH', defaultState: 'LOW' },
  { pinNumber: 26, gpioName: '4', gpioNum: 4, directionMode: 'INPUT/OUTPUT', busFunction: '0/1', dataType: 'DIGITAL', logicalTag: 'MODBUS_DE_RE', circuitUse: 'For Modbus Master & Slave (RS485 DE/RE Control)', activeLogic: 'ACTIVE_HIGH', defaultState: 'LOW' },
  { pinNumber: 29, gpioName: '5', gpioNum: 5, directionMode: 'I/O', busFunction: 'SPI', dataType: 'SPI', logicalTag: 'ETH_CS', circuitUse: 'For Ethernet Pin (CS)', activeLogic: 'ACTIVE_LOW', defaultState: 'HIGH' },
  { pinNumber: 30, gpioName: '18', gpioNum: 18, directionMode: 'I/O', busFunction: 'SPI', dataType: 'SPI', logicalTag: 'ETH_SCK', circuitUse: 'For Ethernet Pin (SCK)', activeLogic: 'ACTIVE_HIGH', defaultState: 'LOW' },
  { pinNumber: 31, gpioName: '19', gpioNum: 19, directionMode: 'I/O', busFunction: 'SPI', dataType: 'SPI', logicalTag: 'ETH_MISO', circuitUse: 'For Ethernet Pin (MISO)', activeLogic: 'ACTIVE_HIGH', defaultState: 'FLOAT' },
  { pinNumber: 33, gpioName: '21', gpioNum: 21, directionMode: 'SDA', busFunction: 'I2C', dataType: 'I2C', logicalTag: 'I2C_SDA', circuitUse: 'For I2C Communication (PCF / ADS / RTC Bus)', activeLogic: 'ACTIVE_HIGH', defaultState: 'FLOAT' },
  { pinNumber: 34, gpioName: 'RXD0', gpioNum: 3, directionMode: 'RX-0', busFunction: 'UART', dataType: 'UART', logicalTag: 'MAIN_UART_RX', circuitUse: 'Main UART (Debug / Flashing)', activeLogic: 'ACTIVE_HIGH', defaultState: 'FLOAT' },
  { pinNumber: 35, gpioName: 'TXD0', gpioNum: 1, directionMode: 'TX-0', busFunction: 'UART', dataType: 'UART', logicalTag: 'MAIN_UART_TX', circuitUse: 'Main UART (Debug / Flashing)', activeLogic: 'ACTIVE_HIGH', defaultState: 'HIGH' },
  { pinNumber: 36, gpioName: '22', gpioNum: 22, directionMode: 'SCL', busFunction: 'I2C', dataType: 'I2C', logicalTag: 'I2C_SCL', circuitUse: 'For I2C Communication (PCF / ADS / RTC Bus)', activeLogic: 'ACTIVE_HIGH', defaultState: 'FLOAT' },
  { pinNumber: 37, gpioName: '23', gpioNum: 23, directionMode: 'I/O', busFunction: 'SPI', dataType: 'SPI', logicalTag: 'ETH_MOSI', circuitUse: 'For Ethernet Pin (MOSI)', activeLogic: 'ACTIVE_HIGH', defaultState: 'LOW' },
];
