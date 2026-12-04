"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.openApiSpec = void 0;
exports.openApiSpec = {
    openapi: '3.0.3',
    info: {
        title: 'SochIoT Independent BMS & Industrial IoT Platform API',
        version: '2.0.0',
        description: 'Enterprise REST API v1 for Fleet Management, Hardware Pin-Mapping Abstraction, Multi-Protocol Comms (Modbus RTU/TCP, BACnet, OPC UA), Templates, Rules, OTA & Raw Telemetry.',
    },
    servers: [{ url: '/api/v1' }],
    components: {
        securitySchemes: {
            BearerAuth: {
                type: 'http',
                scheme: 'bearer',
                bearerFormat: 'JWT',
            },
        },
    },
    security: [{ BearerAuth: [] }],
    paths: {
        '/auth/login': { post: { tags: ['Auth'], summary: 'Authenticate user and retrieve JWT' } },
        '/dashboard/overview': { get: { tags: ['Dashboard'], summary: 'Fleet overview KPIs & server status' } },
        '/hardware-models': {
            get: { tags: ['Hardware Models'], summary: 'List hardware models' },
            post: { tags: ['Hardware Models'], summary: 'Create hardware model' },
        },
        '/hardware-models/{id}': {
            get: { tags: ['Hardware Models'], summary: 'Get hardware model with pin mappings & I2C expanders' },
            patch: { tags: ['Hardware Models'], summary: 'Update pin mappings & increment pinMapVersion' },
            delete: { tags: ['Hardware Models'], summary: 'Delete unused hardware model' },
        },
        '/hardware-models/{id}/clone': { post: { tags: ['Hardware Models'], summary: 'Clone hardware model' } },
        '/hardware-models/{id}/validate-pins': { post: { tags: ['Hardware Models'], summary: 'Run GPIO/Bus validation engine' } },
        '/hardware-models/import-csv': { post: { tags: ['Hardware Models'], summary: 'Import 6-col pinout CSV' } },
        '/clusters': {
            get: { tags: ['Clusters'], summary: 'List clusters with filters & pagination' },
            post: { tags: ['Clusters'], summary: 'Create cluster' },
        },
        '/clusters/{uuid}': {
            get: { tags: ['Clusters'], summary: 'Get cluster details' },
            patch: { tags: ['Clusters'], summary: 'Update cluster settings' },
            delete: { tags: ['Clusters'], summary: 'Delete cluster' },
        },
        '/clusters/{uuid}/pinmap-payload': { get: { tags: ['Clusters'], summary: 'Preview compiled hw_pinmap JSON' } },
        '/clusters/{uuid}/resync': { post: { tags: ['Clusters'], summary: 'Mark or immediately push resync' } },
        '/clusters/{uuid}/restart': { post: { tags: ['Clusters'], summary: 'Send RESTART command' } },
        '/clusters/{uuid}/comms/modbus-rtu': { get: { tags: ['Comms'] }, put: { tags: ['Comms'] } },
        '/clusters/{uuid}/comms/modbus-rtu/scan': { post: { tags: ['Comms'], summary: 'Run RS485 bus scan' } },
        '/clusters/{uuid}/comms/modbus-tcp': { get: { tags: ['Comms'] }, post: { tags: ['Comms'] } },
        '/comms/modbus-tcp/test-read': { post: { tags: ['Comms'], summary: 'Test Modbus TCP register read' } },
        '/clusters/{uuid}/comms/bacnet': { get: { tags: ['Comms'] }, put: { tags: ['Comms'] } },
        '/clusters/{uuid}/comms/bacnet/discover': { post: { tags: ['Comms'], summary: 'Who-Is/I-Am BACnet discovery' } },
        '/clusters/{uuid}/comms/bacnet/objects': { post: { tags: ['Comms'], summary: 'Read BACnet object list' } },
        '/comms/opcua/endpoints': { get: { tags: ['Comms'] }, post: { tags: ['Comms'] } },
        '/comms/opcua/{id}/trust-cert': { post: { tags: ['Comms'], summary: 'Explicitly trust OPC UA server cert' } },
        '/comms/opcua/{id}/browse': { post: { tags: ['Comms'], summary: 'Browse OPC UA address space' } },
        '/clusters/{uuid}/devices': { get: { tags: ['Devices'] }, post: { tags: ['Devices'] } },
        '/devices/{deviceUuid}/third-party-creds': { post: { tags: ['Devices'] } },
        '/templates': { get: { tags: ['Templates'] }, post: { tags: ['Templates'] } },
        '/fields/test-expression': { post: { tags: ['Templates'], summary: 'Test safe math & decoding' } },
        '/clusters/{uuid}/rules': { get: { tags: ['Rules'] }, post: { tags: ['Rules'] } },
        '/devices/{deviceUuid}/commands': { post: { tags: ['Commands'], summary: 'Dispatch remote device command' } },
        '/commands': { get: { tags: ['Commands'], summary: 'Command audit table' } },
        '/clusters/{uuid}/health': { get: { tags: ['Health'], summary: 'Latest cluster health & command controls' } },
        '/events': { get: { tags: ['Events'], summary: 'Query raw & decoded telemetry events' } },
        '/ota/releases': { get: { tags: ['OTA'] }, post: { tags: ['OTA'], summary: 'Upload signed .bin release' } },
        '/ota/deployments': { get: { tags: ['OTA'] }, post: { tags: ['OTA'], summary: 'Start canary OTA rollout' } },
    },
};
