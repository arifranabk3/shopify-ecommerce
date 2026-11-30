import { Router, Response } from 'express';
import argon2 from 'argon2';
import jwt from 'jsonwebtoken';
import { 
  UserModel, 
  OrganizationModel, 
  MembershipModel 
} from '@elvora/database';
import { 
  registerSchema, 
  loginSchema, 
  changePasswordSchema 
} from '@elvora/validation';
import { 
  MembershipRole, 
  MembershipStatus, 
  UserStatus, 
  slugify, 
  ActorType, 
  AuditResult 
} from '@elvora/shared';
import { AuditEngine } from '@elvora/audit-engine';
import { config } from '../../config/env';
import { sendSuccess, sendError } from '../../middleware/response';
import { authMiddleware, AuthenticatedRequest } from '../../middleware/auth';

export const authRouter = Router();

function createSessionToken(userId: string): string {
  return jwt.sign({ userId }, config.sessionSecret, { expiresIn: '7d' });
}

function setSessionCookie(res: Response, token: string) {
  res.cookie('elvora_session', token, {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: config.cookieSameSite,
    maxAge: 7 * 24 * 60 * 60 * 1000
  });
}

// POST /auth/register
authRouter.post('/register', async (req, res) => {
  const parse = registerSchema.safeParse(req.body);
  if (!parse.success) {
    return sendError(res, 'VALIDATION_ERROR', 'Validation failed', parse.error.errors, 400);
  }

  const { email, password, name } = parse.data;

  const existing = await UserModel.findOne({ email });
  if (existing) {
    return sendError(res, 'USER_EXISTS', 'Email address is already registered', [], 409);
  }

  const passwordHash = await argon2.hash(password);
  const user = new UserModel({
    email,
    passwordHash,
    name,
    status: UserStatus.ACTIVE,
    emailVerifiedAt: new Date()
  });
  await user.save();

  // Create default organization for new user
  const defaultOrgName = `${name}'s Organization`;
  const baseSlug = slugify(name);
  const uniqueSlug = `${baseSlug}-${Math.random().toString(36).substring(2, 7)}`;

  const org = new OrganizationModel({
    name: defaultOrgName,
    slug: uniqueSlug,
    ownerId: user._id,
    settings: {
      timezone: 'UTC',
      defaultCurrency: 'USD',
      defaultLanguage: 'en'
    }
  });
  await org.save();

  // Create membership
  const membership = new MembershipModel({
    organizationId: org._id,
    userId: user._id,
    role: MembershipRole.OWNER,
    permissions: ['*'],
    status: MembershipStatus.ACTIVE
  });
  await membership.save();

  await AuditEngine.record({
    organizationId: org._id,
    actorType: ActorType.USER,
    actorId: user._id,
    action: 'USER_REGISTER',
    resourceType: 'User',
    resourceId: user._id.toString(),
    result: AuditResult.SUCCESS,
    ipAddress: req.ip
  });

  const token = createSessionToken(user._id.toString());
  setSessionCookie(res, token);

  return sendSuccess(res, {
    user: {
      id: user._id.toString(),
      email: user.email,
      name: user.name,
      status: user.status
    },
    organization: {
      id: org._id.toString(),
      name: org.name,
      slug: org.slug
    },
    token
  }, {}, 201);
});

// POST /auth/login
authRouter.post('/login', async (req, res) => {
  const parse = loginSchema.safeParse(req.body);
  if (!parse.success) {
    return sendError(res, 'VALIDATION_ERROR', 'Validation failed', parse.error.errors, 400);
  }

  const { email, password } = parse.data;
  const user = await UserModel.findOne({ email });

  if (!user) {
    return sendError(res, 'INVALID_CREDENTIALS', 'Invalid email or password', [], 401);
  }

  const valid = await argon2.verify(user.passwordHash, password);
  if (!valid) {
    return sendError(res, 'INVALID_CREDENTIALS', 'Invalid email or password', [], 401);
  }

  user.lastLoginAt = new Date();
  await user.save();

  // Fetch user organizations
  const memberships = await MembershipModel.find({
    userId: user._id,
    status: MembershipStatus.ACTIVE
  }).populate('organizationId');

  const token = createSessionToken(user._id.toString());
  setSessionCookie(res, token);

  return sendSuccess(res, {
    user: {
      id: user._id.toString(),
      email: user.email,
      name: user.name,
      status: user.status
    },
    organizations: memberships.map((m: any) => ({
      id: m.organizationId._id.toString(),
      name: m.organizationId.name,
      slug: m.organizationId.slug,
      role: m.role
    })),
    token
  });
});

// POST /auth/logout
authRouter.post('/logout', (req, res) => {
  res.clearCookie('elvora_session');
  return sendSuccess(res, { message: 'Logged out successfully' });
});

// GET /auth/me
authRouter.get('/me', authMiddleware, async (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const memberships = await MembershipModel.find({
    userId: user._id,
    status: MembershipStatus.ACTIVE
  }).populate('organizationId');

  return sendSuccess(res, {
    user: {
      id: user._id.toString(),
      email: user.email,
      name: user.name,
      status: user.status
    },
    organizations: memberships.map((m: any) => ({
      id: m.organizationId._id.toString(),
      name: m.organizationId.name,
      slug: m.organizationId.slug,
      role: m.role
    }))
  });
});

// POST /auth/change-password
authRouter.post('/change-password', authMiddleware, async (req: AuthenticatedRequest, res) => {
  const parse = changePasswordSchema.safeParse(req.body);
  if (!parse.success) {
    return sendError(res, 'VALIDATION_ERROR', 'Validation failed', parse.error.errors, 400);
  }

  const user = req.user!;
  const { currentPassword, newPassword } = parse.data;

  const valid = await argon2.verify(user.passwordHash, currentPassword);
  if (!valid) {
    return sendError(res, 'INVALID_PASSWORD', 'Current password does not match', [], 400);
  }

  user.passwordHash = await argon2.hash(newPassword);
  await user.save();

  return sendSuccess(res, { message: 'Password updated successfully' });
});
