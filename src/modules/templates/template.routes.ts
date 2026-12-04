import { Router } from 'express';
import { getParam } from '../../common/http';
import { requireAuth, requireRole } from '../../middleware/auth.middleware';
import { templateService } from './template.service';

export const templateRouter = Router();
templateRouter.use(requireAuth);

templateRouter.get('/', async (req, res, next) => {
  try {
    const list = await templateService.list(req.auth!.tenantId);
    res.json({ success: true, data: list });
  } catch (err) {
    next(err);
  }
});

templateRouter.post('/', requireRole('ADMIN', 'ENGINEER'), async (req, res, next) => {
  try {
    const created = await templateService.create(req.auth!.tenantId, req.body);
    res.status(201).json({ success: true, data: created });
  } catch (err) {
    next(err);
  }
});

templateRouter.get('/:id', async (req, res, next) => {
  try {
    const template = await templateService.getById(req.auth!.tenantId, getParam(req, 'id'));
    res.json({ success: true, data: template });
  } catch (err) {
    next(err);
  }
});

templateRouter.patch('/:id', requireRole('ADMIN', 'ENGINEER'), async (req, res, next) => {
  try {
    const updated = await templateService.update(req.auth!.tenantId, getParam(req, 'id'), req.body);
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
});

templateRouter.delete('/:id', requireRole('ADMIN'), async (req, res, next) => {
  try {
    await templateService.delete(req.auth!.tenantId, getParam(req, 'id'));
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

templateRouter.post('/:id/modules', requireRole('ADMIN', 'ENGINEER'), async (req, res, next) => {
  try {
    const mod = await templateService.addModule(req.auth!.tenantId, getParam(req, 'id'), req.body);
    res.status(201).json({ success: true, data: mod });
  } catch (err) {
    next(err);
  }
});

export const moduleRouter = Router();
moduleRouter.use(requireAuth);

moduleRouter.patch('/:id', requireRole('ADMIN', 'ENGINEER'), async (req, res, next) => {
  try {
    const mod = await templateService.updateModule(req.auth!.tenantId, getParam(req, 'id'), req.body);
    res.json({ success: true, data: mod });
  } catch (err) {
    next(err);
  }
});

moduleRouter.delete('/:id', requireRole('ADMIN', 'ENGINEER'), async (req, res, next) => {
  try {
    await templateService.deleteModule(req.auth!.tenantId, getParam(req, 'id'));
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

moduleRouter.post('/:id/fields', requireRole('ADMIN', 'ENGINEER'), async (req, res, next) => {
  try {
    const field = await templateService.addField(req.auth!.tenantId, getParam(req, 'id'), req.body);
    res.status(201).json({ success: true, data: field });
  } catch (err) {
    next(err);
  }
});

moduleRouter.patch(
  '/:id/fields/:fieldId',
  requireRole('ADMIN', 'ENGINEER'),
  async (req, res, next) => {
    try {
      const field = await templateService.updateField(
        req.auth!.tenantId,
        getParam(req, 'id'),
        getParam(req, 'fieldId'),
        req.body
      );
      res.json({ success: true, data: field });
    } catch (err) {
      next(err);
    }
  }
);

moduleRouter.delete(
  '/:id/fields/:fieldId',
  requireRole('ADMIN', 'ENGINEER'),
  async (req, res, next) => {
    try {
      await templateService.deleteField(
        req.auth!.tenantId,
        getParam(req, 'id'),
        getParam(req, 'fieldId')
      );
      res.json({ success: true });
    } catch (err) {
      next(err);
    }
  }
);

moduleRouter.post(
  '/:id/fields/import-csv',
  requireRole('ADMIN', 'ENGINEER'),
  async (req, res, next) => {
    try {
      const created = await templateService.bulkImportFieldsCsv(
        req.auth!.tenantId,
        getParam(req, 'id'),
        req.body.csvText
      );
      res.status(201).json({ success: true, data: created });
    } catch (err) {
      next(err);
    }
  }
);

export const fieldRouter = Router();
fieldRouter.use(requireAuth);

fieldRouter.post('/test-expression', (req, res) => {
  const result = templateService.testExpression(req.body);
  res.json({ success: true, data: result });
});
