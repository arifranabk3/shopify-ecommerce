import { z } from 'zod';
import { 
  ResearchStatus, 
  SupplierVerificationStatus, 
  ProductDecisionOutcome 
} from '@elvora/shared';

// 1. Product Research Schemas
export const createProductResearchSchema = z.object({
  storeId: z.string().optional(),
  title: z.string().min(2, 'Title must be at least 2 characters').max(250).trim(),
  description: z.string().max(2000).trim().optional(),
  category: z.string().min(2, 'Category is required').trim(),
  productUrl: z.string().url('Must be a valid URL').optional().or(z.literal('')),
  imageUrls: z.array(z.string().url()).default([]),
  targetMarket: z.object({
    countryCode: z.string().length(2).toUpperCase().optional(),
    currency: z.string().length(3).toUpperCase().optional(),
    language: z.string().min(2).max(5).optional()
  }).optional(),
  researchStatus: z.nativeEnum(ResearchStatus).default(ResearchStatus.DRAFT)
});

export const updateProductResearchSchema = z.object({
  title: z.string().min(2).max(250).trim().optional(),
  description: z.string().max(2000).trim().optional(),
  category: z.string().min(2).trim().optional(),
  productUrl: z.string().url().optional().or(z.literal('')),
  imageUrls: z.array(z.string().url()).optional(),
  targetMarket: z.object({
    countryCode: z.string().length(2).toUpperCase().optional(),
    currency: z.string().length(3).toUpperCase().optional(),
    language: z.string().min(2).max(5).optional()
  }).optional(),
  researchStatus: z.nativeEnum(ResearchStatus).optional()
});

// 2. Supplier Schemas
export const verificationChecklistItemSchema = z.object({
  verified: z.boolean(),
  notes: z.string().max(500).optional(),
  verifiedAt: z.string().datetime().optional()
});

export const supplierVerificationChecklistSchema = z.object({
  websiteAndIdentity: verificationChecklistItemSchema.optional(),
  contactInformation: verificationChecklistItemSchema.optional(),
  warehouseLocations: verificationChecklistItemSchema.optional(),
  productCatalogue: verificationChecklistItemSchema.optional(),
  variantAvailability: verificationChecklistItemSchema.optional(),
  shippingInformation: verificationChecklistItemSchema.optional(),
  deliveryEstimates: verificationChecklistItemSchema.optional(),
  communicationHistory: verificationChecklistItemSchema.optional()
});

export const supplierVerificationEvidenceSchema = z.object({
  evidenceSource: z.string().min(2, 'Evidence source required').max(500).trim(),
  verificationDate: z.string().datetime().optional(),
  expirationDate: z.string().datetime().optional(),
  verificationNotes: z.string().max(2000).optional(),
  checklist: supplierVerificationChecklistSchema.optional()
});

export const createSupplierSchema = z.object({
  name: z.string().min(2, 'Supplier name is required').max(200).trim(),
  website: z.string().url().optional().or(z.literal('')),
  country: z.string().min(2).max(3).toUpperCase().trim(),
  contactInformation: z.object({
    email: z.string().email().optional().or(z.literal('')),
    phone: z.string().max(50).optional(),
    contactPerson: z.string().max(100).optional(),
    address: z.string().max(300).optional()
  }).optional(),
  supplierType: z.enum(['DIRECT_FACTORY', 'WHOLESALER', 'DROPSHIPPING_AGENT', 'DISTRIBUTOR', 'TRADING_COMPANY']).default('DIRECT_FACTORY'),
  warehouseLocations: z.array(z.object({
    country: z.string().min(2).max(3).toUpperCase().trim(),
    city: z.string().max(100).optional(),
    isPrimary: z.boolean().default(false),
    fulfillmentLeadDays: z.number().int().min(0).optional()
  })).optional(),
  verificationStatus: z.nativeEnum(SupplierVerificationStatus).default(SupplierVerificationStatus.UNVERIFIED),
  verificationEvidence: supplierVerificationEvidenceSchema.optional(),
  internalNotes: z.string().max(2000).optional(),
  notes: z.string().max(2000).optional()
});

export const updateSupplierSchema = z.object({
  name: z.string().min(2).max(200).trim().optional(),
  website: z.string().url().optional().or(z.literal('')),
  country: z.string().min(2).max(3).toUpperCase().trim().optional(),
  contactInformation: z.object({
    email: z.string().email().optional().or(z.literal('')),
    phone: z.string().max(50).optional(),
    contactPerson: z.string().max(100).optional(),
    address: z.string().max(300).optional()
  }).optional(),
  supplierType: z.enum(['DIRECT_FACTORY', 'WHOLESALER', 'DROPSHIPPING_AGENT', 'DISTRIBUTOR', 'TRADING_COMPANY']).optional(),
  warehouseLocations: z.array(z.object({
    country: z.string().min(2).max(3).toUpperCase().trim(),
    city: z.string().max(100).optional(),
    isPrimary: z.boolean().default(false),
    fulfillmentLeadDays: z.number().int().min(0).optional()
  })).optional(),
  verificationStatus: z.nativeEnum(SupplierVerificationStatus).optional(),
  verificationEvidence: supplierVerificationEvidenceSchema.optional(),
  internalNotes: z.string().max(2000).optional(),
  notes: z.string().max(2000).optional()
});

export const verifySupplierSchema = z.object({
  status: z.nativeEnum(SupplierVerificationStatus),
  evidenceSource: z.string().min(3, 'Evidence source is required').max(500).trim(),
  verificationNotes: z.string().max(2000).optional(),
  expirationDate: z.string().datetime().optional(),
  checklist: supplierVerificationChecklistSchema.optional()
});

export const updateSupplierPerformanceSchema = z.object({
  ordersPlaced: z.number().int().min(0).optional(),
  ordersFulfilled: z.number().int().min(0).optional(),
  onTimeDeliveryRate: z.number().min(0).max(100).nullable().optional(),
  cancellationRate: z.number().min(0).max(100).nullable().optional(),
  refundRate: z.number().min(0).max(100).nullable().optional(),
  qualityComplaints: z.number().int().min(0).optional(),
  averageFulfillmentTimeDays: z.number().min(0).nullable().optional()
});

// 3. Supplier Product Schemas
export const createSupplierProductSchema = z.object({
  supplierId: z.string().min(1, 'supplierId is required'),
  supplierProductUrl: z.string().url().optional().or(z.literal('')),
  supplierSku: z.string().max(100).trim().optional(),
  variantInformation: z.object({
    color: z.string().optional(),
    size: z.string().optional(),
    material: z.string().optional(),
    specifications: z.record(z.any()).default({})
  }).optional(),
  productCost: z.number().nonnegative().nullable().optional(),
  currency: z.string().length(3).toUpperCase().default('USD'),
  stockQuantity: z.number().int().nonnegative().nullable().optional(),
  shippingCost: z.number().nonnegative().nullable().optional(),
  shippingCurrency: z.string().length(3).toUpperCase().default('USD'),
  deliveryEstimate: z.object({
    minDays: z.number().int().nonnegative().nullable().optional(),
    maxDays: z.number().int().nonnegative().nullable().optional(),
    shippingMethod: z.string().max(100).optional()
  }).nullable().optional()
});

export const updateSupplierProductSchema = z.object({
  supplierProductUrl: z.string().url().optional().or(z.literal('')),
  supplierSku: z.string().max(100).trim().optional(),
  variantInformation: z.object({
    color: z.string().optional(),
    size: z.string().optional(),
    material: z.string().optional(),
    specifications: z.record(z.any()).default({})
  }).optional(),
  productCost: z.number().nonnegative().nullable().optional(),
  currency: z.string().length(3).toUpperCase().optional(),
  stockQuantity: z.number().int().nonnegative().nullable().optional(),
  shippingCost: z.number().nonnegative().nullable().optional(),
  shippingCurrency: z.string().length(3).toUpperCase().optional(),
  deliveryEstimate: z.object({
    minDays: z.number().int().nonnegative().nullable().optional(),
    maxDays: z.number().int().nonnegative().nullable().optional(),
    shippingMethod: z.string().max(100).optional()
  }).nullable().optional()
});

// 4. Cost Analysis Schemas
export const createCostAnalysisSchema = z.object({
  supplierProductId: z.string().optional(),
  sellingPrice: z.number().positive('Selling price must be positive'),
  productCost: z.number().nonnegative().nullable().optional(),
  shippingCost: z.number().nonnegative().nullable().optional(),
  currency: z.string().length(3).toUpperCase().default('USD'),
  exchangeRates: z.record(z.number().positive()).optional(),
  additionalCosts: z.object({
    packaging: z.number().nonnegative().default(0),
    dutyTariff: z.number().nonnegative().default(0),
    gatewayFees: z.number().nonnegative().default(0),
    estimatedVatTax: z.number().nonnegative().default(0),
    other: z.number().nonnegative().default(0)
  }).default({
    packaging: 0,
    dutyTariff: 0,
    gatewayFees: 0,
    estimatedVatTax: 0,
    other: 0
  })
});

// 5. Product Score & Configuration Schemas
export const scoringWeightsSchema = z.object({
  grossMargin: z.number().min(0).max(100),
  supplierReliability: z.number().min(0).max(100),
  deliveryTime: z.number().min(0).max(100),
  stockAvailability: z.number().min(0).max(100),
  productDifferentiation: z.number().min(0).max(100),
  marketDemand: z.number().min(0).max(100),
  competition: z.number().min(0).max(100)
}).refine(
  (w) => Math.round(w.grossMargin + w.supplierReliability + w.deliveryTime + w.stockAvailability + w.productDifferentiation + w.marketDemand + w.competition) === 100,
  { message: 'Scoring weights must sum to exactly 100' }
);

export const decisionThresholdsSchema = z.object({
  strongCandidateMin: z.number().min(0).max(100).default(80),
  reviewRequiredMin: z.number().min(0).max(100).default(65),
  minEvidenceCoverageForRecommendation: z.number().min(0).max(100).default(60)
});

export const updateScoringConfigSchema = z.object({
  weights: scoringWeightsSchema.optional(),
  thresholds: decisionThresholdsSchema.optional(),
  stockStalenessDaysThreshold: z.number().int().min(1).max(365).optional()
});

export const calculateScoreSchema = z.object({
  supplierProductId: z.string().optional(),
  // Evidence-based object inputs or legacy scalar score inputs
  productDifferentiation: z.union([
    z.object({
      score: z.number().min(0).max(100),
      evidence: z.string().min(3).max(1000).trim()
    }),
    z.number().min(0).max(100)
  ]).optional(),
  marketDemand: z.union([
    z.object({
      score: z.number().min(0).max(100),
      evidence: z.string().min(3).max(1000).trim()
    }),
    z.number().min(0).max(100)
  ]).optional(),
  competition: z.union([
    z.object({
      score: z.number().min(0).max(100),
      evidence: z.string().min(3).max(1000).trim()
    }),
    z.number().min(0).max(100)
  ]).optional(),
  // Backward compatibility fields
  competitionLevel: z.number().min(0).max(100).optional(),
  differentiation: z.number().min(0).max(100).optional(),
  // Optional custom configuration overrides
  customWeights: scoringWeightsSchema.optional(),
  customThresholds: decisionThresholdsSchema.optional()
});

// 6. Product Decision Schemas
export const createProductDecisionSchema = z.object({
  decision: z.nativeEnum(ProductDecisionOutcome),
  reason: z.string().min(5, 'Reason must be at least 5 characters').max(1000).trim(),
  requestApproval: z.boolean().default(false)
});
