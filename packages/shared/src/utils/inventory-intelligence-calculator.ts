export interface StockAvailabilityInput {
  physicalStock: number;
  reservedStock: number;
  damagedStock: number;
  incomingStock: number;
  inTransitStock: number;
}

export interface StockAvailabilityResult {
  physicalStock: number;
  reservedStock: number;
  availableStock: number;
  incomingStock: number;
  damagedStock: number;
  inTransitStock: number;
}

/**
 * Phase 2.10 Stock Availability Engine
 * Formula: Available Stock = Physical Stock - Reserved Stock - Damaged Stock
 * Never includes incoming or in-transit stock in available stock.
 */
export function calculateStockAvailability(input: StockAvailabilityInput): StockAvailabilityResult {
  const physicalStock = Math.max(0, input.physicalStock || 0);
  const reservedStock = Math.max(0, input.reservedStock || 0);
  const damagedStock = Math.max(0, input.damagedStock || 0);
  const incomingStock = Math.max(0, input.incomingStock || 0);
  const inTransitStock = Math.max(0, input.inTransitStock || 0);

  const availableStock = Math.max(0, physicalStock - reservedStock - damagedStock);

  return {
    physicalStock,
    reservedStock,
    availableStock,
    incomingStock,
    damagedStock,
    inTransitStock
  };
}

export interface DetailedValuationItemInput {
  sku: string;
  storeId: string;
  storeName?: string;
  warehouseId?: string | null;
  warehouseName?: string;
  physicalStock: number;
  availableStock: number;
  reservedStock: number;
  damagedStock: number;
  unitAcquisitionCost: number;
  currency: string;
}

export interface DetailedValuationResult {
  byCurrency: Record<
    string,
    {
      totalQuantityOnHand: number;
      totalInventoryValue: number;
      availableValue: number;
      reservedValue: number;
      damagedValue: number;
    }
  >;
  byWarehouse: Array<{
    warehouseId: string;
    warehouseName: string;
    currency: string;
    quantityOnHand: number;
    totalInventoryValue: number;
    skuCount: number;
  }>;
  byStore: Array<{
    storeId: string;
    storeName: string;
    currency: string;
    quantityOnHand: number;
    totalInventoryValue: number;
    skuCount: number;
  }>;
  convertedTotal?: {
    targetCurrency: string;
    totalInventoryValue: number;
    exchangeRatesUsed: Record<string, number>;
  } | null;
}

/**
 * Phase 2.10 Inventory Valuation Engine
 * Never mixes currencies without an explicit conversion rate.
 */
export function calculateDetailedInventoryValuation(
  items: DetailedValuationItemInput[],
  targetCurrency?: string,
  exchangeRates?: Record<string, number>
): DetailedValuationResult {
  const byCurrency: DetailedValuationResult['byCurrency'] = {};
  const warehouseMap = new Map<string, any>();
  const storeMap = new Map<string, any>();

  for (const item of items) {
    const qtyOnHand = Math.max(0, item.physicalStock || 0);
    const avail = Math.max(0, item.availableStock || 0);
    const resv = Math.max(0, item.reservedStock || 0);
    const dmg = Math.max(0, item.damagedStock || 0);
    const unitCost = Math.max(0, item.unitAcquisitionCost || 0);
    const curr = (item.currency || 'USD').toUpperCase();

    const totalVal = Number((qtyOnHand * unitCost).toFixed(2));
    const availVal = Number((avail * unitCost).toFixed(2));
    const resvVal = Number((resv * unitCost).toFixed(2));
    const dmgVal = Number((dmg * unitCost).toFixed(2));

    if (!byCurrency[curr]) {
      byCurrency[curr] = {
        totalQuantityOnHand: 0,
        totalInventoryValue: 0,
        availableValue: 0,
        reservedValue: 0,
        damagedValue: 0
      };
    }
    byCurrency[curr].totalQuantityOnHand += qtyOnHand;
    byCurrency[curr].totalInventoryValue = Number((byCurrency[curr].totalInventoryValue + totalVal).toFixed(2));
    byCurrency[curr].availableValue = Number((byCurrency[curr].availableValue + availVal).toFixed(2));
    byCurrency[curr].reservedValue = Number((byCurrency[curr].reservedValue + resvVal).toFixed(2));
    byCurrency[curr].damagedValue = Number((byCurrency[curr].damagedValue + dmgVal).toFixed(2));

    const whKey = `${item.warehouseId || 'UNASSIGNED'}::${curr}`;
    const existingWh = warehouseMap.get(whKey);
    if (!existingWh) {
      warehouseMap.set(whKey, {
        warehouseId: item.warehouseId || 'UNASSIGNED',
        warehouseName: item.warehouseName || 'Store Default Ledger',
        currency: curr,
        quantityOnHand: qtyOnHand,
        totalInventoryValue: totalVal,
        skuCount: 1
      });
    } else {
      existingWh.quantityOnHand += qtyOnHand;
      existingWh.totalInventoryValue = Number((existingWh.totalInventoryValue + totalVal).toFixed(2));
      existingWh.skuCount += 1;
    }

    const stKey = `${item.storeId}::${curr}`;
    const existingSt = storeMap.get(stKey);
    if (!existingSt) {
      storeMap.set(stKey, {
        storeId: item.storeId,
        storeName: item.storeName || item.storeId,
        currency: curr,
        quantityOnHand: qtyOnHand,
        totalInventoryValue: totalVal,
        skuCount: 1
      });
    } else {
      existingSt.quantityOnHand += qtyOnHand;
      existingSt.totalInventoryValue = Number((existingSt.totalInventoryValue + totalVal).toFixed(2));
      existingSt.skuCount += 1;
    }
  }

  let convertedTotal: DetailedValuationResult['convertedTotal'] = null;
  if (targetCurrency) {
    const target = targetCurrency.toUpperCase();
    let sum = 0;
    const ratesUsed: Record<string, number> = {};
    for (const [curr, data] of Object.entries(byCurrency)) {
      if (curr === target) {
        sum += data.totalInventoryValue;
        ratesUsed[curr] = 1;
      } else {
        const rate = exchangeRates?.[curr];
        if (!rate || rate <= 0) {
          throw new Error(`Currency mismatch: Missing explicit exchange rate for '${curr}' to '${target}'`);
        }
        sum += data.totalInventoryValue * rate;
        ratesUsed[curr] = rate;
      }
    }
    convertedTotal = {
      targetCurrency: target,
      totalInventoryValue: Number(sum.toFixed(2)),
      exchangeRatesUsed: ratesUsed
    };
  }

  return {
    byCurrency,
    byWarehouse: Array.from(warehouseMap.values()),
    byStore: Array.from(storeMap.values()),
    convertedTotal
  };
}

export interface StockIntelligenceItemInput {
  inventoryItemId: string;
  sku: string;
  warehouseId?: string | null;
  warehouseName?: string;
  storeId: string;
  availableStock: number;
  reservedStock: number;
  damagedStock: number;
  incomingStock: number;
  inTransitStock: number;
  reorderPoint: number;
  unitCost: number;
  currency: string;
  lastStockVerificationAt?: Date | string | null;
  lastVerifiedReceiptAt?: Date | string | null;
  unitsFulfilledLast30Days: number;
  unitsFulfilledLast90Days: number;
  hasSalesHistory: boolean;
}

export interface StockIntelligenceReport {
  lowStockCount: number;
  slowMovingItems: Array<{
    inventoryItemId: string;
    sku: string;
    warehouseName: string;
    availableStock: number;
    ageDays: number | null;
    unitsFulfilledLast30Days: number;
    classification: 'SLOW_MOVING' | 'DEAD_STOCK';
    inventoryTurnover: number | null;
    turnoverStatus: 'CALCULATED' | 'INSUFFICIENT_SALES_HISTORY';
  }>;
  deadStockCount: number;
  slowMovingCount: number;
  itemsWithTurnover: Array<{
    sku: string;
    availableStock: number;
    unitsFulfilledLast30Days: number;
    inventoryTurnover: number | null;
    turnoverStatus: 'CALCULATED' | 'INSUFFICIENT_SALES_HISTORY';
    safetyStock: number;
    reorderPoint: number;
  }>;
}

/**
 * Phase 2.10 Stock Intelligence Engine
 * Unknown sales history never produces fabricated turnover.
 */
export function analyzeStockIntelligence(
  items: StockIntelligenceItemInput[],
  now: Date = new Date()
): StockIntelligenceReport {
  let lowStockCount = 0;
  let deadStockCount = 0;
  let slowMovingCount = 0;
  const slowMovingItems: StockIntelligenceReport['slowMovingItems'] = [];
  const itemsWithTurnover: StockIntelligenceReport['itemsWithTurnover'] = [];

  for (const item of items) {
    if (item.availableStock <= item.reorderPoint) {
      lowStockCount += 1;
    }

    const refDateRaw = item.lastStockVerificationAt || item.lastVerifiedReceiptAt;
    let ageDays: number | null = null;
    if (refDateRaw) {
      const refDate = new Date(refDateRaw);
      if (!isNaN(refDate.getTime())) {
        ageDays = Math.max(0, Math.floor((now.getTime() - refDate.getTime()) / (24 * 60 * 60 * 1000)));
      }
    }

    const safetyStock = Math.max(5, Math.ceil(item.reorderPoint * 0.5));
    const turnoverStatus: 'CALCULATED' | 'INSUFFICIENT_SALES_HISTORY' = item.hasSalesHistory
      ? 'CALCULATED'
      : 'INSUFFICIENT_SALES_HISTORY';

    const avgInventory = Math.max(1, item.availableStock);
    const inventoryTurnover = item.hasSalesHistory
      ? Number((item.unitsFulfilledLast30Days / avgInventory).toFixed(2))
      : null;

    itemsWithTurnover.push({
      sku: item.sku,
      availableStock: item.availableStock,
      unitsFulfilledLast30Days: item.unitsFulfilledLast30Days,
      inventoryTurnover,
      turnoverStatus,
      safetyStock,
      reorderPoint: item.reorderPoint
    });

    if (item.availableStock > 0) {
      if (ageDays !== null && ageDays > 90 && item.unitsFulfilledLast90Days === 0) {
        deadStockCount += 1;
        slowMovingItems.push({
          inventoryItemId: item.inventoryItemId,
          sku: item.sku,
          warehouseName: item.warehouseName || 'Store Default Ledger',
          availableStock: item.availableStock,
          ageDays,
          unitsFulfilledLast30Days: item.unitsFulfilledLast30Days,
          classification: 'DEAD_STOCK',
          inventoryTurnover,
          turnoverStatus
        });
      } else if (
        (ageDays !== null && ageDays > 60) ||
        (item.hasSalesHistory && item.unitsFulfilledLast30Days <= 2)
      ) {
        slowMovingCount += 1;
        slowMovingItems.push({
          inventoryItemId: item.inventoryItemId,
          sku: item.sku,
          warehouseName: item.warehouseName || 'Store Default Ledger',
          availableStock: item.availableStock,
          ageDays,
          unitsFulfilledLast30Days: item.unitsFulfilledLast30Days,
          classification: 'SLOW_MOVING',
          inventoryTurnover,
          turnoverStatus
        });
      }
    }
  }

  return {
    lowStockCount,
    slowMovingItems,
    deadStockCount,
    slowMovingCount,
    itemsWithTurnover
  };
}

export interface SupplierOptionForReorder {
  supplierId: string;
  supplierName: string;
  supplierProductId: string;
  unitCost: number | null;
  shippingCost: number | null;
  expectedLandedCost: number | null;
  currency: string;
  verificationStatus: string;
  reliabilityScore: number | null;
}

export interface DetailedReorderRecommendation {
  inventoryItemId: string;
  productToReorder: string;
  sku: string;
  preferredWarehouseId: string | null;
  preferredWarehouseName: string;
  suggestedQuantity: number;
  supportingStockData: {
    availableStock: number;
    reservedStock: number;
    incomingStock: number;
    inTransitStock: number;
    reorderPoint: number;
    safetyStock: number;
  };
  supplierOptions: SupplierOptionForReorder[];
  expectedLandedCost: number | null;
  currency: string;
  evidenceConfidence: number;
  isDraftOnly: true;
  autoOrderCreated: false;
  urgency: 'CRITICAL' | 'HIGH' | 'MEDIUM';
  reason: string;
}

/**
 * Phase 2.10 Reorder Recommendations Engine
 * Recommendations remain drafts only. Never automatically creates or submits purchase orders.
 */
export function generateDetailedReorderRecommendations(
  items: Array<{
    inventoryItemId: string;
    productTitle?: string;
    sku: string;
    warehouseId?: string | null;
    warehouseName?: string;
    availableStock: number;
    reservedStock: number;
    incomingStock: number;
    inTransitStock: number;
    reorderPoint: number;
    unitCost: number;
    currency: string;
    hasSalesHistory: boolean;
  }>,
  supplierOptionsBySku: Record<string, SupplierOptionForReorder[]>
): {
  totalRecommendations: number;
  recommendations: DetailedReorderRecommendation[];
  disclaimer: string;
} {
  const recommendations: DetailedReorderRecommendation[] = [];

  for (const item of items) {
    if (item.availableStock > item.reorderPoint) continue;

    const safetyStock = Math.max(5, Math.ceil(item.reorderPoint * 0.5));
    const projectedStock = item.availableStock + item.incomingStock + item.inTransitStock;
    const targetStock = Math.max(item.reorderPoint * 3, safetyStock * 4, 25);
    const suggestedQuantity = Math.max(0, targetStock - projectedStock);

    if (suggestedQuantity <= 0) continue;

    const options = supplierOptionsBySku[item.sku] || [];
    const bestOption = options.find((o) => o.expectedLandedCost !== null) || options[0] || null;
    const expectedLandedCost =
      bestOption && bestOption.expectedLandedCost !== null
        ? Number((bestOption.expectedLandedCost * suggestedQuantity).toFixed(2))
        : item.unitCost > 0
        ? Number((item.unitCost * suggestedQuantity).toFixed(2))
        : null;

    let confidence = 40;
    if (item.hasSalesHistory) confidence += 25;
    if (options.length > 0) confidence += 20;
    if (bestOption?.reliabilityScore !== null && bestOption?.reliabilityScore !== undefined) confidence += 15;

    let urgency: 'CRITICAL' | 'HIGH' | 'MEDIUM' = 'MEDIUM';
    if (item.availableStock === 0 && projectedStock === 0) urgency = 'CRITICAL';
    else if (item.availableStock === 0 || projectedStock <= item.reorderPoint) urgency = 'HIGH';

    recommendations.push({
      inventoryItemId: item.inventoryItemId,
      productToReorder: item.productTitle || item.sku,
      sku: item.sku,
      preferredWarehouseId: item.warehouseId || null,
      preferredWarehouseName: item.warehouseName || 'Store Default Ledger',
      suggestedQuantity,
      supportingStockData: {
        availableStock: item.availableStock,
        reservedStock: item.reservedStock,
        incomingStock: item.incomingStock,
        inTransitStock: item.inTransitStock,
        reorderPoint: item.reorderPoint,
        safetyStock
      },
      supplierOptions: options,
      expectedLandedCost,
      currency: (bestOption?.currency || item.currency || 'USD').toUpperCase(),
      evidenceConfidence: Math.min(100, confidence),
      isDraftOnly: true,
      autoOrderCreated: false,
      urgency,
      reason: `Available stock (${item.availableStock}) is at/below reorder point (${item.reorderPoint}) with safety stock target ${safetyStock}.`
    });
  }

  return {
    totalRecommendations: recommendations.length,
    recommendations,
    disclaimer:
      'Draft reorder recommendations only. Purchase Orders are never created or submitted automatically.'
  };
}

export interface WeightedAverageCostInput {
  existingQuantity: number;
  existingUnitCost: number;
  newReceiptQuantity: number;
  newReceiptUnitCost: number;
}

/**
 * Phase 2.10.2 Moving Weighted-Average Inventory Costing
 * Formula: (Value of existing inventory + Value of new receipt) / (Existing quantity + New receipt quantity)
 */
export function calculateWeightedAverageCost(input: WeightedAverageCostInput): number {
  const { existingQuantity, existingUnitCost, newReceiptQuantity, newReceiptUnitCost } = input;

  if (
    !Number.isFinite(existingQuantity) ||
    !Number.isFinite(existingUnitCost) ||
    !Number.isFinite(newReceiptQuantity) ||
    !Number.isFinite(newReceiptUnitCost)
  ) {
    throw new Error('Weighted-average cost inputs must be finite numbers');
  }
  if (existingQuantity < 0 || existingUnitCost < 0 || newReceiptQuantity < 0 || newReceiptUnitCost < 0) {
    throw new Error('Weighted-average cost inputs must be non-negative');
  }

  const totalQty = existingQuantity + newReceiptQuantity;
  if (totalQty <= 0) {
    return 0;
  }
  if (existingQuantity === 0) {
    return Number(newReceiptUnitCost.toFixed(4));
  }
  if (newReceiptQuantity === 0) {
    return Number(existingUnitCost.toFixed(4));
  }

  const totalValue = existingQuantity * existingUnitCost + newReceiptQuantity * newReceiptUnitCost;
  return Number((totalValue / totalQty).toFixed(4));
}
