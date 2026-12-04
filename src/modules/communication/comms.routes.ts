import { Router } from 'express';
import { getParam } from '../../common/http';
import { requireAuth, requireRole } from '../../middleware/auth.middleware';
import { commsService } from './comms.service';

export const clusterCommsRouter = Router({ mergeParams: true });
clusterCommsRouter.use(requireAuth);

// Modbus RTU
clusterCommsRouter.get('/modbus-rtu', async (req, res, next) => {
  try {
    const data = await commsService.getModbusRtu(req.auth!.tenantId, getParam(req, 'uuid'));
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

clusterCommsRouter.put('/modbus-rtu', requireRole('ADMIN', 'ENGINEER'), async (req, res, next) => {
  try {
    const data = await commsService.putModbusRtu(req.auth!.tenantId, getParam(req, 'uuid'), req.body);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

clusterCommsRouter.post('/modbus-rtu/scan', requireRole('ADMIN', 'ENGINEER'), async (req, res, next) => {
  try {
    const data = await commsService.scanModbusRtu(req.auth!.tenantId, getParam(req, 'uuid'), req.body);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

// Modbus TCP
clusterCommsRouter.get('/modbus-tcp', async (req, res, next) => {
  try {
    const data = await commsService.getModbusTcp(req.auth!.tenantId, getParam(req, 'uuid'));
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

clusterCommsRouter.post('/modbus-tcp', requireRole('ADMIN', 'ENGINEER'), async (req, res, next) => {
  try {
    const data = await commsService.upsertModbusTcpTarget(req.auth!.tenantId, getParam(req, 'uuid'), req.body);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

clusterCommsRouter.patch('/modbus-tcp', requireRole('ADMIN', 'ENGINEER'), async (req, res, next) => {
  try {
    const data = await commsService.saveModbusTcpConfig(req.auth!.tenantId, getParam(req, 'uuid'), req.body);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

clusterCommsRouter.delete('/modbus-tcp/:targetId', requireRole('ADMIN', 'ENGINEER'), async (req, res, next) => {
  try {
    const data = await commsService.deleteModbusTcpTarget(
      req.auth!.tenantId,
      getParam(req, 'uuid'),
      getParam(req, 'targetId')
    );
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

// BACnet
clusterCommsRouter.get('/bacnet', async (req, res, next) => {
  try {
    const data = await commsService.getBacnet(req.auth!.tenantId, getParam(req, 'uuid'));
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

clusterCommsRouter.put('/bacnet', requireRole('ADMIN', 'ENGINEER'), async (req, res, next) => {
  try {
    const data = await commsService.putBacnet(req.auth!.tenantId, getParam(req, 'uuid'), req.body);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

clusterCommsRouter.post('/bacnet/discover', requireRole('ADMIN', 'ENGINEER'), async (req, res, next) => {
  try {
    const data = await commsService.discoverBacnet(req.auth!.tenantId, getParam(req, 'uuid'), req.body);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

clusterCommsRouter.post('/bacnet/objects', async (req, res, next) => {
  try {
    const data = await commsService.readBacnetObjects(
      req.auth!.tenantId,
      getParam(req, 'uuid'),
      Number(req.body.deviceInstance)
    );
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

// Global comms routes (Modbus TCP test-read & OPC UA endpoints)
export const globalCommsRouter = Router();
globalCommsRouter.use(requireAuth);

globalCommsRouter.post('/modbus-tcp/test-read', async (req, res, next) => {
  try {
    const data = await commsService.testModbusTcpRead(req.body);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

globalCommsRouter.get('/opcua/endpoints', async (req, res, next) => {
  try {
    const data = await commsService.listOpcUaEndpoints(
      req.auth!.tenantId,
      req.query.clusterUuid as string | undefined
    );
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

globalCommsRouter.post('/opcua/endpoints', requireRole('ADMIN', 'ENGINEER'), async (req, res, next) => {
  try {
    const data = await commsService.createOpcUaEndpoint(req.auth!.tenantId, req.body);
    res.status(201).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

globalCommsRouter.patch('/opcua/endpoints/:id', requireRole('ADMIN', 'ENGINEER'), async (req, res, next) => {
  try {
    const data = await commsService.updateOpcUaEndpoint(req.auth!.tenantId, getParam(req, 'id'), req.body);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

globalCommsRouter.delete('/opcua/endpoints/:id', requireRole('ADMIN', 'ENGINEER'), async (req, res, next) => {
  try {
    await commsService.deleteOpcUaEndpoint(req.auth!.tenantId, getParam(req, 'id'));
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

globalCommsRouter.post('/opcua/:id/trust-cert', requireRole('ADMIN', 'ENGINEER'), async (req, res, next) => {
  try {
    const data = await commsService.trustOpcUaServerCert(req.auth!.tenantId, getParam(req, 'id'));
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

globalCommsRouter.post('/opcua/:id/browse', async (req, res, next) => {
  try {
    const data = await commsService.browseOpcUaNodes(req.auth!.tenantId, getParam(req, 'id'));
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

globalCommsRouter.post('/opcua/:id/subscriptions', requireRole('ADMIN', 'ENGINEER'), async (req, res, next) => {
  try {
    const data = await commsService.saveOpcUaSubscriptions(
      req.auth!.tenantId,
      getParam(req, 'id'),
      req.body.items || []
    );
    res.status(201).json({ success: true, data });
  } catch (err) {
    next(err);
  }
});
