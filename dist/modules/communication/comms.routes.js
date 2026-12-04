"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.globalCommsRouter = exports.clusterCommsRouter = void 0;
const express_1 = require("express");
const http_1 = require("../../common/http");
const auth_middleware_1 = require("../../middleware/auth.middleware");
const comms_service_1 = require("./comms.service");
exports.clusterCommsRouter = (0, express_1.Router)({ mergeParams: true });
exports.clusterCommsRouter.use(auth_middleware_1.requireAuth);
// Modbus RTU
exports.clusterCommsRouter.get('/modbus-rtu', async (req, res, next) => {
    try {
        const data = await comms_service_1.commsService.getModbusRtu(req.auth.tenantId, (0, http_1.getParam)(req, 'uuid'));
        res.json({ success: true, data });
    }
    catch (err) {
        next(err);
    }
});
exports.clusterCommsRouter.put('/modbus-rtu', (0, auth_middleware_1.requireRole)('ADMIN', 'ENGINEER'), async (req, res, next) => {
    try {
        const data = await comms_service_1.commsService.putModbusRtu(req.auth.tenantId, (0, http_1.getParam)(req, 'uuid'), req.body);
        res.json({ success: true, data });
    }
    catch (err) {
        next(err);
    }
});
exports.clusterCommsRouter.post('/modbus-rtu/scan', (0, auth_middleware_1.requireRole)('ADMIN', 'ENGINEER'), async (req, res, next) => {
    try {
        const data = await comms_service_1.commsService.scanModbusRtu(req.auth.tenantId, (0, http_1.getParam)(req, 'uuid'), req.body);
        res.json({ success: true, data });
    }
    catch (err) {
        next(err);
    }
});
// Modbus TCP
exports.clusterCommsRouter.get('/modbus-tcp', async (req, res, next) => {
    try {
        const data = await comms_service_1.commsService.getModbusTcp(req.auth.tenantId, (0, http_1.getParam)(req, 'uuid'));
        res.json({ success: true, data });
    }
    catch (err) {
        next(err);
    }
});
exports.clusterCommsRouter.post('/modbus-tcp', (0, auth_middleware_1.requireRole)('ADMIN', 'ENGINEER'), async (req, res, next) => {
    try {
        const data = await comms_service_1.commsService.upsertModbusTcpTarget(req.auth.tenantId, (0, http_1.getParam)(req, 'uuid'), req.body);
        res.json({ success: true, data });
    }
    catch (err) {
        next(err);
    }
});
exports.clusterCommsRouter.patch('/modbus-tcp', (0, auth_middleware_1.requireRole)('ADMIN', 'ENGINEER'), async (req, res, next) => {
    try {
        const data = await comms_service_1.commsService.saveModbusTcpConfig(req.auth.tenantId, (0, http_1.getParam)(req, 'uuid'), req.body);
        res.json({ success: true, data });
    }
    catch (err) {
        next(err);
    }
});
exports.clusterCommsRouter.delete('/modbus-tcp/:targetId', (0, auth_middleware_1.requireRole)('ADMIN', 'ENGINEER'), async (req, res, next) => {
    try {
        const data = await comms_service_1.commsService.deleteModbusTcpTarget(req.auth.tenantId, (0, http_1.getParam)(req, 'uuid'), (0, http_1.getParam)(req, 'targetId'));
        res.json({ success: true, data });
    }
    catch (err) {
        next(err);
    }
});
// BACnet
exports.clusterCommsRouter.get('/bacnet', async (req, res, next) => {
    try {
        const data = await comms_service_1.commsService.getBacnet(req.auth.tenantId, (0, http_1.getParam)(req, 'uuid'));
        res.json({ success: true, data });
    }
    catch (err) {
        next(err);
    }
});
exports.clusterCommsRouter.put('/bacnet', (0, auth_middleware_1.requireRole)('ADMIN', 'ENGINEER'), async (req, res, next) => {
    try {
        const data = await comms_service_1.commsService.putBacnet(req.auth.tenantId, (0, http_1.getParam)(req, 'uuid'), req.body);
        res.json({ success: true, data });
    }
    catch (err) {
        next(err);
    }
});
exports.clusterCommsRouter.post('/bacnet/discover', (0, auth_middleware_1.requireRole)('ADMIN', 'ENGINEER'), async (req, res, next) => {
    try {
        const data = await comms_service_1.commsService.discoverBacnet(req.auth.tenantId, (0, http_1.getParam)(req, 'uuid'), req.body);
        res.json({ success: true, data });
    }
    catch (err) {
        next(err);
    }
});
exports.clusterCommsRouter.post('/bacnet/objects', async (req, res, next) => {
    try {
        const data = await comms_service_1.commsService.readBacnetObjects(req.auth.tenantId, (0, http_1.getParam)(req, 'uuid'), Number(req.body.deviceInstance));
        res.json({ success: true, data });
    }
    catch (err) {
        next(err);
    }
});
// Global comms routes (Modbus TCP test-read & OPC UA endpoints)
exports.globalCommsRouter = (0, express_1.Router)();
exports.globalCommsRouter.use(auth_middleware_1.requireAuth);
exports.globalCommsRouter.post('/modbus-tcp/test-read', async (req, res, next) => {
    try {
        const data = await comms_service_1.commsService.testModbusTcpRead(req.body);
        res.json({ success: true, data });
    }
    catch (err) {
        next(err);
    }
});
exports.globalCommsRouter.get('/opcua/endpoints', async (req, res, next) => {
    try {
        const data = await comms_service_1.commsService.listOpcUaEndpoints(req.auth.tenantId, req.query.clusterUuid);
        res.json({ success: true, data });
    }
    catch (err) {
        next(err);
    }
});
exports.globalCommsRouter.post('/opcua/endpoints', (0, auth_middleware_1.requireRole)('ADMIN', 'ENGINEER'), async (req, res, next) => {
    try {
        const data = await comms_service_1.commsService.createOpcUaEndpoint(req.auth.tenantId, req.body);
        res.status(201).json({ success: true, data });
    }
    catch (err) {
        next(err);
    }
});
exports.globalCommsRouter.patch('/opcua/endpoints/:id', (0, auth_middleware_1.requireRole)('ADMIN', 'ENGINEER'), async (req, res, next) => {
    try {
        const data = await comms_service_1.commsService.updateOpcUaEndpoint(req.auth.tenantId, (0, http_1.getParam)(req, 'id'), req.body);
        res.json({ success: true, data });
    }
    catch (err) {
        next(err);
    }
});
exports.globalCommsRouter.delete('/opcua/endpoints/:id', (0, auth_middleware_1.requireRole)('ADMIN', 'ENGINEER'), async (req, res, next) => {
    try {
        await comms_service_1.commsService.deleteOpcUaEndpoint(req.auth.tenantId, (0, http_1.getParam)(req, 'id'));
        res.json({ success: true });
    }
    catch (err) {
        next(err);
    }
});
exports.globalCommsRouter.post('/opcua/:id/trust-cert', (0, auth_middleware_1.requireRole)('ADMIN', 'ENGINEER'), async (req, res, next) => {
    try {
        const data = await comms_service_1.commsService.trustOpcUaServerCert(req.auth.tenantId, (0, http_1.getParam)(req, 'id'));
        res.json({ success: true, data });
    }
    catch (err) {
        next(err);
    }
});
exports.globalCommsRouter.post('/opcua/:id/browse', async (req, res, next) => {
    try {
        const data = await comms_service_1.commsService.browseOpcUaNodes(req.auth.tenantId, (0, http_1.getParam)(req, 'id'));
        res.json({ success: true, data });
    }
    catch (err) {
        next(err);
    }
});
exports.globalCommsRouter.post('/opcua/:id/subscriptions', (0, auth_middleware_1.requireRole)('ADMIN', 'ENGINEER'), async (req, res, next) => {
    try {
        const data = await comms_service_1.commsService.saveOpcUaSubscriptions(req.auth.tenantId, (0, http_1.getParam)(req, 'id'), req.body.items || []);
        res.status(201).json({ success: true, data });
    }
    catch (err) {
        next(err);
    }
});
