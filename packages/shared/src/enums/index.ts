export enum UserStatus {
  ACTIVE = 'ACTIVE',
  SUSPENDED = 'SUSPENDED',
  PENDING = 'PENDING'
}

export enum OrganizationStatus {
  ACTIVE = 'ACTIVE',
  SUSPENDED = 'SUSPENDED'
}

export enum MembershipRole {
  OWNER = 'OWNER',
  ADMIN = 'ADMIN',
  MANAGER = 'MANAGER',
  OPERATOR = 'OPERATOR',
  VIEWER = 'VIEWER'
}

export enum MembershipStatus {
  ACTIVE = 'ACTIVE',
  INVITED = 'INVITED',
  REVOKED = 'REVOKED'
}

export enum StorePlatform {
  SHOPIFY = 'SHOPIFY',
  OTHER = 'OTHER'
}

export enum StoreStatus {
  ACTIVE = 'ACTIVE',
  PAUSED = 'PAUSED',
  ARCHIVED = 'ARCHIVED'
}

export enum IntegrationProvider {
  SHOPIFY = 'SHOPIFY',
  CJ_DROPSHIPPING = 'CJ_DROPSHIPPING'
}

export enum IntegrationStatus {
  CONNECTED = 'CONNECTED',
  DISCONNECTED = 'DISCONNECTED',
  ERROR = 'ERROR'
}

export enum RiskLevel {
  LOW = 'LOW',
  MEDIUM = 'MEDIUM',
  HIGH = 'HIGH',
  CRITICAL = 'CRITICAL'
}

export enum ApprovalStatus {
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  CANCELLED = 'CANCELLED',
  EXPIRED = 'EXPIRED'
}

export enum ActorType {
  USER = 'USER',
  SYSTEM = 'SYSTEM',
  AI = 'AI'
}

export enum AuditResult {
  SUCCESS = 'SUCCESS',
  FAILURE = 'FAILURE',
  BLOCKED = 'BLOCKED'
}

export enum JobStatus {
  QUEUED = 'QUEUED',
  RUNNING = 'RUNNING',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
  CANCELLED = 'CANCELLED'
}

export enum ResearchStatus {
  DRAFT = 'DRAFT',
  ANALYZING = 'ANALYZING',
  EVALUATED = 'EVALUATED',
  PENDING_APPROVAL = 'PENDING_APPROVAL',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  ARCHIVED = 'ARCHIVED'
}

export enum SupplierVerificationStatus {
  UNVERIFIED = 'UNVERIFIED',
  PENDING_VERIFICATION = 'PENDING_VERIFICATION',
  VERIFIED = 'VERIFIED',
  SUSPENDED = 'SUSPENDED'
}

export enum ProductDecisionOutcome {
  APPROVED_FOR_CATALOG = 'APPROVED_FOR_CATALOG',
  REJECTED = 'REJECTED',
  REQUEST_ADDITIONAL_SOURCING = 'REQUEST_ADDITIONAL_SOURCING'
}

export enum ScoreDecisionCategory {
  STRONG_CANDIDATE = 'STRONG_CANDIDATE',
  REVIEW_REQUIRED = 'REVIEW_REQUIRED',
  WEAK_CANDIDATE = 'WEAK_CANDIDATE',
  INCOMPLETE = 'INCOMPLETE'
}

