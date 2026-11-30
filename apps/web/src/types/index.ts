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
  id: string;
  organizationId: string;
  storeId?: string;
  title: string;
  sourceUrl?: string;
  category: string;
  niche: string;
  description: string;
  images: string[];
  status: 'DRAFT' | 'ANALYZING' | 'EVALUATED' | 'WATCHLIST' | 'PROMOTED' | 'ARCHIVED';
  cogs: number;
  targetRetailPrice: number;
  estimatedShipping: number;
  currency: string;
  scores: {
    opportunityScore: number;
    profitabilityScore: number;
    competitionScore: number;
    supplierReliabilityScore: number;
    overallScore: number;
  };
  financials: {
    grossMarginPercent: number;
    netMarginPercent: number;
    estimatedNetProfit: number;
    breakEvenRoas: number;
  };
  tags: string[];
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SupplierMatchItem {
  id: string;
  organizationId: string;
  productId: string;
  supplierName: string;
  platform: 'CJDROPSHIPPING' | 'ALIEXPRESS' | 'DIRECT_FACTORY' | 'MANUAL';
  unitPrice: number;
  currency: string;
  moq: number;
  processingDays: number;
  shippingMethods: Array<{
    name: string;
    cost: number;
    estimatedDays: number;
  }>;
  supplierRating?: number;
  verifiedSupplier: boolean;
  notes?: string;
  createdAt: string;
}

export interface ProductWatchlistItem {
  id: string;
  organizationId: string;
  productId: string;
  product?: ProductResearchItem;
  targetMaxCogs?: number;
  targetMinNetMargin?: number;
  notes?: string;
  createdAt: string;
}
