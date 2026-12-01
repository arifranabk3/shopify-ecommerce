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





export type PurchaseOrderStatusType =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'SUBMITTED_TO_SUPPLIER'
  | 'CONFIRMED'
  | 'PARTIALLY_FULFILLED'
  | 'FULFILLED'
  | 'CANCELLED'
  | 'REJECTED';

export type FulfillmentEventTypeName =
  | 'ORDER_CONFIRMED'
  | 'PROCESSING'
  | 'DISPATCHED'
  | 'IN_TRANSIT'
  | 'DELIVERED'
  | 'DELAYED'
  | 'PARTIAL_FULFILLMENT'
  | 'FAILED_DELIVERY'
  | 'CANCELLED'
  | 'REFUNDED';

export interface POApprovalRecordItem {
  action: 'APPROVED' | 'REJECTED' | 'INVALIDATED';
  approverId: { _id?: string; name?: string; email?: string } | string;
  approvedAt: string;
  approvedAmount: number;
  currency: string;
  reason: string;
  approvalRequestId?: string;
  auditLogId?: string;
  invalidatedAt?: string;
  invalidationReason?: string;
}

export interface POStatusHistoryItem {
  fromStatus: PurchaseOrderStatusType | null;
  toStatus: PurchaseOrderStatusType;
  changedBy: { _id?: string; name?: string; email?: string } | string;
  reason?: string;
  changedAt: string;
}

export interface FulfillmentEventItem {
  _id?: string;
  id?: string;
  eventKey: string;
  eventType: FulfillmentEventTypeName;
  trackingNumber?: string;
  shippingCarrier?: string;
  quantityFulfilled?: number;
  actualDeliveryDate?: string | null;
  estimatedDeliveryDate?: string | null;
  isDelayed?: boolean;
  notes?: string;
  recordedBy?: { _id?: string; name?: string; email?: string } | string;
  occurredAt: string;
  createdAt: string;
}

export interface InventoryReceiptItem {
  _id?: string;
  id?: string;
  receiptKey: string;
  sku: string;
  acceptedQuantity: number;
  damagedQuantity: number;
  missingQuantity: number;
  warehouseLocation?: string;
  inspectionNotes?: string;
  verifiedBy?: { _id?: string; name?: string; email?: string } | string;
  receivedAt: string;
  previousSellableQuantity: number;
  newSellableQuantity: number;
  createdAt: string;
}

export interface InventoryLedgerItem {
  _id?: string;
  sku: string;
  storeId?: { _id?: string; name?: string; currency?: string } | string;
  sellableQuantity: number;
  damagedQuantity: number;
  missingQuantity: number;
  lastVerifiedReceiptAt?: string | null;
}

export interface PurchaseOrderItem {
  _id?: string;
  id?: string;
  poNumber: string;
  organizationId: string;
  storeId: { _id?: string; id?: string; name?: string; currency?: string; country?: string } | string;
  supplierId: { _id?: string; id?: string; name?: string; country?: string; verificationStatus?: string } | string;
  supplierProductId: { _id?: string; id?: string; supplierSku?: string; productCost?: number; shippingCost?: number; currency?: string } | string;
  sourcingDecisionId?: { _id?: string; status?: string; overallRiskLevel?: string; decisionReason?: string } | string;
  sku: string;
  selectedVariant?: {
    color?: string;
    size?: string;
    material?: string;
    label?: string;
  };
  quantity: number;
  unitCost: number;
  shippingCost: number;
  additionalCosts?: {
    packaging?: number;
    dutyTariff?: number;
    insurance?: number;
    inspection?: number;
    other?: number;
  };
  additionalCostsTotal: number;
  totalPurchaseCost: number;
  currency: string;
  expectedDeliveryDate?: string | null;
  actualDeliveryDate?: string | null;
  supplierReferenceNumber?: string;
  submissionChannel?: string;
  status: PurchaseOrderStatusType;
  fulfillmentStatus: string;
  trackingNumber?: string;
  shippingCarrier?: string;
  fulfilledQuantity: number;
  receivedAcceptedQuantity: number;
  receivedDamagedQuantity: number;
  receivedMissingQuantity: number;
  createdBy?: { _id?: string; name?: string; email?: string } | string;
  approvedBy?: { _id?: string; name?: string; email?: string } | string | null;
  approvedAt?: string | null;
  approvalRequestId?: { _id?: string; status?: string; riskLevel?: string; payloadHash?: string } | string | null;
  approvalRecord?: POApprovalRecordItem | null;
  approvalHistory: POApprovalRecordItem[];
  submittedToSupplierAt?: string | null;
  cancelledAt?: string | null;
  cancellationReason?: string;
  isRefunded?: boolean;
  notes?: string;
  statusHistory: POStatusHistoryItem[];
  fulfillmentEvents?: FulfillmentEventItem[];
  receipts?: InventoryReceiptItem[];
  currentInventory?: InventoryLedgerItem;
  createdAt: string;
  updatedAt: string;
}

export type StockStatusType =
  | 'IN_STOCK'
  | 'LOW_STOCK'
  | 'OUT_OF_STOCK'
  | 'RESERVED'
  | 'DAMAGED'
  | 'IN_TRANSIT';

export type InventoryMovementTypeStr =
  | 'PURCHASE_RECEIVED'
  | 'CUSTOMER_ORDER_RESERVED'
  | 'ORDER_FULFILLED'
  | 'ORDER_CANCELLED'
  | 'RETURN_RECEIVED'
  | 'DAMAGED'
  | 'MANUAL_ADJUSTMENT'
  | 'WAREHOUSE_TRANSFER';

export type WarehouseTransferStatusType =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'DISPATCHED'
  | 'RECEIVED'
  | 'REJECTED'
  | 'CANCELLED';

export interface WarehouseItem {
  _id: string;
  organizationId: string;
  storeIds: Array<{ _id?: string; id?: string; name?: string; slug?: string; country?: string; currency?: string } | string>;
  code: string;
  name: string;
  country: string;
  city: string;
  address?: string;
  warehouseType: 'OWN_WAREHOUSE' | 'THIRD_PARTY_3PL' | 'SUPPLIER_WAREHOUSE' | 'FULFILLMENT_CENTER' | 'RETAIL_BACKROOM';
  status: 'ACTIVE' | 'INACTIVE';
  capacity?: number | null;
  managerId?: { _id?: string; name?: string; email?: string } | string | null;
  managerName?: string;
  contactEmail?: string;
  contactPhone?: string;
  isDefault: boolean;
  notes?: string;
  stockSummary?: {
    skuCount: number;
    availableUnits: number;
    reservedUnits: number;
    damagedUnits: number;
    inTransitUnits: number;
  };
  createdAt: string;
  updatedAt: string;
}

export interface InventoryStockItem {
  _id: string;
  organizationId: string;
  storeId: { _id?: string; name?: string; slug?: string; country?: string; currency?: string } | string;
  warehouseId?: { _id?: string; name?: string; code?: string; city?: string; country?: string; status?: string } | string | null;
  productId?: { _id?: string; title?: string; category?: string } | string | null;
  productVariantId?: string | null;
  sku: string;
  availableQuantity: number;
  sellableQuantity: number;
  reservedQuantity: number;
  incomingQuantity: number;
  damagedQuantity: number;
  inTransitQuantity: number;
  missingQuantity: number;
  reorderThreshold: number;
  unitCost: number;
  currency: string;
  stockStatus: StockStatusType;
  lastVerifiedReceiptAt?: string | null;
  lastStockVerificationAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface InventoryMovementItem {
  _id: string;
  organizationId: string;
  storeId?: { _id?: string; name?: string; slug?: string } | string;
  warehouseId?: { _id?: string; name?: string; code?: string; city?: string; country?: string } | string | null;
  inventoryItemId: string;
  sku: string;
  movementKey: string;
  movementType: InventoryMovementTypeStr;
  affectedField: string;
  quantity: number;
  previousQuantity: number;
  newQuantity: number;
  referenceType?: string;
  referenceId?: string;
  performedBy?: { _id?: string; name?: string; email?: string } | string;
  reason: string;
  occurredAt: string;
  createdAt: string;
}

export interface WarehouseTransferItem {
  _id: string;
  transferNumber: string;
  storeId: { _id?: string; name?: string; slug?: string } | string;
  sourceWarehouseId: { _id?: string; name?: string; code?: string; city?: string; country?: string } | string;
  destinationWarehouseId: { _id?: string; name?: string; code?: string; city?: string; country?: string } | string;
  sku: string;
  quantity: number;
  status: WarehouseTransferStatusType;
  reason: string;
  notes?: string;
  requestedBy?: { _id?: string; name?: string; email?: string } | string;
  approvedBy?: { _id?: string; name?: string; email?: string } | string | null;
  approvedAt?: string | null;
  approvalReason?: string;
  dispatchedBy?: { _id?: string; name?: string; email?: string } | string | null;
  dispatchedAt?: string | null;
  trackingNumber?: string;
  carrier?: string;
  receivedBy?: { _id?: string; name?: string; email?: string } | string | null;
  receivedAt?: string | null;
  acceptedQuantity: number;
  damagedQuantity: number;
  missingQuantity: number;
  createdAt: string;
  updatedAt: string;
}

