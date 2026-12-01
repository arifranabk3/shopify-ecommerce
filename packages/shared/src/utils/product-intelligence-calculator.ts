import { ScoreDecisionCategory, SupplierRiskCategory, SupplierRiskLevel } from '../enums';

export interface AdditionalCostsInput {
  packaging?: number;
  dutyTariff?: number; // absolute amount or computed tariff
  gatewayFees?: number;
  estimatedVatTax?: number;
  other?: number;
}

export interface CostCalculationInput {
  sellingPrice: number;
  productCost: number | null | undefined;
  shippingCost: number | null | undefined;
  currency: string;
  supplierCurrency?: string;
  shippingCurrency?: string;
  exchangeRates?: Record<string, number>; // e.g. { EUR: 1.08, GBP: 1.25 } where USD is base
  additionalCosts?: AdditionalCostsInput;
}

export interface CostCalculationResult {
  canCalculate: boolean;
  missingFields: string[];
  totalLandedCost: number;
  grossProfit: number;
  grossMarginPercentage: number;
  currency: string;
  breakEvenRoas: number | null;
  convertedCosts?: {
    productCostBase: number;
    shippingCostBase: number;
  };
}

/**
 * Pure calculation function for landed cost, gross profit, and margin.
 * Strictly adheres to business rules:
 * - Does not invent missing product or shipping costs (returns canCalculate: false).
 * - Rejects incompatible currencies unless an explicit conversion rate is supplied.
 * - Handles currency normalisation deterministically.
 */
export function calculateProductCostAnalysis(input: CostCalculationInput): CostCalculationResult {
  const missingFields: string[] = [];
  const baseCurrency = (input.currency || 'USD').toUpperCase();
  const supplierCurrency = (input.supplierCurrency || baseCurrency).toUpperCase();
  const shippingCurrency = (input.shippingCurrency || baseCurrency).toUpperCase();

  if (input.sellingPrice === undefined || input.sellingPrice === null) {
    missingFields.push('sellingPrice');
  }
  if (input.productCost === undefined || input.productCost === null) {
    missingFields.push('productCost');
  }
  if (input.shippingCost === undefined || input.shippingCost === null) {
    missingFields.push('shippingCost');
  }

  if (missingFields.length > 0) {
    return {
      canCalculate: false,
      missingFields,
      totalLandedCost: 0,
      grossProfit: 0,
      grossMarginPercentage: 0,
      currency: baseCurrency,
      breakEvenRoas: null
    };
  }

  let finalProductCost = input.productCost!;
  let finalShippingCost = input.shippingCost!;

  // Handle supplier currency conversion
  if (supplierCurrency !== baseCurrency) {
    const rate = input.exchangeRates?.[supplierCurrency];
    if (!rate || rate <= 0) {
      throw new Error(`Currency mismatch: Missing exchange rate for supplier currency '${supplierCurrency}' to base '${baseCurrency}'`);
    }
    // E.g., if product is 10 EUR and EUR/USD is 1.08, cost in USD is 10 * 1.08
    finalProductCost = Number((finalProductCost * rate).toFixed(2));
  }

  // Handle shipping currency conversion
  if (shippingCurrency !== baseCurrency) {
    const rate = input.exchangeRates?.[shippingCurrency];
    if (!rate || rate <= 0) {
      throw new Error(`Currency mismatch: Missing exchange rate for shipping currency '${shippingCurrency}' to base '${baseCurrency}'`);
    }
    finalShippingCost = Number((finalShippingCost * rate).toFixed(2));
  }

  const packaging = input.additionalCosts?.packaging || 0;
  const dutyTariff = input.additionalCosts?.dutyTariff || 0;
  const gatewayFees = input.additionalCosts?.gatewayFees || 0;
  const estimatedVatTax = input.additionalCosts?.estimatedVatTax || 0;
  const other = input.additionalCosts?.other || 0;

  const totalAdditional = packaging + dutyTariff + gatewayFees + estimatedVatTax + other;
  const totalLandedCost = Number((finalProductCost + finalShippingCost + totalAdditional).toFixed(2));
  const grossProfit = Number((input.sellingPrice - totalLandedCost).toFixed(2));
  
  const grossMarginPercentage = input.sellingPrice > 0 
    ? Number(((grossProfit / input.sellingPrice) * 100).toFixed(2))
    : 0;

  // Break-even ROAS = Selling Price / Gross Profit (if profit > 0)
  const breakEvenRoas = grossProfit > 0 
    ? Number((input.sellingPrice / grossProfit).toFixed(2))
    : null;

  return {
    canCalculate: true,
    missingFields: [],
    totalLandedCost,
    grossProfit,
    grossMarginPercentage,
    currency: baseCurrency,
    breakEvenRoas,
    convertedCosts: {
      productCostBase: finalProductCost,
      shippingCostBase: finalShippingCost
    }
  };
}

// ============================================================================
// CONFIGURABLE 7-FACTOR SCORING FRAMEWORK
// ============================================================================

export interface ScoringWeightsConfig {
  grossMargin: number;           // Default: 25
  supplierReliability: number;   // Default: 15
  deliveryTime: number;          // Default: 15
  stockAvailability: number;     // Default: 10
  productDifferentiation: number;// Default: 10
  marketDemand: number;          // Default: 15
  competition: number;           // Default: 10
}

export interface DecisionThresholdsConfig {
  strongCandidateMin: number;    // Default: 80
  reviewRequiredMin: number;     // Default: 65
  minEvidenceCoverageForRecommendation: number; // Default: 60 (below this -> INCOMPLETE)
}

export interface ScoringConfig {
  version: string;
  weights: ScoringWeightsConfig;
  thresholds: DecisionThresholdsConfig;
  stockStalenessDaysThreshold?: number; // Default: 30 days
}

export const DEFAULT_SCORING_CONFIG: ScoringConfig = {
  version: 'v2.0',
  weights: {
    grossMargin: 25,
    supplierReliability: 15,
    deliveryTime: 15,
    stockAvailability: 10,
    productDifferentiation: 10,
    marketDemand: 15,
    competition: 10
  },
  thresholds: {
    strongCandidateMin: 80,
    reviewRequiredMin: 65,
    minEvidenceCoverageForRecommendation: 60
  },
  stockStalenessDaysThreshold: 30
};

export interface ScoringInput {
  marginPercentage?: number | null;
  supplierVerificationStatus?: string | null;
  hasDirectContact?: boolean;
  supplierHistoryOrderCount?: number | null;
  supplierOperationalReliabilityScore?: number | null; // Phase 2.6: Pure operational performance score
  supplierReliabilityEvidence?: string | null;
  deliveryMaxDays?: number | null;
  stockQuantity?: number | null;
  stockVerifiedAt?: Date | string | null;
  productDifferentiation?: {
    score?: number | null; // 0-100
    evidence?: string | null;
  } | null;
  marketDemand?: {
    score?: number | null; // 0-100
    evidence?: string | null;
  } | null;
  competition?: {
    score?: number | null; // 0-100 (market saturation)
    evidence?: string | null;
  } | null;
  // Backward compatibility convenience fields
  differentiation?: number | null;
  competitionLevel?: number | null;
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

export interface ProductScoringResult {
  score: number; // Available-evidence score (0-100 normalized to verified factors)
  totalPossibleScore: number; // 0-100 absolute weighted sum
  evidenceCoverage: number; // 0-100 percentage of total weight supported by evidence
  decisionCategory: ScoreDecisionCategory;
  scoringVersion: string;
  calculatedAt: string;
  factorScores: {
    profitability: number | null;
    supplierReliability: number | null;
    deliverySpeed: number | null;
    stockAvailability: number | null;
    differentiation: number | null;
    marketDemand: number | null;
    competitionLevel: number | null;
  };
  factorDetails: {
    grossMargin: FactorScoreDetail;
    supplierReliability: FactorScoreDetail;
    deliveryTime: FactorScoreDetail;
    stockAvailability: FactorScoreDetail;
    productDifferentiation: FactorScoreDetail;
    marketDemand: FactorScoreDetail;
    competition: FactorScoreDetail;
  };
  evidence: {
    profitabilitySource: string;
    supplierSource: string;
    deliverySource: string;
    stockSource: string;
    differentiationSource: string;
    demandSource: string;
    competitionSource: string;
  };
  confidenceLevel: number; // Mirror of evidenceCoverage (0-100)
  missingInformation: string[];
}

/**
 * Validates that scoring weights sum exactly to 100 and all factors are non-negative.
 */
export function validateScoringWeights(weights: ScoringWeightsConfig): void {
  const sum = 
    weights.grossMargin + 
    weights.supplierReliability + 
    weights.deliveryTime + 
    weights.stockAvailability + 
    weights.productDifferentiation + 
    weights.marketDemand + 
    weights.competition;

  if (Math.round(sum) !== 100) {
    throw new Error(`Scoring weights must sum to exactly 100. Current sum: ${sum}`);
  }

  for (const [key, value] of Object.entries(weights)) {
    if (typeof value !== 'number' || isNaN(value) || value < 0) {
      throw new Error(`Weight for factor '${key}' must be a non-negative number.`);
    }
  }
}

/**
 * Configurable, Evidence-Based 7-Factor Product Scoring Engine.
 * Follows strict data-quality and honesty principles:
 * - Missing inputs remain strictly UNKNOWN (not treated as 0 or positive).
 * - Distinguishes between available-evidence score and evidence coverage %.
 * - If evidence coverage is below threshold, marks decisionCategory as INCOMPLETE.
 */
export function calculateProductScore(
  input: ScoringInput, 
  config: ScoringConfig = DEFAULT_SCORING_CONFIG
): ProductScoringResult {
  const weights = config.weights;
  validateScoringWeights(weights);

  const missingInformation: string[] = [];
  const now = new Date();
  const stalenessThresholdDays = config.stockStalenessDaysThreshold ?? 30;

  // 1. Gross Margin (Weight: 25)
  let marginScore: number | null = null;
  let marginEvidence = 'UNKNOWN: Missing cost analysis or verified product and shipping costs';
  if (input.marginPercentage !== undefined && input.marginPercentage !== null) {
    if (input.marginPercentage >= 65) marginScore = 100;
    else if (input.marginPercentage >= 50) marginScore = 85;
    else if (input.marginPercentage >= 35) marginScore = 70;
    else if (input.marginPercentage >= 20) marginScore = 50;
    else if (input.marginPercentage > 0) marginScore = 25;
    else marginScore = 0;
    marginEvidence = `Calculated from verified gross margin of ${input.marginPercentage}%`;
  } else {
    missingInformation.push('grossMargin');
  }

  // 2. Supplier Reliability (Weight: 15)
  // Phase 2.6: Prioritizes actual operational performance evidence when available.
  let supplierScore: number | null = null;
  let supplierEvidence = 'UNKNOWN: Supplier verification unconfirmed';

  if (input.supplierOperationalReliabilityScore !== undefined && input.supplierOperationalReliabilityScore !== null) {
    supplierScore = Math.max(0, Math.min(100, Math.round(input.supplierOperationalReliabilityScore)));
    supplierEvidence = input.supplierReliabilityEvidence || `Calculated from operational fulfillment telemetry (${supplierScore}/100)`;
  } else if (input.supplierVerificationStatus) {
    switch (input.supplierVerificationStatus) {
      case 'VERIFIED':
        supplierScore = input.hasDirectContact ? 100 : 90;
        supplierEvidence = `Verified supplier status${input.hasDirectContact ? ' with direct contact verified' : ''}`;
        break;
      case 'PENDING':
      case 'PENDING_VERIFICATION':
        supplierScore = 60;
        supplierEvidence = 'Supplier credentials currently in verification';
        break;
      case 'REJECTED':
        supplierScore = 0;
        supplierEvidence = 'Supplier verification was rejected';
        break;
      case 'UNVERIFIED':
        supplierScore = 30;
        supplierEvidence = 'Unverified third-party supplier';
        break;
      case 'SUSPENDED':
        supplierScore = 0;
        supplierEvidence = 'Supplier status is suspended due to violations';
        break;
      default:
        missingInformation.push('supplierReliability');
    }
  } else {
    missingInformation.push('supplierReliability');
  }

  // 3. Delivery Time (Weight: 15)
  let deliveryScore: number | null = null;
  let deliveryEvidence = 'UNKNOWN: Delivery estimate not provided by supplier';
  if (input.deliveryMaxDays !== undefined && input.deliveryMaxDays !== null) {
    if (input.deliveryMaxDays <= 3) deliveryScore = 100;
    else if (input.deliveryMaxDays <= 7) deliveryScore = 85;
    else if (input.deliveryMaxDays <= 12) deliveryScore = 65;
    else if (input.deliveryMaxDays <= 20) deliveryScore = 40;
    else deliveryScore = 20;
    deliveryEvidence = `Supplier stated maximum transit of ${input.deliveryMaxDays} days`;
  } else {
    missingInformation.push('deliveryTime');
  }

  // 4. Stock Availability (Weight: 10)
  let stockScore: number | null = null;
  let stockEvidence = 'UNKNOWN: Stock availability unverified by supplier';
  let stockFreshness: FactorScoreDetail['freshness'] = undefined;

  if (input.stockQuantity !== undefined && input.stockQuantity !== null) {
    let isStale = false;
    let daysSince: number | null = null;

    if (input.stockVerifiedAt) {
      const verifiedDate = new Date(input.stockVerifiedAt);
      const diffMs = now.getTime() - verifiedDate.getTime();
      daysSince = Math.floor(diffMs / (1000 * 60 * 60 * 24));
      if (daysSince > stalenessThresholdDays) {
        isStale = true;
      }
    }

    if (input.stockQuantity >= 500) stockScore = 100;
    else if (input.stockQuantity >= 100) stockScore = 80;
    else if (input.stockQuantity >= 20) stockScore = 50;
    else if (input.stockQuantity > 0) stockScore = 25;
    else stockScore = 0;

    // Apply penalty if stock data is stale (> 30 days unverified)
    if (isStale && stockScore !== null) {
      stockScore = Math.max(0, Math.round(stockScore * 0.7)); // 30% staleness deduction
      stockEvidence = `Stock: ${input.stockQuantity} units (STALE: verified ${daysSince} days ago; 30% deduction applied)`;
    } else {
      stockEvidence = `Verified stock: ${input.stockQuantity} units${input.stockVerifiedAt ? ` verified ${daysSince ?? 0} days ago` : ''}`;
    }

    stockFreshness = {
      lastVerifiedAt: input.stockVerifiedAt ? new Date(input.stockVerifiedAt).toISOString() : null,
      isStale,
      daysSinceVerification: daysSince
    };
  } else {
    missingInformation.push('stockAvailability');
  }

  // 5. Product Differentiation (Weight: 10)
  let diffScore: number | null = null;
  let diffEvidence = 'UNKNOWN: Product differentiation not evaluated';
  const rawDiff = input.productDifferentiation?.score ?? input.differentiation;
  const rawDiffEv = input.productDifferentiation?.evidence;

  if (rawDiff !== undefined && rawDiff !== null) {
    diffScore = Math.min(100, Math.max(0, rawDiff));
    diffEvidence = rawDiffEv && rawDiffEv.trim() 
      ? `Assessed differentiation score ${diffScore}/100: ${rawDiffEv.trim()}`
      : `User benchmark differentiation score: ${diffScore}/100`;
  } else {
    missingInformation.push('productDifferentiation');
  }

  // 6. Market Demand (Weight: 15)
  let demandScore: number | null = null;
  let demandEvidence = 'UNKNOWN: External demand metrics unverified';
  const rawDemand = input.marketDemand?.score;
  const rawDemandEv = input.marketDemand?.evidence;

  if (rawDemand !== undefined && rawDemand !== null) {
    demandScore = Math.min(100, Math.max(0, rawDemand));
    demandEvidence = rawDemandEv && rawDemandEv.trim()
      ? `Recorded demand evidence (${demandScore}/100): ${rawDemandEv.trim()}`
      : `Benchmark demand evaluation: ${demandScore}/100`;
  } else {
    missingInformation.push('marketDemand');
  }

  // 7. Competition (Weight: 10) - Higher competition reduces score
  let competitionScore: number | null = null;
  let competitionEvidence = 'UNKNOWN: Competitor catalog count unverified';
  const rawComp = input.competition?.score ?? input.competitionLevel;
  const rawCompEv = input.competition?.evidence;

  if (rawComp !== undefined && rawComp !== null) {
    const rawVal = Math.min(100, Math.max(0, rawComp));
    competitionScore = 100 - rawVal; // Inverted: low saturation = higher score
    competitionEvidence = rawCompEv && rawCompEv.trim()
      ? `Market saturation evidence of ${rawVal}/100 (inverted score ${competitionScore}/100): ${rawCompEv.trim()}`
      : `Evaluated market saturation of ${rawVal}/100 (inverted score ${competitionScore}/100)`;
  } else {
    missingInformation.push('competition');
  }

  // Factor details mapping
  const factorDetails = {
    grossMargin: {
      score: marginScore,
      weight: weights.grossMargin,
      weightedScore: marginScore !== null ? Number(((marginScore * weights.grossMargin) / 100).toFixed(2)) : null,
      isKnown: marginScore !== null,
      evidence: marginEvidence
    },
    supplierReliability: {
      score: supplierScore,
      weight: weights.supplierReliability,
      weightedScore: supplierScore !== null ? Number(((supplierScore * weights.supplierReliability) / 100).toFixed(2)) : null,
      isKnown: supplierScore !== null,
      evidence: supplierEvidence
    },
    deliveryTime: {
      score: deliveryScore,
      weight: weights.deliveryTime,
      weightedScore: deliveryScore !== null ? Number(((deliveryScore * weights.deliveryTime) / 100).toFixed(2)) : null,
      isKnown: deliveryScore !== null,
      evidence: deliveryEvidence
    },
    stockAvailability: {
      score: stockScore,
      weight: weights.stockAvailability,
      weightedScore: stockScore !== null ? Number(((stockScore * weights.stockAvailability) / 100).toFixed(2)) : null,
      isKnown: stockScore !== null,
      evidence: stockEvidence,
      freshness: stockFreshness
    },
    productDifferentiation: {
      score: diffScore,
      weight: weights.productDifferentiation,
      weightedScore: diffScore !== null ? Number(((diffScore * weights.productDifferentiation) / 100).toFixed(2)) : null,
      isKnown: diffScore !== null,
      evidence: diffEvidence
    },
    marketDemand: {
      score: demandScore,
      weight: weights.marketDemand,
      weightedScore: demandScore !== null ? Number(((demandScore * weights.marketDemand) / 100).toFixed(2)) : null,
      isKnown: demandScore !== null,
      evidence: demandEvidence
    },
    competition: {
      score: competitionScore,
      weight: weights.competition,
      weightedScore: competitionScore !== null ? Number(((competitionScore * weights.competition) / 100).toFixed(2)) : null,
      isKnown: competitionScore !== null,
      evidence: competitionEvidence
    }
  };

  // Compute total possible score and evidence coverage
  let knownWeightSum = 0;
  let absoluteWeightedSum = 0;

  for (const item of Object.values(factorDetails)) {
    if (item.isKnown && item.score !== null) {
      knownWeightSum += item.weight;
      absoluteWeightedSum += (item.score * item.weight) / 100;
    }
  }

  const evidenceCoverage = Math.round(knownWeightSum);
  const totalPossibleScore = Number(absoluteWeightedSum.toFixed(2));
  
  // Available-evidence score is scaled to 100 based on verified factors only
  const availableEvidenceScore = knownWeightSum > 0
    ? Math.round((absoluteWeightedSum / knownWeightSum) * 100)
    : 0;

  // Determine Decision Category based on configurable thresholds
  let decisionCategory: ScoreDecisionCategory;
  if (evidenceCoverage < config.thresholds.minEvidenceCoverageForRecommendation) {
    decisionCategory = ScoreDecisionCategory.INCOMPLETE;
  } else if (availableEvidenceScore >= config.thresholds.strongCandidateMin) {
    decisionCategory = ScoreDecisionCategory.STRONG_CANDIDATE;
  } else if (availableEvidenceScore >= config.thresholds.reviewRequiredMin) {
    decisionCategory = ScoreDecisionCategory.REVIEW_REQUIRED;
  } else {
    decisionCategory = ScoreDecisionCategory.WEAK_CANDIDATE;
  }

  return {
    score: availableEvidenceScore,
    totalPossibleScore,
    evidenceCoverage,
    decisionCategory,
    scoringVersion: config.version,
    calculatedAt: now.toISOString(),
    factorScores: {
      profitability: marginScore,
      supplierReliability: supplierScore,
      deliverySpeed: deliveryScore,
      stockAvailability: stockScore,
      differentiation: diffScore,
      marketDemand: demandScore,
      competitionLevel: competitionScore
    },
    factorDetails,
    evidence: {
      profitabilitySource: marginEvidence,
      supplierSource: supplierEvidence,
      deliverySource: deliveryEvidence,
      stockSource: stockEvidence,
      differentiationSource: diffEvidence,
      demandSource: demandEvidence,
      competitionSource: competitionEvidence
    },
    confidenceLevel: evidenceCoverage,
    missingInformation
  };
}

// ============================================================================
// PHASE 2.6: PURE OPERATIONAL RELIABILITY & SOURCING INTELLIGENCE
// ============================================================================

export interface SupplierOperationalRecord {
  ordersPlaced: number;
  ordersFulfilled: number;
  onTimeDeliveryRate: number | null; // e.g. 95 (0-100)
  cancellationRate: number | null; // e.g. 2.5 (0-100)
  refundRate: number | null; // e.g. 1.2 (0-100)
  qualityComplaints: number;
  averageFulfillmentTimeDays: number | null;
  lastCalculatedAt?: Date | string | null;
}

export interface SupplierReliabilityEvaluation {
  formulaVersion: string;
  hasEnoughData: boolean;
  sampleSize: number; // Fulfilled orders
  sampleThresholdRequired: number; // Minimum 5 fulfilled orders required
  operationalReliabilityScore: number | null; // 0-100 or null if UNKNOWN
  confidenceLevel: number; // 0-100 based on sample size & recency
  riskFlags: string[];
  metricsBreakdown: {
    fulfillmentRate: number | null;
    onTimeRate: number | null;
    cancellationPenalty: number;
    refundPenalty: number;
    complaintPenalty: number;
  };
  explanation: string;
}

export const RELIABILITY_FORMULA_VERSION = 'v1.0-operational';
export const MIN_ORDER_SAMPLE_THRESHOLD = 5;

/**
 * Calculates operational reliability score using actual recorded fulfillment telemetry.
 * Minimum sample requirement: 5 fulfilled orders.
 * Returns operationalReliabilityScore: null (UNKNOWN) if insufficient data.
 */
export function calculateSupplierOperationalReliability(
  metrics?: SupplierOperationalRecord | null,
  stalenessDaysThreshold: number = 60
): SupplierReliabilityEvaluation {
  const version = RELIABILITY_FORMULA_VERSION;
  const threshold = MIN_ORDER_SAMPLE_THRESHOLD;

  if (!metrics || metrics.ordersPlaced === undefined || metrics.ordersPlaced === null || metrics.ordersPlaced === 0) {
    return {
      formulaVersion: version,
      hasEnoughData: false,
      sampleSize: 0,
      sampleThresholdRequired: threshold,
      operationalReliabilityScore: null,
      confidenceLevel: 0,
      riskFlags: ['NO_ORDER_HISTORY'],
      metricsBreakdown: {
        fulfillmentRate: null,
        onTimeRate: null,
        cancellationPenalty: 0,
        refundPenalty: 0,
        complaintPenalty: 0
      },
      explanation: 'NOT ENOUGH DATA: No orders have been placed with this supplier.'
    };
  }

  const sampleSize = metrics.ordersFulfilled || 0;
  const ordersPlaced = metrics.ordersPlaced;
  const riskFlags: string[] = [];

  // Check recency / staleness
  let isStale = false;
  if (metrics.lastCalculatedAt) {
    const lastDate = new Date(metrics.lastCalculatedAt);
    const daysSince = Math.floor((Date.now() - lastDate.getTime()) / (1000 * 60 * 60 * 24));
    if (daysSince > stalenessDaysThreshold) {
      isStale = true;
      riskFlags.push('STALE_PERFORMANCE_DATA');
    }
  }

  // Check sample size threshold
  if (sampleSize < threshold) {
    if (metrics.cancellationRate !== null && metrics.cancellationRate >= 15) {
      riskFlags.push('HIGH_CANCELLATION_RATE');
    }
    if (metrics.refundRate !== null && metrics.refundRate >= 10) {
      riskFlags.push('HIGH_REFUND_RATE');
    }
    riskFlags.push('INSUFFICIENT_SAMPLE');

    return {
      formulaVersion: version,
      hasEnoughData: false,
      sampleSize,
      sampleThresholdRequired: threshold,
      operationalReliabilityScore: null,
      confidenceLevel: Math.round((sampleSize / threshold) * 40), // partial confidence (max 40%)
      riskFlags,
      metricsBreakdown: {
        fulfillmentRate: ordersPlaced > 0 ? Number(((sampleSize / ordersPlaced) * 100).toFixed(1)) : null,
        onTimeRate: metrics.onTimeDeliveryRate,
        cancellationPenalty: 0,
        refundPenalty: 0,
        complaintPenalty: 0
      },
      explanation: `INSUFFICIENT SAMPLE: ${sampleSize} fulfilled orders recorded (minimum ${threshold} required for reliability index).`
    };
  }

  // Calculate fulfillment rate (0-100)
  const fulfillmentRate = Math.min(100, (sampleSize / ordersPlaced) * 100);
  const onTimeRate = metrics.onTimeDeliveryRate ?? 80; // default to 80 if on-time wasn't explicitly logged

  // Penalties
  const cancellationPenalty = Math.min(30, (metrics.cancellationRate ?? 0) * 1.5);
  const refundPenalty = Math.min(30, (metrics.refundRate ?? 0) * 2.0);
  const complaintPenalty = Math.min(20, (metrics.qualityComplaints || 0) * 4.0);

  if (metrics.cancellationRate !== null && metrics.cancellationRate >= 10) {
    riskFlags.push('HIGH_CANCELLATION_RATE');
  }
  if (metrics.refundRate !== null && metrics.refundRate >= 8) {
    riskFlags.push('HIGH_REFUND_RATE');
  }
  if (metrics.qualityComplaints >= 3) {
    riskFlags.push('QUALITY_COMPLAINTS_PRESENT');
  }

  // Base raw score (Fulfillment 50% + On-Time 50% - Deductions)
  let rawScore = (fulfillmentRate * 0.5) + (onTimeRate * 0.5) - cancellationPenalty - refundPenalty - complaintPenalty;

  if (isStale) {
    rawScore *= 0.85; // 15% staleness penalty
  }

  const operationalReliabilityScore = Math.max(0, Math.min(100, Math.round(rawScore)));

  // Confidence calculation (0-100 based on volume beyond threshold + recency)
  // 5 orders = 60%, 20 orders = 80%, 50+ orders = 95%+
  let confidence = 50 + Math.min(45, (sampleSize / 50) * 45);
  if (isStale) confidence = Math.round(confidence * 0.7);
  else confidence = Math.round(confidence);

  return {
    formulaVersion: version,
    hasEnoughData: true,
    sampleSize,
    sampleThresholdRequired: threshold,
    operationalReliabilityScore,
    confidenceLevel: Math.min(100, confidence),
    riskFlags,
    metricsBreakdown: {
      fulfillmentRate: Number(fulfillmentRate.toFixed(1)),
      onTimeRate: Number(onTimeRate.toFixed(1)),
      cancellationPenalty: Number(cancellationPenalty.toFixed(1)),
      refundPenalty: Number(refundPenalty.toFixed(1)),
      complaintPenalty: Number(complaintPenalty.toFixed(1))
    },
    explanation: `Operational reliability score of ${operationalReliabilityScore}/100 calculated from ${sampleSize} fulfilled orders (${confidence}% confidence).`
  };
}

export interface CandidateSupplierOption {
  supplierId: string;
  supplierName: string;
  verificationStatus: string;
  warehouseCountry: string;
  landedCost: number | null;
  stockQuantity: number | null;
  isStockStale: boolean;
  maxDeliveryDays: number | null;
  operationalReliabilityScore: number | null; // 0-100 or null
  orderSampleSize: number;
  confidenceLevel: number;
}

export interface SourcingRecommendation {
  recommendedSupplierId: string | null;
  recommendedSupplierName: string | null;
  confidenceScore: number;
  primaryRationale: string;
  rankings: Array<{
    supplierId: string;
    supplierName: string;
    rank: number;
    compositeScore: number;
    pros: string[];
    cons: string[];
    riskWarnings: string[];
  }>;
  disclaimer: string;
}

/**
 * Generates transparent sourcing rankings for a product across multiple candidate suppliers.
 * Never executes automatic orders; provides operator decision support only.
 */
export function generateSourcingRecommendations(
  options: CandidateSupplierOption[],
  targetMarketCurrency: string = 'USD'
): SourcingRecommendation {
  const disclaimer = 'Sourcing intelligence provides analytical decision support only. Human review and explicit authorization are strictly required before initiating purchase orders.';

  if (!options || options.length === 0) {
    return {
      recommendedSupplierId: null,
      recommendedSupplierName: null,
      confidenceScore: 0,
      primaryRationale: 'No candidate supplier quotes linked to this research item.',
      rankings: [],
      disclaimer
    };
  }

  const scoredRankings = options.map((opt) => {
    let composite = 0;
    const pros: string[] = [];
    const cons: string[] = [];
    const riskWarnings: string[] = [];

    // 1. Verification status (0-20 pts)
    if (opt.verificationStatus === 'VERIFIED') {
      composite += 20;
      pros.push('Business identity & credentials verified');
    } else if (opt.verificationStatus === 'PENDING') {
      composite += 10;
      pros.push('Credentials under review');
    } else {
      cons.push(`Unverified status (${opt.verificationStatus})`);
      riskWarnings.push('Supplier credentials unverified');
    }

    // 2. Landed Cost Competitiveness (0-35 pts)
    if (opt.landedCost !== null && opt.landedCost > 0) {
      composite += 30;
      pros.push(`Confirmed landed cost: $${opt.landedCost.toFixed(2)}`);
    } else {
      cons.push('Incomplete unit cost or shipping freight data');
      riskWarnings.push('Missing landed cost data');
    }

    // 3. Operational Performance (0-25 pts)
    if (opt.operationalReliabilityScore !== null) {
      const perfPts = Math.round((opt.operationalReliabilityScore / 100) * 25);
      composite += perfPts;
      pros.push(`Proven fulfillment reliability: ${opt.operationalReliabilityScore}/100 (${opt.orderSampleSize} orders)`);
    } else {
      composite += 5; // minimal default
      cons.push('No verified fulfillment order history (NOT ENOUGH DATA)');
    }

    // 4. Stock & Delivery (0-20 pts)
    if (opt.stockQuantity !== null && opt.stockQuantity >= 100) {
      if (opt.isStockStale) {
        composite += 5;
        cons.push('Stock data is stale (>30 days)');
        riskWarnings.push('Stale inventory verification');
      } else {
        composite += 10;
        pros.push(`Active verified inventory (${opt.stockQuantity} units)`);
      }
    } else {
      cons.push('Low or unverified stock availability');
    }

    if (opt.maxDeliveryDays !== null && opt.maxDeliveryDays <= 14) {
      composite += 10;
      pros.push(`Express delivery transit (max ${opt.maxDeliveryDays} days)`);
    } else if (opt.maxDeliveryDays !== null) {
      composite += 5;
    } else {
      cons.push('Unspecified transit delivery timeframe');
    }

    return {
      supplierId: opt.supplierId,
      supplierName: opt.supplierName,
      compositeScore: Math.round(composite),
      pros,
      cons,
      riskWarnings
    };
  });

  // Sort by composite score descending
  scoredRankings.sort((a, b) => b.compositeScore - a.compositeScore);

  const rankedWithIndex = scoredRankings.map((item, idx) => ({
    ...item,
    rank: idx + 1
  }));

  const top = rankedWithIndex[0];
  const rationale = top.pros.length > 0
    ? `Recommended partner ${top.supplierName} based on: ${top.pros.join(', ')}.`
    : `Top candidate ${top.supplierName} based on available criteria.`;

  return {
    recommendedSupplierId: top.supplierId,
    recommendedSupplierName: top.supplierName,
    confidenceScore: top.compositeScore,
    primaryRationale: rationale,
    rankings: rankedWithIndex,
    disclaimer
  };
}

// ============================================================================
// PHASE 2.7: SUPPLIER RISK ENGINE (10 RISK CATEGORIES)
// ============================================================================

export interface SupplierRiskAssessmentItem {
  category: SupplierRiskCategory;
  level: SupplierRiskLevel;
  evidence: string;
  lastVerifiedDate: string | null;
  explanation: string;
  recommendedMitigation: string;
}

export interface SupplierRiskProfile {
  supplierId: string;
  supplierName: string;
  overallRiskLevel: SupplierRiskLevel;
  assessedAt: string;
  assessmentVersion: string;
  risks: SupplierRiskAssessmentItem[];
  highRiskCount: number;
  mediumRiskCount: number;
  lowRiskCount: number;
  unknownRiskCount: number;
  summary: string;
}

export interface SupplierRiskEvaluationInput {
  supplierId: string;
  supplierName: string;
  verificationStatus?: string | null;
  verificationDate?: string | null;
  stockQuantity?: number | null;
  stockVerifiedAt?: string | null;
  isStockStale?: boolean;
  deliveryEstimateDays?: number | null;
  productCost?: number | null;
  shippingCost?: number | null;
  landedCost?: number | null;
  currency?: string | null;
  targetMarketCurrency?: string | null;
  operationalMetrics?: SupplierOperationalRecord | null;
  reliabilityEvaluation?: SupplierReliabilityEvaluation | null;
}

/**
 * Evaluates all 10 Supplier Risk Categories deterministically without inventing data.
 */
export function evaluateSupplierRisk(
  input: SupplierRiskEvaluationInput,
  stalenessThresholdDays: number = 30
): SupplierRiskProfile {
  const risks: SupplierRiskAssessmentItem[] = [];
  const now = new Date();

  // 1. Business Verification Risk
  if (!input.verificationStatus || input.verificationStatus === 'UNVERIFIED') {
    risks.push({
      category: SupplierRiskCategory.BUSINESS_VERIFICATION,
      level: SupplierRiskLevel.HIGH,
      evidence: `Verification status is '${input.verificationStatus || 'NONE'}'`,
      lastVerifiedDate: input.verificationDate || null,
      explanation: 'Supplier identity, business registry, and warehouse locations have not been verified.',
      recommendedMitigation: 'Request business license, physical facility utility bills, and conduct verification checklist review before placing orders.'
    });
  } else if (input.verificationStatus === 'REJECTED' || input.verificationStatus === 'SUSPENDED') {
    risks.push({
      category: SupplierRiskCategory.BUSINESS_VERIFICATION,
      level: SupplierRiskLevel.HIGH,
      evidence: `Verification status is explicitly marked '${input.verificationStatus}'`,
      lastVerifiedDate: input.verificationDate || null,
      explanation: 'Supplier was rejected or suspended due to compliance failure or severe violations.',
      recommendedMitigation: 'Do not approve sourcing decisions or commit funds to this vendor.'
    });
  } else if (input.verificationStatus === 'PENDING' || input.verificationStatus === 'PENDING_VERIFICATION') {
    risks.push({
      category: SupplierRiskCategory.BUSINESS_VERIFICATION,
      level: SupplierRiskLevel.MEDIUM,
      evidence: 'Verification audit is currently in progress',
      lastVerifiedDate: input.verificationDate || null,
      explanation: 'Supplier documents are submitted but pending final human compliance review.',
      recommendedMitigation: 'Await compliance signoff before proceeding with final catalog publication.'
    });
  } else {
    risks.push({
      category: SupplierRiskCategory.BUSINESS_VERIFICATION,
      level: SupplierRiskLevel.LOW,
      evidence: `Verified business entity on ${input.verificationDate ? new Date(input.verificationDate).toLocaleDateString() : 'file'}`,
      lastVerifiedDate: input.verificationDate || null,
      explanation: 'Business identity, contact credentials, and warehouse presence are verified.',
      recommendedMitigation: 'Maintain annual verification review cycle.'
    });
  }

  // 2. Stock Availability Risk
  if (input.stockQuantity === null || input.stockQuantity === undefined) {
    risks.push({
      category: SupplierRiskCategory.STOCK_AVAILABILITY,
      level: SupplierRiskLevel.UNKNOWN,
      evidence: 'No inventory stock count recorded or confirmed by vendor',
      lastVerifiedDate: input.stockVerifiedAt || null,
      explanation: 'Supplier has not reported physical variant inventory counts.',
      recommendedMitigation: 'Request physical warehouse stock audit or supplier inventory feed sync.'
    });
  } else if (input.stockQuantity <= 0) {
    risks.push({
      category: SupplierRiskCategory.STOCK_AVAILABILITY,
      level: SupplierRiskLevel.HIGH,
      evidence: `Verified stock count is ${input.stockQuantity}`,
      lastVerifiedDate: input.stockVerifiedAt || null,
      explanation: 'Item is currently completely out of stock at supplier warehouse.',
      recommendedMitigation: 'Halt marketing campaigns and identify alternative supplier quotes immediately.'
    });
  } else if (input.stockQuantity < 50) {
    risks.push({
      category: SupplierRiskCategory.STOCK_AVAILABILITY,
      level: SupplierRiskLevel.MEDIUM,
      evidence: `Verified stock count is low (${input.stockQuantity} units)`,
      lastVerifiedDate: input.stockVerifiedAt || null,
      explanation: 'Inventory reserves are under 50 units and susceptible to sudden stockout.',
      recommendedMitigation: 'Negotiate safety stock buffer or cap active campaign daily order volumes.'
    });
  } else {
    risks.push({
      category: SupplierRiskCategory.STOCK_AVAILABILITY,
      level: SupplierRiskLevel.LOW,
      evidence: `Adequate verified inventory (${input.stockQuantity} units)`,
      lastVerifiedDate: input.stockVerifiedAt || null,
      explanation: 'Healthy inventory reserve verified by supplier.',
      recommendedMitigation: 'Schedule weekly inventory snapshot verification.'
    });
  }

  // 3. Stock Freshness Risk
  if (!input.stockVerifiedAt) {
    risks.push({
      category: SupplierRiskCategory.STOCK_FRESHNESS,
      level: SupplierRiskLevel.UNKNOWN,
      evidence: 'Stock verification timestamp is unrecorded',
      lastVerifiedDate: null,
      explanation: 'Inventory data age cannot be confirmed.',
      recommendedMitigation: 'Trigger immediate supplier inventory check before approving order.'
    });
  } else {
    const verifiedDate = new Date(input.stockVerifiedAt);
    const ageDays = Math.floor((now.getTime() - verifiedDate.getTime()) / (24 * 60 * 60 * 1000));
    if (ageDays > stalenessThresholdDays) {
      risks.push({
        category: SupplierRiskCategory.STOCK_FRESHNESS,
        level: SupplierRiskLevel.HIGH,
        evidence: `Stock was last verified ${ageDays} days ago (exceeds ${stalenessThresholdDays}d threshold)`,
        lastVerifiedDate: input.stockVerifiedAt,
        explanation: 'Inventory count is stale and may not reflect current physical stock on hand.',
        recommendedMitigation: 'Re-verify inventory with supplier representative before releasing purchase orders.'
      });
    } else if (ageDays > Math.floor(stalenessThresholdDays / 2)) {
      risks.push({
        category: SupplierRiskCategory.STOCK_FRESHNESS,
        level: SupplierRiskLevel.MEDIUM,
        evidence: `Stock was last verified ${ageDays} days ago`,
        lastVerifiedDate: input.stockVerifiedAt,
        explanation: 'Inventory data is aging and approaching staleness limit.',
        recommendedMitigation: 'Request automated or manual stock refresh.'
      });
    } else {
      risks.push({
        category: SupplierRiskCategory.STOCK_FRESHNESS,
        level: SupplierRiskLevel.LOW,
        evidence: `Stock verified recently (${ageDays} days ago)`,
        lastVerifiedDate: input.stockVerifiedAt,
        explanation: 'Inventory figures are fresh and within operational threshold.',
        recommendedMitigation: 'No immediate action required.'
      });
    }
  }

  // 4. Delivery Risk
  if (input.deliveryEstimateDays === null || input.deliveryEstimateDays === undefined) {
    risks.push({
      category: SupplierRiskCategory.DELIVERY,
      level: SupplierRiskLevel.UNKNOWN,
      evidence: 'Delivery transit timeframe not specified by supplier',
      lastVerifiedDate: null,
      explanation: 'Shipping transit days are unknown, risking customer delivery dissatisfaction.',
      recommendedMitigation: 'Request explicit courier SLA and maximum delivery days from vendor.'
    });
  } else if (input.deliveryEstimateDays > 20) {
    risks.push({
      category: SupplierRiskCategory.DELIVERY,
      level: SupplierRiskLevel.HIGH,
      evidence: `Estimated maximum transit time is ${input.deliveryEstimateDays} days`,
      lastVerifiedDate: null,
      explanation: 'Extended transit exceeds typical ecommerce expectations (>20 days), risking high disputes.',
      recommendedMitigation: 'Require expedited shipping line or select regional warehouse.'
    });
  } else if (input.deliveryEstimateDays > 12) {
    risks.push({
      category: SupplierRiskCategory.DELIVERY,
      level: SupplierRiskLevel.MEDIUM,
      evidence: `Estimated maximum transit time is ${input.deliveryEstimateDays} days`,
      lastVerifiedDate: null,
      explanation: 'Transit timeframe is moderate (13-20 days).',
      recommendedMitigation: 'Set clear delivery expectations on storefront checkout page.'
    });
  } else {
    risks.push({
      category: SupplierRiskCategory.DELIVERY,
      level: SupplierRiskLevel.LOW,
      evidence: `Fast delivery transit (${input.deliveryEstimateDays} days max)`,
      lastVerifiedDate: null,
      explanation: 'Delivery timeline is swift and competitive.',
      recommendedMitigation: 'Track courier tracking number delivery performance.'
    });
  }

  // Extract operational metrics
  const op = input.operationalMetrics;
  const sampleSize = op?.ordersFulfilled || 0;
  const ordersPlaced = op?.ordersPlaced || 0;

  function formatDate(d: Date | string | null | undefined): string | null {
    if (!d) return null;
    return typeof d === 'string' ? d : d.toISOString();
  }

  // 5. Cancellation Risk
  if (ordersPlaced === 0 || sampleSize < 5) {
    risks.push({
      category: SupplierRiskCategory.CANCELLATION,
      level: SupplierRiskLevel.UNKNOWN,
      evidence: `Sample size too small (${sampleSize} fulfilled orders / ${ordersPlaced} placed)`,
      lastVerifiedDate: formatDate(op?.lastCalculatedAt),
      explanation: 'Insufficient order history to evaluate order cancellation tendencies.',
      recommendedMitigation: 'Start with small test orders to monitor fulfillment reliability.'
    });
  } else {
    const cancelRate = op?.cancellationRate ?? 0;
    if (cancelRate >= 15) {
      risks.push({
        category: SupplierRiskCategory.CANCELLATION,
        level: SupplierRiskLevel.HIGH,
        evidence: `Historical cancellation rate is ${cancelRate}% across ${ordersPlaced} orders`,
        lastVerifiedDate: formatDate(op?.lastCalculatedAt),
        explanation: 'Excessive vendor order cancellation rate indicates stock hoarding or production failure.',
        recommendedMitigation: 'Enforce contractual cancellation penalties or switch to backup vendor.'
      });
    } else if (cancelRate >= 5) {
      risks.push({
        category: SupplierRiskCategory.CANCELLATION,
        level: SupplierRiskLevel.MEDIUM,
        evidence: `Moderate cancellation rate of ${cancelRate}%`,
        lastVerifiedDate: formatDate(op?.lastCalculatedAt),
        explanation: 'Occasional order cancellations recorded.',
        recommendedMitigation: 'Review reasons for supplier-initiated order cancellations.'
      });
    } else {
      risks.push({
        category: SupplierRiskCategory.CANCELLATION,
        level: SupplierRiskLevel.LOW,
        evidence: `Low cancellation rate (${cancelRate}%)`,
        lastVerifiedDate: formatDate(op?.lastCalculatedAt),
        explanation: 'Vendor reliably fulfills accepted purchase orders without arbitrary cancellations.',
        recommendedMitigation: 'Continue regular order placement.'
      });
    }
  }

  // 6. Refund Risk
  if (ordersPlaced === 0 || sampleSize < 5) {
    risks.push({
      category: SupplierRiskCategory.REFUND,
      level: SupplierRiskLevel.UNKNOWN,
      evidence: `Insufficient order sample (${sampleSize} completed)`,
      lastVerifiedDate: formatDate(op?.lastCalculatedAt),
      explanation: 'Refund rate cannot be accurately computed without completed delivery history.',
      recommendedMitigation: 'Collect buyer feedback systematically on initial batch.'
    });
  } else {
    const refundRate = op?.refundRate ?? 0;
    if (refundRate >= 10) {
      risks.push({
        category: SupplierRiskCategory.REFUND,
        level: SupplierRiskLevel.HIGH,
        evidence: `Customer refund rate is elevated at ${refundRate}%`,
        lastVerifiedDate: formatDate(op?.lastCalculatedAt),
        explanation: 'Elevated customer refunds point to misdescribed items, defective batches, or courier damage.',
        recommendedMitigation: 'Perform pre-shipment quality inspection or revise customer expectation copy.'
      });
    } else if (refundRate >= 4) {
      risks.push({
        category: SupplierRiskCategory.REFUND,
        level: SupplierRiskLevel.MEDIUM,
        evidence: `Refund rate is ${refundRate}%`,
        lastVerifiedDate: formatDate(op?.lastCalculatedAt),
        explanation: 'Refund rate is noticeable but within acceptable retail tolerances.',
        recommendedMitigation: 'Monitor incoming return reasons for repeating defect patterns.'
      });
    } else {
      risks.push({
        category: SupplierRiskCategory.REFUND,
        level: SupplierRiskLevel.LOW,
        evidence: `Minimal refund rate (${refundRate}%)`,
        lastVerifiedDate: formatDate(op?.lastCalculatedAt),
        explanation: 'Very low return and refund rate indicates high customer fulfillment satisfaction.',
        recommendedMitigation: 'Maintain quality baseline.'
      });
    }
  }

  // 7. Quality Risk
  const complaints = op?.qualityComplaints ?? 0;
  if (ordersPlaced === 0 || sampleSize < 5) {
    risks.push({
      category: SupplierRiskCategory.QUALITY,
      level: SupplierRiskLevel.UNKNOWN,
      evidence: `No significant fulfillment volume (${sampleSize} orders fulfilled)`,
      lastVerifiedDate: formatDate(op?.lastCalculatedAt),
      explanation: 'Quality complaint telemetry requires minimum sample volume.',
      recommendedMitigation: 'Order physical product sample for hands-on quality validation.'
    });
  } else if (complaints >= 3) {
    risks.push({
      category: SupplierRiskCategory.QUALITY,
      level: SupplierRiskLevel.HIGH,
      evidence: `${complaints} severe quality complaints recorded against supplier batches`,
      lastVerifiedDate: formatDate(op?.lastCalculatedAt),
      explanation: 'Multiple formal quality complaints regarding defective materials or non-conformance.',
      recommendedMitigation: 'Implement mandatory pre-dispatch photo inspections and sample signoff.'
    });
  } else if (complaints > 0) {
    risks.push({
      category: SupplierRiskCategory.QUALITY,
      level: SupplierRiskLevel.MEDIUM,
      evidence: `${complaints} quality complaint(s) logged`,
      lastVerifiedDate: formatDate(op?.lastCalculatedAt),
      explanation: 'Isolated quality issues noted on previous deliveries.',
      recommendedMitigation: 'Clarify packaging specifications with supplier.'
    });
  } else {
    risks.push({
      category: SupplierRiskCategory.QUALITY,
      level: SupplierRiskLevel.LOW,
      evidence: 'Zero formal quality complaints recorded',
      lastVerifiedDate: formatDate(op?.lastCalculatedAt),
      explanation: 'Excellent batch consistency with zero recorded complaints.',
      recommendedMitigation: 'Preserve product specification documentation.'
    });
  }

  // 8. Cost Uncertainty Risk
  if (input.landedCost === null || input.landedCost === undefined || input.landedCost <= 0) {
    risks.push({
      category: SupplierRiskCategory.COST_UNCERTAINTY,
      level: SupplierRiskLevel.HIGH,
      evidence: 'Landed cost cannot be determined (missing product cost or freight quote)',
      lastVerifiedDate: null,
      explanation: 'Unit economics cannot be verified; proceeding risks negative gross margins.',
      recommendedMitigation: 'Obtain binding written quotes for unit manufacturing and shipping freight.'
    });
  } else if (input.productCost === null || input.shippingCost === null) {
    risks.push({
      category: SupplierRiskCategory.COST_UNCERTAINTY,
      level: SupplierRiskLevel.MEDIUM,
      evidence: 'Landed cost present but granular itemization (product vs freight) is incomplete',
      lastVerifiedDate: null,
      explanation: 'Unbundled cost breakdown is not fully verified.',
      recommendedMitigation: 'Confirm freight rates with carrier to prevent unexpected surcharges.'
    });
  } else {
    risks.push({
      category: SupplierRiskCategory.COST_UNCERTAINTY,
      level: SupplierRiskLevel.LOW,
      evidence: `Fully itemized landed cost confirmed ($${input.landedCost.toFixed(2)})`,
      lastVerifiedDate: null,
      explanation: 'Firm product and shipping cost quotes provided.',
      recommendedMitigation: 'Lock in pricing agreement with minimum price validity period.'
    });
  }

  // 9. Currency Risk
  const suppCurrency = (input.currency || 'USD').toUpperCase();
  const targetCurrency = (input.targetMarketCurrency || 'USD').toUpperCase();
  if (suppCurrency !== targetCurrency) {
    risks.push({
      category: SupplierRiskCategory.CURRENCY,
      level: SupplierRiskLevel.MEDIUM,
      evidence: `Supplier currency is ${suppCurrency} while target store market currency is ${targetCurrency}`,
      lastVerifiedDate: null,
      explanation: 'Foreign exchange fluctuations could erode gross margin over time.',
      recommendedMitigation: 'Factor in FX hedging buffer (3-5%) or negotiate pricing in base currency.'
    });
  } else {
    risks.push({
      category: SupplierRiskCategory.CURRENCY,
      level: SupplierRiskLevel.LOW,
      evidence: `Settlement currency matches store market currency (${suppCurrency})`,
      lastVerifiedDate: null,
      explanation: 'No foreign currency conversion exposure.',
      recommendedMitigation: 'Maintain local currency billing.'
    });
  }

  // 10. Insufficient Evidence Risk
  const unknownCount = risks.filter(r => r.level === SupplierRiskLevel.UNKNOWN).length;
  if (unknownCount >= 4) {
    risks.push({
      category: SupplierRiskCategory.INSUFFICIENT_EVIDENCE,
      level: SupplierRiskLevel.HIGH,
      evidence: `${unknownCount} out of 9 core dimensions lack operational evidence`,
      lastVerifiedDate: null,
      explanation: 'Severe data gaps prevent comprehensive procurement risk qualification.',
      recommendedMitigation: 'Do not finalize sourcing decisions until vendor identity, costs, and stock are confirmed.'
    });
  } else if (unknownCount >= 2) {
    risks.push({
      category: SupplierRiskCategory.INSUFFICIENT_EVIDENCE,
      level: SupplierRiskLevel.MEDIUM,
      evidence: `${unknownCount} dimensions have unknown evidence status`,
      lastVerifiedDate: null,
      explanation: 'Partial evidence available, but notable operational data gaps remain.',
      recommendedMitigation: 'Request missing logistics and inventory data prior to commercial commitment.'
    });
  } else {
    risks.push({
      category: SupplierRiskCategory.INSUFFICIENT_EVIDENCE,
      level: SupplierRiskLevel.LOW,
      evidence: 'High evidence coverage across all operational dimensions',
      lastVerifiedDate: null,
      explanation: 'Solid empirical data and verification history exist for this vendor.',
      recommendedMitigation: 'Proceed with procurement evaluation.'
    });
  }

  // Compute aggregate statistics
  const highRiskCount = risks.filter(r => r.level === SupplierRiskLevel.HIGH).length;
  const mediumRiskCount = risks.filter(r => r.level === SupplierRiskLevel.MEDIUM).length;
  const lowRiskCount = risks.filter(r => r.level === SupplierRiskLevel.LOW).length;
  const unknownRiskCount = risks.filter(r => r.level === SupplierRiskLevel.UNKNOWN).length;

  let overallRiskLevel: SupplierRiskLevel;
  if (highRiskCount >= 2 || (highRiskCount >= 1 && unknownRiskCount >= 3)) {
    overallRiskLevel = SupplierRiskLevel.HIGH;
  } else if (highRiskCount === 1 || mediumRiskCount >= 3 || unknownRiskCount >= 3) {
    overallRiskLevel = SupplierRiskLevel.MEDIUM;
  } else if (unknownRiskCount > 0 && lowRiskCount < 5) {
    overallRiskLevel = SupplierRiskLevel.UNKNOWN;
  } else {
    overallRiskLevel = SupplierRiskLevel.LOW;
  }

  const summary = `Evaluated 10 risk categories: ${highRiskCount} High, ${mediumRiskCount} Medium, ${lowRiskCount} Low, ${unknownRiskCount} Unknown. Overall profile is ${overallRiskLevel}.`;

  return {
    supplierId: input.supplierId,
    supplierName: input.supplierName,
    overallRiskLevel,
    assessedAt: now.toISOString(),
    assessmentVersion: 'v1.0-risk',
    risks,
    highRiskCount,
    mediumRiskCount,
    lowRiskCount,
    unknownRiskCount,
    summary
  };
}

