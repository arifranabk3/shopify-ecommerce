export interface User {
  id: string;
  name: string;
  email: string;
}

export interface Organization {
  id: string;
  name: string;
  slug: string;
  role: string;
}

export interface Store {
  id: string;
  name: string;
  slug: string;
  platform: string;
  domain?: string;
  externalStoreId?: string;
  status: string;
  market: {
    countryCode: string;
    currency: string;
    language: string;
    timezone?: string;
  };
  settings?: {
    approvalRequiredForPublishing?: boolean;
    approvalRequiredForFinancialActions?: boolean;
    automationMode?: string;
    defaultProfitCurrency?: string;
  };
  createdAt: string;
  updatedAt: string;
}

export interface ApprovalRequest {
  id: string;
  organizationId: string;
  actionType: string;
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED' | 'EXPIRED';
  resourceType: string;
  resourceId: string;
  payload: Record<string, any>;
  payloadHash: string;
  requestedBy?: { name?: string; email?: string } | string;
  reviewedBy?: { name?: string; email?: string } | string;
  reviewedAt?: string;
  reviewNotes?: string;
  expiresAt: string;
  storeId?: { id?: string; name?: string; slug?: string } | string;
  createdAt: string;
  updatedAt: string;
}

export interface ActivityLog {
  id: string;
  organizationId: string;
  actorType: 'USER' | 'AI' | 'SYSTEM';
  actorId?: { name?: string; email?: string } | string;
  action: string;
  resourceType: string;
  resourceId?: string;
  result: 'SUCCESS' | 'BLOCKED' | 'FAILED';
  metadata?: Record<string, any>;
  storeId?: { id?: string; name?: string; slug?: string } | string;
  ipAddress?: string;
  createdAt: string;
}

export interface ProductResearchItem {
  _id?: string;
  id: string;
  organizationId: string;
  storeId?: { _id?: string; id?: string; name?: string; slug?: string; market?: any } | string;
  title: string;
  description?: string;
  category: string;
  productUrl?: string;
  imageUrls?: string[];
  targetMarket?: {
    countryCode?: string;
    currency?: string;
    language?: string;
  };
  researchStatus: 'DRAFT' | 'ANALYZING' | 'EVALUATED' | 'WATCHLIST' | 'PROMOTED' | 'PENDING_APPROVAL' | 'REJECTED' | 'ARCHIVED';
  createdBy?: { name?: string; email?: string } | string;
  updatedBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface VerificationChecklistItem {
  verified: boolean;
  notes?: string;
  verifiedAt?: string;
  verifiedBy?: string;
}

export interface SupplierVerificationChecklist {
  websiteAndIdentity?: VerificationChecklistItem;
  contactInformation?: VerificationChecklistItem;
  warehouseLocations?: VerificationChecklistItem;
  productCatalogue?: VerificationChecklistItem;
  variantAvailability?: VerificationChecklistItem;
  shippingInformation?: VerificationChecklistItem;
  deliveryEstimates?: VerificationChecklistItem;
  communicationHistory?: VerificationChecklistItem;
}

export interface SupplierVerificationEvidence {
  evidenceSource: string;
  verificationDate: string;
  verifiedBy?: { _id?: string; name?: string; email?: string } | string;
  expirationDate?: string;
  verificationNotes?: string;
  checklist?: SupplierVerificationChecklist;
}

export interface SupplierPerformanceMetrics {
  ordersPlaced: number;
  ordersFulfilled: number;
  onTimeDeliveryRate: number | null;
  cancellationRate: number | null;
  refundRate: number | null;
  qualityComplaints: number;
  averageFulfillmentTimeDays: number | null;
  lastCalculatedAt?: string;
}

export interface SupplierItem {
  _id?: string;
  id: string;
  organizationId: string;
  name: string;
  website?: string;
  country: string;
  contactInformation?: {
    email?: string;
    phone?: string;
    contactPerson?: string;
    address?: string;
  };
  supplierType?: 'DIRECT_FACTORY' | 'WHOLESALER' | 'DROPSHIPPING_AGENT' | 'DISTRIBUTOR' | 'TRADING_COMPANY';
  warehouseLocations?: Array<{
    country: string;
    city?: string;
    isPrimary?: boolean;
    fulfillmentLeadDays?: number;
  }>;
  verificationStatus: 'VERIFIED' | 'PENDING' | 'PENDING_VERIFICATION' | 'UNVERIFIED' | 'REJECTED' | 'SUSPENDED';
  verificationEvidence?: SupplierVerificationEvidence;
  performanceMetrics?: SupplierPerformanceMetrics;
  internalNotes?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SupplierProductItem {
  _id?: string;
  id: string;
  organizationId: string;
  storeId?: string;
  researchId: string;
  supplierId: {
    _id?: string;
    id?: string;
    name?: string;
    country?: string;
    website?: string;
    verificationStatus?: string;
    contactInformation?: any;
  } | string;
  supplierProductUrl?: string;
  supplierSku?: string;
  variantInformation?: {
    color?: string;
    size?: string;
    material?: string;
    specifications?: Record<string, any>;
  };
  productCost?: number | null;
  currency: string;
  stockQuantity?: number | null;
  shippingCost?: number | null;
  shippingCurrency: string;
  deliveryEstimate?: {
    minDays?: number | null;
    maxDays?: number | null;
    shippingMethod?: string;
  } | null;
  stockVerifiedAt?: string | null;
  costVerifiedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProductCostAnalysisItem {
  _id?: string;
  id: string;
  organizationId: string;
  storeId?: string;
  researchId: string;
  supplierProductId?: string;
  sellingPrice: number;
  productCost: number;
  shippingCost: number;
  additionalCosts?: {
    packaging?: number;
    dutyTariff?: number;
    gatewayFees?: number;
    estimatedVatTax?: number;
    other?: number;
  };
  totalLandedCost: number;
  grossProfit: number;
  grossMarginPercentage: number;
  currency: string;
  breakEvenRoas?: number | null;
  calculatedAt: string;
}

export interface FactorScoreDetail {
  score: number | null;
  weight: number;
  weightedScore: number | null;
  isKnown: boolean;
  evidence: string;
  freshness?: {
    lastVerifiedAt?: string | null;
    isStale?: boolean;
    daysSinceVerification?: number | null;
  };
}

export interface ProductScoreItem {
  _id?: string;
  id: string;
  organizationId: string;
  storeId?: string;
  researchId: string;
  scoringVersion: string;
  score: number;
  factorScores: {
    profitability: number | null;
    supplierReliability: number | null;
    deliverySpeed: number | null;
    stockAvailability: number | null;
    differentiation: number | null;
    marketDemand: number | null;
    competitionLevel: number | null;
  };
  factorDetails?: {
    grossMargin: FactorScoreDetail;
    supplierReliability: FactorScoreDetail;
    deliveryTime: FactorScoreDetail;
    stockAvailability: FactorScoreDetail;
    productDifferentiation: FactorScoreDetail;
    marketDemand: FactorScoreDetail;
    competition: FactorScoreDetail;
  };
  evidence?: {
    profitabilitySource: string;
    supplierSource: string;
    deliverySource: string;
    stockSource: string;
    differentiationSource: string;
    demandSource: string;
    competitionSource: string;
  };
  confidenceLevel: number;
  missingInformation: string[];
  calculatedAt: string;
}

export interface ProductDecisionItem {
  _id?: string;
  id: string;
  organizationId: string;
  storeId?: string;
  researchId: string;
  decision: 'APPROVED_FOR_CATALOG' | 'REQUIRES_MORE_DATA' | 'REJECTED' | 'WATCHLIST';
  reason: string;
  decidedBy?: { _id?: string; name?: string; email?: string } | string;
  approvalRequestId?: { _id?: string; status?: string; riskLevel?: string } | string;
  createdAt: string;
}

export interface ScoringConfigItem {
  version: string;
  weights: {
    grossMargin: number;
    supplierReliability: number;
    deliveryTime: number;
    stockAvailability: number;
    productDifferentiation: number;
    marketDemand: number;
    competition: number;
  };
  thresholds: {
    strongCandidateMin: number;
    reviewRequiredMin: number;
    minEvidenceCoverageForRecommendation: number;
  };
  stockStalenessDaysThreshold?: number;
}

export interface SupplierReliabilityEvaluation {
  hasEnoughData: boolean;
  score: number | null;
  confidence: number;
  sampleSize: number;
  calculationVersion: string;
  evaluatedAt: string;
  isStale: boolean;
  riskFlags: Array<
    | 'NO_ORDER_HISTORY'
    | 'INSUFFICIENT_SAMPLE'
    | 'HIGH_CANCELLATION_RATE'
    | 'HIGH_REFUND_RATE'
    | 'QUALITY_COMPLAINTS_PRESENT'
    | 'STALE_PERFORMANCE_DATA'
  >;
  metricsSummary: {
    ordersPlaced: number;
    ordersFulfilled: number;
    fulfillmentRate: number | null;
    onTimeDeliveryRate: number | null;
    cancellationRate: number | null;
    refundRate: number | null;
    qualityComplaints: number;
    averageFulfillmentTimeDays: number | null;
  };
}

export interface SourcingCandidateEvaluation {
  candidateId: string;
  supplierId: string;
  supplierName: string;
  verificationStatus: string;
  reliabilityScore: number | null;
  reliabilityConfidence: number;
  reliabilitySampleSize: number;
  landedCost: number;
  currency: string;
  stockQuantity: number | null;
  isStockVerified: boolean;
  deliveryDaysEstimate: number | null;
  compositeSourcingScore: number;
  pros: string[];
  cons: string[];
  riskWarnings: string[];
}

export interface SourcingRecommendation {
  recommendedCandidateId: string | null;
  recommendedSupplierId: string | null;
  recommendedSupplierName: string | null;
  primaryRationale: string;
  allCandidates: SourcingCandidateEvaluation[];
  humanAuthorizationRequired: boolean;
  generatedAt: string;
}

export interface SupplierRiskAssessmentItem {
  category: string;
  level: 'LOW' | 'MEDIUM' | 'HIGH' | 'UNKNOWN';
  evidence: string;
  lastVerifiedDate: string | null;
  explanation: string;
  recommendedMitigation: string;
}

export interface SupplierRiskProfile {
  supplierId: string;
  supplierName: string;
  overallRiskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'UNKNOWN';
  assessedAt: string;
  assessmentVersion: string;
  risks: SupplierRiskAssessmentItem[];
  highRiskCount: number;
  mediumRiskCount: number;
  lowRiskCount: number;
  unknownRiskCount: number;
  summary: string;
}

export interface SourcingDecisionItem {
  _id?: string;
  id: string;
  organizationId: string;
  storeId?: string;
  researchId: string;
  selectedSupplierId: {
    _id?: string;
    id?: string;
    name?: string;
    country?: string;
    verificationStatus?: string;
  } | string;
  selectedSupplierProductId: string;
  supplierName: string;
  status: 'DRAFT' | 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED' | 'EXPIRED';
  sellingPrice: number;
  productCost: number;
  shippingCost: number;
  landedCost: number;
  currency: string;
  expectedGrossMargin: number;
  supplierReliabilityScore: number | null;
  supplierReliabilityConfidence: number;
  supplierSampleSize: number;
  riskAssessmentSnapshot: SupplierRiskProfile;
  overallRiskLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'UNKNOWN';
  decisionReason: string;
  decidedBy: { _id?: string; name?: string; email?: string } | string;
  approvalRequestId?: { _id?: string; status?: string; riskLevel?: string } | string;
  reviewedBy?: { _id?: string; name?: string; email?: string } | string;
  reviewedAt?: string;
  reviewNotes?: string;
  expiresAt?: string;
  createdAt: string;
  updatedAt: string;
}


