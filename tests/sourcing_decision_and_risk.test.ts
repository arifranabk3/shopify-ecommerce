import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  evaluateSupplierRisk,
  SupplierRiskLevel,
  SupplierRiskCategory,
  SourcingDecisionStatus
} from '@elvora/shared';

describe('Phase 2.7 — Sourcing Decision & Supplier Risk Management', () => {
  describe('Supplier Risk Engine: 10 Risk Categories Evaluation', () => {
    it('evaluates high risk and unknown states when supplier is completely unverified with no history', () => {
      const riskProfile = evaluateSupplierRisk({
        supplierId: 'sup-unverified',
        supplierName: 'Unverified Factory Co',
        verificationStatus: 'UNVERIFIED',
        stockQuantity: null,
        stockVerifiedAt: null,
        deliveryEstimateDays: null,
        productCost: null,
        shippingCost: null,
        landedCost: null,
        currency: 'USD',
        targetMarketCurrency: 'USD',
        operationalMetrics: null
      });

      assert.strictEqual(riskProfile.overallRiskLevel, SupplierRiskLevel.HIGH);
      assert.strictEqual(riskProfile.risks.length, 10);
      assert.strictEqual(riskProfile.highRiskCount >= 2, true);

      // Business verification risk
      const bRisk = riskProfile.risks.find(r => r.category === SupplierRiskCategory.BUSINESS_VERIFICATION);
      assert.strictEqual(bRisk?.level, SupplierRiskLevel.HIGH);

      // Stock availability risk
      const stockRisk = riskProfile.risks.find(r => r.category === SupplierRiskCategory.STOCK_AVAILABILITY);
      assert.strictEqual(stockRisk?.level, SupplierRiskLevel.UNKNOWN);

      // Cost uncertainty risk
      const costRisk = riskProfile.risks.find(r => r.category === SupplierRiskCategory.COST_UNCERTAINTY);
      assert.strictEqual(costRisk?.level, SupplierRiskLevel.HIGH);

      // Insufficient evidence risk
      const evidRisk = riskProfile.risks.find(r => r.category === SupplierRiskCategory.INSUFFICIENT_EVIDENCE);
      assert.strictEqual(evidRisk?.level, SupplierRiskLevel.HIGH);
    });

    it('detects stock freshness risk when inventory verification is older than threshold', () => {
      const staleDate = new Date(Date.now() - 45 * 24 * 60 * 60 * 1000).toISOString(); // 45 days ago
      const riskProfile = evaluateSupplierRisk({
        supplierId: 'sup-stale',
        supplierName: 'Stale Stock Corp',
        verificationStatus: 'VERIFIED',
        verificationDate: new Date().toISOString(),
        stockQuantity: 400,
        stockVerifiedAt: staleDate,
        deliveryEstimateDays: 10,
        productCost: 15,
        shippingCost: 5,
        landedCost: 20,
        currency: 'USD',
        targetMarketCurrency: 'USD',
        operationalMetrics: {
          ordersPlaced: 25,
          ordersFulfilled: 25,
          onTimeDeliveryRate: 95,
          cancellationRate: 2,
          refundRate: 1,
          qualityComplaints: 0,
          averageFulfillmentTimeDays: 2.5
        }
      }, 30); // 30 day threshold

      const freshnessRisk = riskProfile.risks.find(r => r.category === SupplierRiskCategory.STOCK_FRESHNESS);
      assert.strictEqual(freshnessRisk?.level, SupplierRiskLevel.HIGH);
      assert.strictEqual(freshnessRisk?.evidence.includes('exceeds 30d threshold'), true);
    });

    it('flags high cancellation rate and high refund rate penalties properly', () => {
      const riskProfile = evaluateSupplierRisk({
        supplierId: 'sup-problematic',
        supplierName: 'Problematic Logistics Ltd',
        verificationStatus: 'VERIFIED',
        stockQuantity: 100,
        stockVerifiedAt: new Date().toISOString(),
        deliveryEstimateDays: 10,
        productCost: 20,
        shippingCost: 5,
        landedCost: 25,
        currency: 'USD',
        targetMarketCurrency: 'USD',
        operationalMetrics: {
          ordersPlaced: 50,
          ordersFulfilled: 40,
          onTimeDeliveryRate: 75,
          cancellationRate: 20, // High >= 15%
          refundRate: 12, // High >= 10%
          qualityComplaints: 4, // High >= 3
          averageFulfillmentTimeDays: 5.0
        }
      });

      const cancelRisk = riskProfile.risks.find(r => r.category === SupplierRiskCategory.CANCELLATION);
      assert.strictEqual(cancelRisk?.level, SupplierRiskLevel.HIGH);

      const refundRisk = riskProfile.risks.find(r => r.category === SupplierRiskCategory.REFUND);
      assert.strictEqual(refundRisk?.level, SupplierRiskLevel.HIGH);

      const qualityRisk = riskProfile.risks.find(r => r.category === SupplierRiskCategory.QUALITY);
      assert.strictEqual(qualityRisk?.level, SupplierRiskLevel.HIGH);

      assert.strictEqual(riskProfile.overallRiskLevel, SupplierRiskLevel.HIGH);
    });

    it('identifies currency risk when vendor currency differs from target market currency', () => {
      const riskProfile = evaluateSupplierRisk({
        supplierId: 'sup-eur',
        supplierName: 'European Vendor',
        verificationStatus: 'VERIFIED',
        stockQuantity: 500,
        stockVerifiedAt: new Date().toISOString(),
        deliveryEstimateDays: 7,
        productCost: 30,
        shippingCost: 10,
        landedCost: 40,
        currency: 'EUR',
        targetMarketCurrency: 'USD',
        operationalMetrics: {
          ordersPlaced: 30,
          ordersFulfilled: 30,
          onTimeDeliveryRate: 98,
          cancellationRate: 1,
          refundRate: 1,
          qualityComplaints: 0,
          averageFulfillmentTimeDays: 2.0
        }
      });

      const currRisk = riskProfile.risks.find(r => r.category === SupplierRiskCategory.CURRENCY);
      assert.strictEqual(currRisk?.level, SupplierRiskLevel.MEDIUM);
      assert.strictEqual(currRisk?.evidence.includes('EUR'), true);
    });

    it('evaluates low risk when supplier has complete verification, high stock, clean fulfillment and matching currency', () => {
      const riskProfile = evaluateSupplierRisk({
        supplierId: 'sup-perfect',
        supplierName: 'Prime Manufacturing LLC',
        verificationStatus: 'VERIFIED',
        verificationDate: new Date().toISOString(),
        stockQuantity: 2000,
        stockVerifiedAt: new Date().toISOString(),
        deliveryEstimateDays: 5,
        productCost: 18,
        shippingCost: 6,
        landedCost: 24,
        currency: 'USD',
        targetMarketCurrency: 'USD',
        operationalMetrics: {
          ordersPlaced: 60,
          ordersFulfilled: 60,
          onTimeDeliveryRate: 99,
          cancellationRate: 0.5,
          refundRate: 0.8,
          qualityComplaints: 0,
          averageFulfillmentTimeDays: 1.5
        }
      });

      assert.strictEqual(riskProfile.overallRiskLevel, SupplierRiskLevel.LOW);
      assert.strictEqual(riskProfile.highRiskCount, 0);
      assert.strictEqual(riskProfile.lowRiskCount >= 8, true);
    });
  });

  describe('Sourcing Decision Status & Invariants', () => {
    it('validates all required statuses are defined', () => {
      assert.strictEqual(SourcingDecisionStatus.DRAFT, 'DRAFT');
      assert.strictEqual(SourcingDecisionStatus.UNDER_REVIEW, 'UNDER_REVIEW');
      assert.strictEqual(SourcingDecisionStatus.APPROVED, 'APPROVED');
      assert.strictEqual(SourcingDecisionStatus.REJECTED, 'REJECTED');
      assert.strictEqual(SourcingDecisionStatus.EXPIRED, 'EXPIRED');
    });
  });
});
