import { ScoreDecisionCategory } from '../enums';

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
  let supplierScore: number | null = null;
  let supplierEvidence = 'UNKNOWN: Supplier verification unconfirmed';
  if (input.supplierVerificationStatus) {
    switch (input.supplierVerificationStatus) {
      case 'VERIFIED':
        supplierScore = input.hasDirectContact ? 100 : 90;
        supplierEvidence = `Verified supplier status${input.hasDirectContact ? ' with direct contact verified' : ''}`;
        break;
      case 'PENDING_VERIFICATION':
        supplierScore = 60;
        supplierEvidence = 'Supplier credentials currently in verification';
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
