import { 
  UserStatus, 
  OrganizationStatus, 
  MembershipRole, 
  MembershipStatus,
  StorePlatform,
  StoreStatus,
  IntegrationProvider,
  IntegrationStatus,
  RiskLevel,
  ApprovalStatus,
  ActorType,
  AuditResult,
  JobStatus
} from '../enums';

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: unknown[];
  };
  meta: {
    requestId: string;
    cursor?: string;
    hasMore?: boolean;
    total?: number;
  };
}

export interface UserDto {
  id: string;
  email: string;
  name: string;
  status: UserStatus;
  emailVerifiedAt?: string;
  lastLoginAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface OrganizationDto {
  id: string;
  name: string;
  slug: string;
  ownerId: string;
  status: OrganizationStatus;
  settings: {
    timezone: string;
    defaultCurrency: string;
    defaultLanguage: string;
  };
  createdAt: string;
  updatedAt: string;
}

export interface MembershipDto {
  id: string;
  organizationId: string;
  userId: string;
  role: MembershipRole;
  permissions: string[];
  status: MembershipStatus;
  createdAt: string;
  updatedAt: string;
  user?: UserDto;
  organization?: OrganizationDto;
}

export interface StoreDto {
  id: string;
  organizationId: string;
  name: string;
  slug: string;
  platform: StorePlatform;
  externalStoreId?: string;
  domain?: string;
  market: {
    countryCode: string;
    currency: string;
    language: string;
    timezone: string;
  };
  status: StoreStatus;
  settings: {
    approvalRequiredForPublishing: boolean;
    approvalRequiredForFinancialActions: boolean;
    automationMode: string;
    defaultProfitCurrency: string;
  };
  createdAt: string;
  updatedAt: string;
}

export interface StoreIntegrationDto {
  id: string;
  organizationId: string;
  storeId: string;
  provider: IntegrationProvider;
  status: IntegrationStatus;
  scopes: string[];
  lastSyncAt?: string;
  lastError?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ApprovalRequestDto {
  id: string;
  organizationId: string;
  storeId?: string;
  requestedBy: string;
  actionType: string;
  resourceType: string;
  resourceId?: string;
  payload: Record<string, unknown>;
  payloadHash: string;
  riskLevel: RiskLevel;
  status: ApprovalStatus;
  reviewedBy?: string;
  reviewedAt?: string;
  expiresAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLogDto {
  id: string;
  organizationId: string;
  storeId?: string;
  actorType: ActorType;
  actorId?: string;
  action: string;
  resourceType: string;
  resourceId?: string;
  result: AuditResult;
  metadata: Record<string, unknown>;
  ipAddress?: string;
  createdAt: string;
}

export interface JobDto {
  id: string;
  organizationId: string;
  storeId?: string;
  type: string;
  payload: Record<string, unknown>;
  status: JobStatus;
  attempts: number;
  maxAttempts: number;
  runAt: string;
  lockedAt?: string;
  lockedBy?: string;
  lastError?: string;
  idempotencyKey: string;
  createdAt: string;
  updatedAt: string;
}
