import { Router } from 'express';
import { 
  OrganizationModel, 
  MembershipModel, 
  UserModel 
} from '@elvora/database';
import { 
  createOrganizationSchema, 
  updateOrganizationSchema 
} from '@elvora/validation';
import { 
  MembershipRole, 
  MembershipStatus, 
  OrganizationStatus, 
  slugify, 
  ActorType, 
  AuditResult 
} from '@elvora/shared';
import { AuditEngine } from '@elvora/audit-engine';
import { sendSuccess, sendError } from '../../middleware/response';
import { authMiddleware, tenantMiddleware, AuthenticatedRequest } from '../../middleware/auth';

export const organizationRouter = Router();

organizationRouter.use(authMiddleware);

// GET /organizations (list current user's organizations)
organizationRouter.get('/', async (req: AuthenticatedRequest, res) => {
  const memberships = await MembershipModel.find({
    userId: req.user!._id,
    status: MembershipStatus.ACTIVE
  }).populate('organizationId');

  const orgs = memberships
    .filter((m: any) => m.organizationId)
    .map((m: any) => ({
      id: m.organizationId._id.toString(),
      name: m.organizationId.name,
      slug: m.organizationId.slug,
      ownerId: m.organizationId.ownerId ? m.organizationId.ownerId.toString() : undefined,
      status: m.organizationId.status || 'ACTIVE',
      role: m.role,
      settings: m.organizationId.settings,
      createdAt: m.organizationId.createdAt,
      updatedAt: m.organizationId.updatedAt
    }));

  return sendSuccess(res, orgs);
});

// POST /organizations (create new organization)
organizationRouter.post('/', async (req: AuthenticatedRequest, res) => {
  const parse = createOrganizationSchema.safeParse(req.body);
  if (!parse.success) {
    return sendError(res, 'VALIDATION_ERROR', 'Validation failed', parse.error.errors, 400);
  }

  const { name, slug, settings } = parse.data;
  const orgSlug = slug || `${slugify(name)}-${Math.random().toString(36).substring(2, 7)}`;

  const existing = await OrganizationModel.findOne({ slug: orgSlug });
  if (existing) {
    return sendError(res, 'SLUG_EXISTS', 'Organization slug already in use', [], 409);
  }

  const org = new OrganizationModel({
    name,
    slug: orgSlug,
    ownerId: req.user!._id,
    status: OrganizationStatus.ACTIVE,
    settings: settings || {
      timezone: 'UTC',
      defaultCurrency: 'USD',
      defaultLanguage: 'en'
    }
  });
  await org.save();

  const membership = new MembershipModel({
    organizationId: org._id,
    userId: req.user!._id,
    role: MembershipRole.OWNER,
    permissions: ['*'],
    status: MembershipStatus.ACTIVE
  });
  await membership.save();

  await AuditEngine.record({
    organizationId: org._id,
    actorType: ActorType.USER,
    actorId: req.user!._id,
    action: 'ORGANIZATION_CREATE',
    resourceType: 'Organization',
    resourceId: org._id.toString(),
    result: AuditResult.SUCCESS,
    ipAddress: req.ip
  });

  return sendSuccess(res, {
    id: org._id.toString(),
    name: org.name,
    slug: org.slug,
    ownerId: org.ownerId ? org.ownerId.toString() : undefined,
    status: org.status,
    settings: org.settings,
    role: MembershipRole.OWNER
  }, {}, 201);
});

// GET /organizations/:id
organizationRouter.get('/:id', tenantMiddleware(), async (req: AuthenticatedRequest, res) => {
  const org = await OrganizationModel.findById(req.params.id);
  if (!org) {
    return sendError(res, 'ORGANIZATION_NOT_FOUND', 'Organization not found', [], 404);
  }

  return sendSuccess(res, {
    id: org._id.toString(),
    name: org.name,
    slug: org.slug,
    ownerId: org.ownerId ? org.ownerId.toString() : undefined,
    status: org.status,
    settings: org.settings,
    createdAt: org.createdAt,
    updatedAt: org.updatedAt
  });
});

// PATCH /organizations/:id
organizationRouter.patch('/:id', tenantMiddleware(['OWNER', 'ADMIN']), async (req: AuthenticatedRequest, res) => {
  const parse = updateOrganizationSchema.safeParse(req.body);
  if (!parse.success) {
    return sendError(res, 'VALIDATION_ERROR', 'Validation failed', parse.error.errors, 400);
  }

  const org = await OrganizationModel.findById(req.params.id);
  if (!org) {
    return sendError(res, 'ORGANIZATION_NOT_FOUND', 'Organization not found', [], 404);
  }

  if (parse.data.name) org.name = parse.data.name;
  if (parse.data.settings) {
    org.settings = { ...org.settings, ...parse.data.settings };
  }

  await org.save();

  await AuditEngine.record({
    organizationId: org._id,
    actorType: ActorType.USER,
    actorId: req.user!._id,
    action: 'ORGANIZATION_UPDATE',
    resourceType: 'Organization',
    resourceId: org._id.toString(),
    result: AuditResult.SUCCESS,
    ipAddress: req.ip
  });

  return sendSuccess(res, org);
});

// GET /organizations/:id/members
organizationRouter.get('/:id/members', tenantMiddleware(), async (req: AuthenticatedRequest, res) => {
  const members = await MembershipModel.find({
    organizationId: req.params.id,
    status: MembershipStatus.ACTIVE
  }).populate('userId', 'name email status');

  return sendSuccess(res, members.map((m: any) => ({
    id: m._id.toString(),
    role: m.role,
    permissions: m.permissions,
    status: m.status,
    user: {
      id: m.userId._id.toString(),
      name: m.userId.name,
      email: m.userId.email
    }
  })));
});
