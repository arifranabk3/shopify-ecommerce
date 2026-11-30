import { Router } from 'express';
import { StoreModel } from '@elvora/database';
import { 
  createStoreSchema, 
  updateStoreSchema, 
  updateStoreStatusSchema, 
  updateStoreSettingsSchema 
} from '@elvora/validation';
import { 
  slugify, 
  ActorType, 
  AuditResult 
} from '@elvora/shared';
import { AuditEngine } from '@elvora/audit-engine';
import { sendSuccess, sendError } from '../../middleware/response';
import { authMiddleware, tenantMiddleware, storeGuardMiddleware, AuthenticatedRequest } from '../../middleware/auth';

export const storeRouter = Router();

storeRouter.use(authMiddleware);

// GET /stores (list stores in organization with optional search, platform, status, and country filters)
storeRouter.get('/', tenantMiddleware(), async (req: AuthenticatedRequest, res) => {
  const { search, platform, status, country, page = '1', limit = '50' } = req.query as Record<string, string>;

  const filter: Record<string, any> = {
    organizationId: req.organizationId
  };

  if (platform && platform !== 'ALL') {
    filter.platform = platform;
  }

  if (status && status !== 'ALL') {
    filter.status = status;
  }

  if (country && country !== 'ALL') {
    filter['market.countryCode'] = country.toUpperCase();
  }

  if (search && search.trim()) {
    const searchRegex = new RegExp(search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [
      { name: searchRegex },
      { slug: searchRegex },
      { domain: searchRegex }
    ];
  }

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 50));
  const skip = (pageNum - 1) * limitNum;

  const [total, stores] = await Promise.all([
    StoreModel.countDocuments(filter),
    StoreModel.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limitNum)
  ]);

  return sendSuccess(res, stores.map(s => ({
    id: s._id.toString(),
    organizationId: s.organizationId.toString(),
    name: s.name,
    slug: s.slug,
    platform: s.platform,
    externalStoreId: s.externalStoreId,
    domain: s.domain,
    market: s.market,
    status: s.status,
    settings: s.settings,
    createdAt: s.createdAt,
    updatedAt: s.updatedAt
  })), {
    page: pageNum,
    limit: limitNum,
    total,
    pages: Math.ceil(total / limitNum)
  });
});

// POST /stores (create store)
storeRouter.post('/', tenantMiddleware(['OWNER', 'ADMIN', 'MANAGER']), async (req: AuthenticatedRequest, res) => {
  const parse = createStoreSchema.safeParse(req.body);
  if (!parse.success) {
    return sendError(res, 'VALIDATION_ERROR', 'Validation failed', parse.error.errors, 400);
  }

  const { name, slug, platform, externalStoreId, domain, market, settings } = parse.data;
  const storeSlug = slug || slugify(name);

  // Check unique slug within organization
  const existing = await StoreModel.findOne({
    organizationId: req.organizationId,
    slug: storeSlug
  });
  if (existing) {
    return sendError(res, 'STORE_SLUG_EXISTS', 'Store with this name/slug already exists in this organization', [], 409);
  }

  const store = new StoreModel({
    organizationId: req.organizationId,
    name,
    slug: storeSlug,
    platform,
    externalStoreId,
    domain,
    market,
    settings
  });
  await store.save();

  await AuditEngine.record({
    organizationId: req.organizationId!,
    storeId: store._id,
    actorType: ActorType.USER,
    actorId: req.user!._id,
    action: 'STORE_CREATE',
    resourceType: 'Store',
    resourceId: store._id.toString(),
    result: AuditResult.SUCCESS,
    ipAddress: req.ip
  });

  return sendSuccess(res, {
    id: store._id.toString(),
    organizationId: store.organizationId.toString(),
    name: store.name,
    slug: store.slug,
    platform: store.platform,
    externalStoreId: store.externalStoreId,
    domain: store.domain,
    market: store.market,
    status: store.status,
    settings: store.settings,
    createdAt: store.createdAt,
    updatedAt: store.updatedAt
  }, {}, 201);
});

// GET /stores/:id
storeRouter.get('/:id', tenantMiddleware(), storeGuardMiddleware, async (req: AuthenticatedRequest, res) => {
  const store = await StoreModel.findById(req.params.id);
  if (!store) {
    return sendError(res, 'STORE_NOT_FOUND', 'Store not found', [], 404);
  }
  return sendSuccess(res, {
    id: store._id.toString(),
    organizationId: store.organizationId.toString(),
    name: store.name,
    slug: store.slug,
    platform: store.platform,
    externalStoreId: store.externalStoreId,
    domain: store.domain,
    market: store.market,
    status: store.status,
    settings: store.settings,
    createdAt: store.createdAt,
    updatedAt: store.updatedAt
  });
});

// PATCH /stores/:id
storeRouter.patch('/:id', tenantMiddleware(['OWNER', 'ADMIN', 'MANAGER']), storeGuardMiddleware, async (req: AuthenticatedRequest, res) => {
  const parse = updateStoreSchema.safeParse(req.body);
  if (!parse.success) {
    return sendError(res, 'VALIDATION_ERROR', 'Validation failed', parse.error.errors, 400);
  }

  const store = await StoreModel.findById(req.params.id);
  if (!store) {
    return sendError(res, 'STORE_NOT_FOUND', 'Store not found', [], 404);
  }

  if (parse.data.name) store.name = parse.data.name;
  if (parse.data.domain !== undefined) store.domain = parse.data.domain;
  if (parse.data.market) {
    store.market = { ...store.market, ...parse.data.market };
  }

  await store.save();

  await AuditEngine.record({
    organizationId: req.organizationId!,
    storeId: store._id,
    actorType: ActorType.USER,
    actorId: req.user!._id,
    action: 'STORE_UPDATE',
    resourceType: 'Store',
    resourceId: store._id.toString(),
    result: AuditResult.SUCCESS,
    metadata: parse.data,
    ipAddress: req.ip
  });

  return sendSuccess(res, {
    id: store._id.toString(),
    organizationId: store.organizationId.toString(),
    name: store.name,
    slug: store.slug,
    platform: store.platform,
    externalStoreId: store.externalStoreId,
    domain: store.domain,
    market: store.market,
    status: store.status,
    settings: store.settings,
    createdAt: store.createdAt,
    updatedAt: store.updatedAt
  });
});

// PATCH /stores/:id/status
storeRouter.patch('/:id/status', tenantMiddleware(['OWNER', 'ADMIN']), storeGuardMiddleware, async (req: AuthenticatedRequest, res) => {
  const parse = updateStoreStatusSchema.safeParse(req.body);
  if (!parse.success) {
    return sendError(res, 'VALIDATION_ERROR', 'Validation failed', parse.error.errors, 400);
  }

  const store = await StoreModel.findById(req.params.id);
  if (!store) {
    return sendError(res, 'STORE_NOT_FOUND', 'Store not found', [], 404);
  }

  store.status = parse.data.status;
  await store.save();

  await AuditEngine.record({
    organizationId: req.organizationId!,
    storeId: store._id,
    actorType: ActorType.USER,
    actorId: req.user!._id,
    action: 'STORE_STATUS_CHANGE',
    resourceType: 'Store',
    resourceId: store._id.toString(),
    result: AuditResult.SUCCESS,
    metadata: { newStatus: parse.data.status },
    ipAddress: req.ip
  });

  return sendSuccess(res, {
    id: store._id.toString(),
    organizationId: store.organizationId.toString(),
    name: store.name,
    slug: store.slug,
    platform: store.platform,
    externalStoreId: store.externalStoreId,
    domain: store.domain,
    market: store.market,
    status: store.status,
    settings: store.settings,
    createdAt: store.createdAt,
    updatedAt: store.updatedAt
  });
});

// GET /stores/:id/settings
storeRouter.get('/:id/settings', tenantMiddleware(), storeGuardMiddleware, async (req: AuthenticatedRequest, res) => {
  const store = await StoreModel.findById(req.params.id);
  if (!store) {
    return sendError(res, 'STORE_NOT_FOUND', 'Store not found', [], 404);
  }
  return sendSuccess(res, store.settings);
});

// PATCH /stores/:id/settings
storeRouter.patch('/:id/settings', tenantMiddleware(['OWNER', 'ADMIN']), storeGuardMiddleware, async (req: AuthenticatedRequest, res) => {
  const parse = updateStoreSettingsSchema.safeParse(req.body);
  if (!parse.success) {
    return sendError(res, 'VALIDATION_ERROR', 'Validation failed', parse.error.errors, 400);
  }

  const store = await StoreModel.findById(req.params.id);
  if (!store) {
    return sendError(res, 'STORE_NOT_FOUND', 'Store not found', [], 404);
  }

  store.settings = { ...store.settings, ...parse.data };
  await store.save();

  await AuditEngine.record({
    organizationId: req.organizationId!,
    storeId: store._id,
    actorType: ActorType.USER,
    actorId: req.user!._id,
    action: 'STORE_SETTINGS_UPDATE',
    resourceType: 'Store',
    resourceId: store._id.toString(),
    result: AuditResult.SUCCESS,
    metadata: parse.data,
    ipAddress: req.ip
  });

  return sendSuccess(res, store.settings);
});
