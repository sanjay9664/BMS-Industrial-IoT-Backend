import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { DEFAULT_LINUX_GATEWAY_CONFIG, REFERENCE_SOCHIOT_CDI_R21_PINS } from '@sochiot/shared';

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding SochIoT BMS development database...');

  // 1. Default Tenant (Auth Adapter standalone mode)
  const tenant = await prisma.tenant.upsert({
    where: { code: 'SOCHIOT_DEFAULT' },
    update: {},
    create: {
      id: '11111111-1111-4111-8111-111111111111',
      code: 'SOCHIOT_DEFAULT',
      name: 'SochIoT Industrial Operations',
    },
  });

  // 2. Default Admin & Engineer Users
  const adminHash = await bcrypt.hash('SochIoT@2026!', 10);
  await prisma.user.upsert({
    where: { email: 'admin@sochiot.com' },
    update: {},
    create: {
      id: '22222222-2222-4222-8222-222222222222',
      tenantId: tenant.id,
      email: 'admin@sochiot.com',
      name: 'Platform Administrator',
      passwordHash: adminHash,
      role: 'ADMIN',
    },
  });

  // 3. Locations (Location Adapter standalone seed)
  const loc1 = await prisma.location.upsert({
    where: { tenantId_code: { tenantId: tenant.id, code: 'PUNE-PLANT-01' } },
    update: {
      latitude: 18.7606,
      longitude: 73.8636,
      address: 'Chakan MIDC Phase II, Pune, Maharashtra',
    },
    create: {
      id: '33333333-3333-4333-8333-333333333301',
      tenantId: tenant.id,
      code: 'PUNE-PLANT-01',
      name: 'Pune Chakan Manufacturing Plant 01',
      siteType: 'PLANT',
      address: 'Chakan MIDC Phase II, Pune, Maharashtra',
      city: 'Pune',
      latitude: 18.7606,
      longitude: 73.8636,
    },
  });

  const loc2 = await prisma.location.upsert({
    where: { tenantId_code: { tenantId: tenant.id, code: 'BLR-TECHPARK-A' } },
    update: {
      latitude: 12.9716,
      longitude: 77.5946,
      address: 'Outer Ring Road, Bengaluru, Karnataka',
    },
    create: {
      id: '33333333-3333-4333-8333-333333333302',
      tenantId: tenant.id,
      code: 'BLR-TECHPARK-A',
      name: 'Bengaluru Tech Park Tower A (BMS)',
      siteType: 'BUILDING',
      address: 'Outer Ring Road, Bengaluru, Karnataka',
      city: 'Bengaluru',
      latitude: 12.9716,
      longitude: 77.5946,
    },
  });

  // 4. Reference Hardware Model SOCHIOT_CDI_R21 (PRD Section 10D)
  const hwModel = await prisma.hardwareModel.upsert({
    where: { modelCode: 'SOCHIOT_CDI_R21' },
    update: {},
    create: {
      id: '44444444-4444-4444-8444-444444444401',
      modelCode: 'SOCHIOT_CDI_R21',
      name: 'SochIoT CDI-4G-ETH-2DI2DO2AI Rev 2.1',
      mcuFamily: 'ESP32-WROOM-32',
      pcbRevision: 'Rev 2.1',
      pinMapVersion: 3,
      i2cFreqHz: 100000,
      description: 'Reference ESP32-WROOM-32 gateway with W5500 Ethernet, EC200U 4G LTE, MAX485 RS485, and I2C PCF8574/ADS1115 expansion header.',
    },
  });

  const existingPins = await prisma.hardwarePinMapping.count({
    where: { hardwareModelId: hwModel.id },
  });

  if (existingPins === 0) {
    await prisma.hardwarePinMapping.createMany({
      data: REFERENCE_SOCHIOT_CDI_R21_PINS.map((p) => ({
        hardwareModelId: hwModel.id,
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
      })),
    });

    await prisma.hardwareI2cExpander.createMany({
      data: [
        {
          hardwareModelId: hwModel.id,
          chipAlias: 'PCF_1',
          chipType: 'PCF8574',
          i2cBus: 0,
          i2cHexAddr: '0x20',
          channelMapJson: { P0: 'DI_3', P1: 'DI_4', P4: 'DO_3', P5: 'DO_4' },
        },
        {
          hardwareModelId: hwModel.id,
          chipAlias: 'ADS_1',
          chipType: 'ADS1115',
          i2cBus: 0,
          i2cHexAddr: '0x48',
          pgaGain: '4.096V',
          dataRateSps: 128,
          channelMapJson: { AIN0: { tag: 'AI_3', type: '4_20MA', shuntOhm: 150 } },
        },
      ],
    });
  }

  // 4b. Pre-seeded Linux-Based Industrial IoT Gateway Hardware Model (OpenWrt, no bare GPIO pins)
  await prisma.hardwareModel.upsert({
    where: { modelCode: 'HASHSTUDIOZ_LINUX_GW_V1' },
    update: {
      gatewayConfigJson: DEFAULT_LINUX_GATEWAY_CONFIG as any,
    },
    create: {
      id: '44444444-4444-4444-8444-444444444402',
      modelCode: 'HASHSTUDIOZ_LINUX_GW_V1',
      name: 'Linux-Based Industrial IoT Gateway',
      mcuFamily: 'Linux-Based Industrial IoT Gateway',
      pcbRevision: 'Rev 1.0',
      pinMapVersion: 1,
      i2cFreqHz: 100000,
      gatewayConfigJson: DEFAULT_LINUX_GATEWAY_CONFIG as any,
      description:
        'Embedded Linux / OpenWrt Industrial IoT Gateway (128 MB RAM, RS-485 up to 30 Modbus slaves, 10/100 LAN/WAN, 4G LTE Cat 1/4, OpenVPN, TLS 1.3)',
    },
  });

  // Ensure Linux-Based Industrial IoT Gateway models never retain bare MCU GPIO pin rows
  await prisma.hardwarePinMapping.deleteMany({
    where: {
      hardwareModel: { mcuFamily: 'Linux-Based Industrial IoT Gateway' },
    },
  });

  // 5. Reference Device Templates (Energy Meter Modbus RTU & AHU BACnet)
  const emTemplate = await prisma.deviceTemplate.upsert({
    where: { id: '55555555-5555-4555-8555-555555555501' },
    update: {},
    create: {
      id: '55555555-5555-4555-8555-555555555501',
      tenantId: tenant.id,
      name: 'Schneider EM6400NG Energy Meter',
      category: 'Energy Meter',
      protocol: 'MODBUS_RTU',
      version: 2,
      description: '3-Phase Multifunction Energy Meter via RS485 Modbus RTU',
      modules: {
        create: [
          {
            id: '66666666-6666-4666-8666-666666666601',
            modNumber: 4807,
            name: 'M1 - Electrical Parameters',
            moduleType: 'MODBUS_RTU',
            subType: 'TELEMETRY',
            pollIntervalSec: 5,
            mqttPublishIntervalSec: 30,
            fields: {
              create: [
                {
                  addressMode: 'FC3',
                  registerOrKey: '3,4196',
                  fieldName: 'avg_voltage_ll',
                  displayName: 'Line-to-Line Voltage',
                  unit: 'V',
                  isBoolean: false,
                  byteSize: 4,
                  isIeeeFloat: true,
                  isSigned: false,
                  endianness: 'ABCD',
                  multiplier: 1.0,
                },
                {
                  addressMode: 'FC3',
                  registerOrKey: '3,6100',
                  fieldName: 'total_active_power',
                  displayName: 'Total Active Power',
                  unit: 'kW',
                  isBoolean: false,
                  byteSize: 4,
                  isIeeeFloat: true,
                  isSigned: false,
                  endianness: 'ABCD',
                  multiplier: 1.0,
                },
                {
                  addressMode: 'FC3',
                  registerOrKey: '3,6108',
                  fieldName: 'frequency_hz',
                  displayName: 'Grid Frequency',
                  unit: 'Hz',
                  isBoolean: false,
                  byteSize: 2,
                  isIeeeFloat: false,
                  isSigned: false,
                  endianness: 'ABCD',
                  multiplier: 0.05,
                },
              ],
            },
          },
        ],
      },
    },
  });

  const ahuTemplate = await prisma.deviceTemplate.upsert({
    where: { id: '55555555-5555-4555-8555-555555555502' },
    update: {},
    create: {
      id: '55555555-5555-4555-8555-555555555502',
      tenantId: tenant.id,
      name: 'BMS AHU Controller Standard',
      category: 'AHU',
      protocol: 'BACNET_IP',
      version: 1,
      description: 'BACnet/IP Air Handling Unit Controller with Supply Temp & Fan Command',
      modules: {
        create: [
          {
            id: '66666666-6666-4666-8666-666666666602',
            modNumber: 1,
            name: 'BACnet Points',
            moduleType: 'BACNET',
            subType: 'HVAC',
            pollIntervalSec: 10,
            mqttPublishIntervalSec: 30,
            fields: {
              create: [
                {
                  addressMode: 'AI',
                  registerOrKey: 'AI:101:Present_Value',
                  fieldName: 'supply_air_temp',
                  displayName: 'Supply Air Temperature',
                  unit: '°C',
                  byteSize: 4,
                  isIeeeFloat: true,
                  endianness: 'ABCD',
                  multiplier: 1.0,
                },
                {
                  addressMode: 'BO',
                  registerOrKey: 'BO:1:Present_Value',
                  fieldName: 'ahu_fan_cmd',
                  displayName: 'AHU Fan Command',
                  isBoolean: true,
                  byteSize: 1,
                  isCommand: true,
                  commandOptionsJson: {
                    inputType: 'TOGGLE',
                    bacnetPriority: 8,
                    bacnetRelinquish: true,
                    requireConfirmation: true,
                  },
                },
              ],
            },
          },
        ],
      },
    },
  });

  // 6. Sample Clusters & Sub-Devices for Dev Environment
  const cluster = await prisma.cluster.upsert({
    where: { hwId: '20e7c8e7df3c' },
    update: {},
    create: {
      gatewayUuid: 'aba9bae9-7e31-4f50-9c7a-7dca5ecf738b',
      tenantId: tenant.id,
      locationId: loc1.id,
      hardwareModelId: hwModel.id,
      name: 'MN309-Plant-Gateway',
      hwId: '20e7c8e7df3c',
      status: 'ONLINE',
      networkMode: 'ETHERNET',
      enabledProtocols: ['MODBUS_RTU', 'ONBOARD_IO'],
      settingsVersion: 5,
      pinMapVersion: 3,
      appliedSettingsVersion: 5,
      appliedPinMapVersion: 3,
      resyncRequired: false,
      pinmapResyncRequired: false,
      lastSeenAt: new Date(),
    },
  });

  await prisma.clusterCommProfile.upsert({
    where: { clusterUuid_protocolType: { clusterUuid: cluster.gatewayUuid, protocolType: 'MODBUS_RTU' } },
    update: {},
    create: {
      clusterUuid: cluster.gatewayUuid,
      protocolType: 'MODBUS_RTU',
      enabled: true,
      hwUartRef: 'RS485_1',
      configJson: {
        operatingMode: 'MASTER',
        baudRate: 9600,
        dataBits: 8,
        parity: 'NONE',
        stopBits: 1,
        responseTimeoutMs: 1000,
        interFrameDelayMs: 50,
        retries: 2,
        coalescingEnabled: true,
        maxRegisters: 60,
      },
    },
  });

  await prisma.device.upsert({
    where: { deviceUuid: '7e5bfbbe-8fd1-4f3a-a216-fd704d7d5617' },
    update: {},
    create: {
      deviceUuid: '7e5bfbbe-8fd1-4f3a-a216-fd704d7d5617',
      clusterUuid: cluster.gatewayUuid,
      templateId: emTemplate.id,
      onboardingMode: 'NATIVE',
      hwId: '20e7c8e7df3c5',
      name: 'Chiller Energy Meter 01',
      protocolBindingJson: { port: 'RS485_1', slaveId: 5 },
      settingsVersion: 2,
      resyncRequired: false,
      status: 'ONLINE',
      lastSeenAt: new Date(),
    },
  });

  await prisma.deviceHealthLatest.upsert({
    where: { clusterUuid: cluster.gatewayUuid },
    update: {
      gpsLat: 18.7606,
      gpsLng: 73.8636,
    },
    create: {
      clusterUuid: cluster.gatewayUuid,
      totalFreeRamKb: 142,
      psramFreeKb: 3820,
      internalDramFreeKb: 64,
      sdCardMounted: true,
      sdFreeSpaceMb: 14280,
      sdFreeSpacePct: 89.2,
      pendingOfflineEvents: 0,
      eventsDbStatus: 'HEALTHY',
      batteryVoltageMv: 4120,
      batteryPct: 96,
      networkMode: 'ETHERNET',
      signalRssiDbm: -52,
      ipAddress: '192.168.10.45',
      firmwareVersion: '2.0.0',
      hardwareModelCode: 'SOCHIOT_CDI_R21',
      appliedPinMapVersion: 3,
      i2cDetectedAddressesJson: ['0x20', '0x48'],
      uptimeSec: 184320,
      restartCounter: 2,
      lastRestartReason: 'POWER_ON_RESET',
      scheduledRestartTime: '03:00',
      gpsLat: 18.7606,
      gpsLng: 73.8636,
    },
  });

  // Unused loc2/ahuTemplate suppress unused warning
  void loc2;
  void ahuTemplate;
  console.log('Seed completed successfully.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
