import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  calculateSupplierOperationalReliability,
  generateSourcingRecommendations,
  calculateProductScore,
} from '@elvora/shared';

describe('Phase 2.6 — Supplier Reliability & Product Sourcing Intelligence', () => {
  describe('Dimension Separation & Minimum Sample Requirements', () => {
    it('returns hasEnoughData=false and operationalReliabilityScore=null when zero orders placed', () => {
      const metrics = {
        ordersPlaced: 0,
        ordersFulfilled: 0,
        onTimeDeliveryRate: null,
        cancellationRate: null,
        refundRate: null,
        qualityComplaints: 0,
        averageFulfillmentTimeDays: null,
      };

      const result = calculateSupplierOperationalReliability(metrics);
      assert.strictEqual(result.hasEnoughData, false);
      assert.strictEqual(result.operationalReliabilityScore, null);
      assert.strictEqual(result.confidenceLevel, 0);
      assert.strictEqual(result.sampleSize, 0);
      assert.strictEqual(result.riskFlags.includes('NO_ORDER_HISTORY'), true);
    });

    it('returns hasEnoughData=false and operationalReliabilityScore=null when sample size is below 5 (e.g. 1-4 orders)', () => {
      const metrics = {
        ordersPlaced: 3,
        ordersFulfilled: 3,
        onTimeDeliveryRate: 100,
        cancellationRate: 0,
        refundRate: 0,
        qualityComplaints: 0,
        averageFulfillmentTimeDays: 2.5,
      };

      const result = calculateSupplierOperationalReliability(metrics);
      assert.strictEqual(result.hasEnoughData, false);
      assert.strictEqual(result.operationalReliabilityScore, null);
      assert.strictEqual(result.sampleSize, 3);
      assert.strictEqual(result.confidenceLevel, 24); // (3/5) * 40
      assert.strictEqual(result.riskFlags.includes('INSUFFICIENT_SAMPLE'), true);
    });

    it('calculates operational reliability score accurately when sample size >= 5', () => {
      const metrics = {
        ordersPlaced: 20,
        ordersFulfilled: 20,
        onTimeDeliveryRate: 95,
        cancellationRate: 0,
        refundRate: 2,
        qualityComplaints: 0,
        averageFulfillmentTimeDays: 2.0,
        lastCalculatedAt: new Date().toISOString(),
      };

      const result = calculateSupplierOperationalReliability(metrics);
      assert.strictEqual(result.hasEnoughData, true);
      assert.strictEqual(typeof result.operationalReliabilityScore, 'number');
      assert.strictEqual(result.operationalReliabilityScore! > 90, true);
      assert.strictEqual(result.sampleSize, 20);
      assert.strictEqual(result.confidenceLevel > 60, true);
      assert.strictEqual(result.formulaVersion, 'v1.0-operational');
    });
  });

  describe('Penalties & Risk Flags Detection', () => {
    it('applies penalties and flags for high cancellation and refund rates', () => {
      const metrics = {
        ordersPlaced: 50,
        ordersFulfilled: 40,
        onTimeDeliveryRate: 70,
        cancellationRate: 20, // High cancellation > 10%
        refundRate: 15, // High refund > 8%
        qualityComplaints: 4, // Complaints present > 0
        averageFulfillmentTimeDays: 6.0,
      };

      const result = calculateSupplierOperationalReliability(metrics);
      assert.strictEqual(result.hasEnoughData, true);
      assert.strictEqual(result.riskFlags.includes('HIGH_CANCELLATION_RATE'), true);
      assert.strictEqual(result.riskFlags.includes('HIGH_REFUND_RATE'), true);
      assert.strictEqual(result.riskFlags.includes('QUALITY_COMPLAINTS_PRESENT'), true);
      // Substantial penalties should drop score significantly
      assert.strictEqual(result.operationalReliabilityScore! < 50, true);
    });

    it('applies staleness penalty when data is older than threshold', () => {
      const oldDate = new Date(Date.now() - 75 * 24 * 60 * 60 * 1000).toISOString(); // 75 days ago
      const metrics = {
        ordersPlaced: 10,
        ordersFulfilled: 10,
        onTimeDeliveryRate: 100,
        cancellationRate: 0,
        refundRate: 0,
        qualityComplaints: 0,
        averageFulfillmentTimeDays: 3,
        lastCalculatedAt: oldDate,
      };

      const result = calculateSupplierOperationalReliability(metrics, 60);
      assert.strictEqual(result.riskFlags.includes('STALE_PERFORMANCE_DATA'), true);
      // Score reduced by 15% due to staleness
      assert.strictEqual(result.operationalReliabilityScore, 85);
    });
  });

  describe('Product Sourcing Intelligence Recommendations', () => {
    it('generates ranked sourcing candidates and top pick with pros, cons and rationale', () => {
      const options = [
        {
          supplierId: 'sup-1',
          supplierName: 'Reliable Prime Inc',
          verificationStatus: 'VERIFIED',
          warehouseCountry: 'US',
          landedCost: 35.0,
          stockQuantity: 500,
          isStockStale: false,
          maxDeliveryDays: 7,
          operationalReliabilityScore: 94,
          orderSampleSize: 30,
          confidenceLevel: 85,
        },
        {
          supplierId: 'sup-2',
          supplierName: 'Cheap Unverified Co',
          verificationStatus: 'UNVERIFIED',
          warehouseCountry: 'CN',
          landedCost: 20.0,
          stockQuantity: null,
          isStockStale: true,
          maxDeliveryDays: null,
          operationalReliabilityScore: null,
          orderSampleSize: 0,
          confidenceLevel: 0,
        },
      ];

      const recommendation = generateSourcingRecommendations(options as any, 'USD');
      assert.strictEqual(recommendation.recommendedSupplierId, 'sup-1');
      assert.strictEqual(recommendation.recommendedSupplierName, 'Reliable Prime Inc');
      assert.strictEqual(recommendation.rankings.length, 2);
      assert.strictEqual(recommendation.primaryRationale.includes('Reliable Prime Inc'), true);
      
      const recCandidate = recommendation.rankings.find(c => c.supplierId === 'sup-1');
      assert.strictEqual(recCandidate !== undefined, true);
      assert.strictEqual(recCandidate!.pros.length > 0, true);
      assert.strictEqual(recCandidate!.compositeScore > 70, true);

      const unverifiedCandidate = recommendation.rankings.find(c => c.supplierId === 'sup-2');
      assert.strictEqual(unverifiedCandidate !== undefined, true);
      assert.strictEqual(unverifiedCandidate!.cons.includes('Unverified status (UNVERIFIED)'), true);
    });

    it('handles empty candidates gracefully without throwing', () => {
      const rec = generateSourcingRecommendations([], 'USD');
      assert.strictEqual(rec.recommendedSupplierId, null);
      assert.strictEqual(rec.recommendedSupplierName, null);
      assert.deepStrictEqual(rec.rankings, []);
      assert.strictEqual(rec.primaryRationale.includes('No candidate supplier quotes'), true);
    });
  });

  describe('Product Scoring Engine Integration', () => {
    it('prioritizes verified operational reliability over raw verification status', () => {
      // Product with high operational reliability (95)
      const scoreHighOp = calculateProductScore({
        marginPercentage: 55,
        supplierVerificationStatus: 'VERIFIED',
        supplierOperationalReliabilityScore: 95,
      });

      // Product with same verification status (VERIFIED) but operational reliability score of 50
      const scoreLowOp = calculateProductScore({
        marginPercentage: 55,
        supplierVerificationStatus: 'VERIFIED',
        supplierOperationalReliabilityScore: 50,
      });

      assert.strictEqual(scoreHighOp.factorScores.supplierReliability, 95);
      assert.strictEqual(scoreLowOp.factorScores.supplierReliability, 50);
      assert.strictEqual(scoreHighOp.score > scoreLowOp.score, true);
    });

    it('falls back safely to verification status when operational score is null (insufficient sample)', () => {
      const scoreNoOp = calculateProductScore({
        marginPercentage: 50,
        supplierVerificationStatus: 'VERIFIED',
        supplierOperationalReliabilityScore: null,
      });

      // For VERIFIED status fallback, baseline score is 90
      assert.strictEqual(scoreNoOp.factorScores.supplierReliability, 90);
    });
  });
});
