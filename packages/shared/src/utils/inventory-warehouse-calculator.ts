import { StockStatus, WarehouseTransferStatus } from '../enums';

export interface StockStatusInput {
  availableQuantity: number;
  reservedQuantity?: number;
  damagedQuantity?: number;
  inTransitQuantity?: number;
  incomingQuantity?: number;
  reorderThreshold?: number;
}

/**
 * Deterministically derives StockStatus from physical inventory counts.
 * Never claims stock is IN_STOCK unless availableQuantity > 0.
 */
export function computeStockStatus(input: StockStatusInput): StockStatus {
  const available = Math.max(0, input.availableQuantity || 0);
  const reserved = Math.max(0, input.reservedQuantity || 0);
  const damaged = Math.max(0, input.damagedQuantity || 0);
  const inTransit = Math.max(0, input.inTransitQuantity || 0);
  const threshold = Math.max(0, input.reorderThreshold ?? 10);

  if (available > threshold) {
    return StockStatus.IN_STOCK;
  }
  if (available > 0 && available <= threshold) {
    return StockStatus.LOW_STOCK;
  }
  // available === 0 below this point
  if (reserved > 0) {
    return StockStatus.RESERVED;
  }
  if (inTransit > 0) {
    return StockStatus.IN_TRANSIT;
  }
  if (damaged > 0) {
    return StockStatus.DAMAGED;
  }
  return StockStatus.OUT_OF_STOCK;
}

export interface InventoryValuationItemInput {
  sku: string;
  warehouseId?: string | null;
  warehouseName?: string;
  availableQuantity: number;
  reservedQuantity: number;
  damagedQuantity: number;
  inTransitQuantity: number;
  incomingQuantity: number;
  unitCost: number;
  currency: string;
}

export interface InventoryValuationReport {
  totalAvailableUnits: number;
  totalReservedUnits: number;
  totalDamagedUnits: number;
  totalInTransitUnits: number;
  totalIncomingUnits: number;
  valuationByCurrency: Record<
    string,
    {
      availableValue: number;
      reservedValue: number;
      inTransitValue: number;
      damagedValue: number;
      totalCommittedValue: number;
    }
  >;
  byWarehouse: Array<{
    warehouseId: string;
    warehouseName: string;
    skuCount: number;
    availableUnits: number;
    reservedUnits: number;
    inTransitUnits: number;
    damagedUnits: number;
    availableValue: number;
    currency: string;
  }>;
}

export function calculateInventoryValuation(items: InventoryValuationItemInput[]): InventoryValuationReport {
  let totalAvailableUnits = 0;
  let totalReservedUnits = 0;
  let totalDamagedUnits = 0;
  let totalInTransitUnits = 0;
  let totalIncomingUnits = 0;

  const valuationByCurrency: InventoryValuationReport['valuationByCurrency'] = {};
  const warehouseMap = new Map<
    string,
    {
      warehouseId: string;
      warehouseName: string;
      skuCount: number;
      availableUnits: number;
      reservedUnits: number;
      inTransitUnits: number;
      damagedUnits: number;
      availableValue: number;
      currency: string;
    }
  >();

  for (const item of items) {
    const avail = Math.max(0, item.availableQuantity || 0);
    const resv = Math.max(0, item.reservedQuantity || 0);
    const dmg = Math.max(0, item.damagedQuantity || 0);
    const transit = Math.max(0, item.inTransitQuantity || 0);
    const incoming = Math.max(0, item.incomingQuantity || 0);
    const unitCost = Math.max(0, item.unitCost || 0);
    const curr = (item.currency || 'USD').toUpperCase();

    totalAvailableUnits += avail;
    totalReservedUnits += resv;
    totalDamagedUnits += dmg;
    totalInTransitUnits += transit;
    totalIncomingUnits += incoming;

    if (!valuationByCurrency[curr]) {
      valuationByCurrency[curr] = {
        availableValue: 0,
        reservedValue: 0,
        inTransitValue: 0,
        damagedValue: 0,
        totalCommittedValue: 0
      };
    }

    const availVal = Number((avail * unitCost).toFixed(2));
    const resvVal = Number((resv * unitCost).toFixed(2));
    const transitVal = Number((transit * unitCost).toFixed(2));
    const dmgVal = Number((dmg * unitCost).toFixed(2));

    valuationByCurrency[curr].availableValue = Number((valuationByCurrency[curr].availableValue + availVal).toFixed(2));
    valuationByCurrency[curr].reservedValue = Number((valuationByCurrency[curr].reservedValue + resvVal).toFixed(2));
    valuationByCurrency[curr].inTransitValue = Number((valuationByCurrency[curr].inTransitValue + transitVal).toFixed(2));
    valuationByCurrency[curr].damagedValue = Number((valuationByCurrency[curr].damagedValue + dmgVal).toFixed(2));
    valuationByCurrency[curr].totalCommittedValue = Number(
      (valuationByCurrency[curr].availableValue + valuationByCurrency[curr].reservedValue + valuationByCurrency[curr].inTransitValue).toFixed(2)
    );

    const whKey = item.warehouseId || 'UNASSIGNED';
    const existingWh = warehouseMap.get(whKey);
    if (!existingWh) {
      warehouseMap.set(whKey, {
        warehouseId: whKey,
        warehouseName: item.warehouseName || (whKey === 'UNASSIGNED' ? 'Store Default Ledger' : whKey),
        skuCount: 1,
        availableUnits: avail,
        reservedUnits: resv,
        inTransitUnits: transit,
        damagedUnits: dmg,
        availableValue: availVal,
        currency: curr
      });
    } else {
      existingWh.skuCount += 1;
      existingWh.availableUnits += avail;
      existingWh.reservedUnits += resv;
      existingWh.inTransitUnits += transit;
      existingWh.damagedUnits += dmg;
      existingWh.availableValue = Number((existingWh.availableValue + availVal).toFixed(2));
    }
  }

  return {
    totalAvailableUnits,
    totalReservedUnits,
    totalDamagedUnits,
    totalInTransitUnits,
    totalIncomingUnits,
    valuationByCurrency,
    byWarehouse: Array.from(warehouseMap.values())
  };
}

export interface StockAgingItemInput {
  sku: string;
  warehouseId?: string | null;
  warehouseName?: string;
  availableQuantity: number;
  lastStockVerificationAt?: Date | string | null;
  lastVerifiedReceiptAt?: Date | string | null;
}

export interface StockAgingReport {
  buckets: {
    fresh_0_30_days: { itemCount: number; units: number };
    aging_31_60_days: { itemCount: number; units: number };
    slow_61_90_days: { itemCount: number; units: number };
    stale_over_90_days: { itemCount: number; units: number };
    unverified: { itemCount: number; units: number };
  };
  items: Array<{
    sku: string;
    warehouseName: string;
    availableQuantity: number;
    ageDays: number | null;
    bucket: '0-30d' | '31-60d' | '61-90d' | '90+d' | 'UNVERIFIED';
  }>;
}

export function calculateStockAging(items: StockAgingItemInput[], now: Date = new Date()): StockAgingReport {
  const buckets = {
    fresh_0_30_days: { itemCount: 0, units: 0 },
    aging_31_60_days: { itemCount: 0, units: 0 },
    slow_61_90_days: { itemCount: 0, units: 0 },
    stale_over_90_days: { itemCount: 0, units: 0 },
    unverified: { itemCount: 0, units: 0 }
  };

  const detailed: StockAgingReport['items'] = [];

  for (const item of items) {
    const units = Math.max(0, item.availableQuantity || 0);
    const refDateRaw = item.lastStockVerificationAt || item.lastVerifiedReceiptAt;
    let ageDays: number | null = null;
    let bucket: '0-30d' | '31-60d' | '61-90d' | '90+d' | 'UNVERIFIED' = 'UNVERIFIED';

    if (refDateRaw) {
      const refDate = new Date(refDateRaw);
      if (!isNaN(refDate.getTime())) {
        ageDays = Math.max(0, Math.floor((now.getTime() - refDate.getTime()) / (24 * 60 * 60 * 1000)));
        if (ageDays <= 30) {
          bucket = '0-30d';
          buckets.fresh_0_30_days.itemCount += 1;
          buckets.fresh_0_30_days.units += units;
        } else if (ageDays <= 60) {
          bucket = '31-60d';
          buckets.aging_31_60_days.itemCount += 1;
          buckets.aging_31_60_days.units += units;
        } else if (ageDays <= 90) {
          bucket = '61-90d';
          buckets.slow_61_90_days.itemCount += 1;
          buckets.slow_61_90_days.units += units;
        } else {
          bucket = '90+d';
          buckets.stale_over_90_days.itemCount += 1;
          buckets.stale_over_90_days.units += units;
        }
      }
    }

    if (bucket === 'UNVERIFIED') {
      buckets.unverified.itemCount += 1;
      buckets.unverified.units += units;
    }

    detailed.push({
      sku: item.sku,
      warehouseName: item.warehouseName || 'Store Default Ledger',
      availableQuantity: units,
      ageDays,
      bucket
    });
  }

  return { buckets, items: detailed };
}

export interface ReorderSuggestionInput {
  inventoryItemId: string;
  sku: string;
  warehouseId?: string | null;
  warehouseName?: string;
  storeId: string;
  availableQuantity: number;
  reservedQuantity: number;
  incomingQuantity: number;
  inTransitQuantity: number;
  reorderThreshold: number;
  unitCost?: number;
  currency?: string;
}

export interface ReorderSuggestion {
  inventoryItemId: string;
  sku: string;
  warehouseId: string | null;
  warehouseName: string;
  storeId: string;
  availableQuantity: number;
  incomingQuantity: number;
  inTransitQuantity: number;
  reorderThreshold: number;
  projectedStock: number;
  suggestedReorderQuantity: number;
  estimatedOrderCost: number | null;
  currency: string;
  urgency: 'CRITICAL' | 'HIGH' | 'MEDIUM';
  reason: string;
  autoOrderCreated: false;
}

export interface ReorderSuggestionsResult {
  totalAlerts: number;
  suggestions: ReorderSuggestion[];
  disclaimer: string;
}

/**
 * Generates advisory reorder suggestions for low-stock / out-of-stock SKUs.
 * STRICT RULE: Never creates Purchase Orders automatically.
 */
export function generateReorderSuggestions(items: ReorderSuggestionInput[]): ReorderSuggestionsResult {
  const suggestions: ReorderSuggestion[] = [];

  for (const item of items) {
    const avail = Math.max(0, item.availableQuantity || 0);
    const incoming = Math.max(0, item.incomingQuantity || 0);
    const inTransit = Math.max(0, item.inTransitQuantity || 0);
    const threshold = Math.max(0, item.reorderThreshold ?? 10);

    if (avail > threshold) continue;

    const projectedStock = avail + incoming + inTransit;
    const targetSafetyStock = Math.max(threshold * 3, 25);
    const suggestedQty = Math.max(0, targetSafetyStock - projectedStock);

    let urgency: 'CRITICAL' | 'HIGH' | 'MEDIUM' = 'MEDIUM';
    let reason = `Available stock (${avail}) is at or below reorder threshold (${threshold}).`;

    if (avail === 0 && projectedStock === 0) {
      urgency = 'CRITICAL';
      reason = `Out of stock with zero incoming or in-transit replenishment (threshold: ${threshold}).`;
    } else if (avail === 0) {
      urgency = 'HIGH';
      reason = `Available stock is 0 (${incoming} incoming, ${inTransit} in-transit not yet received).`;
    } else if (projectedStock <= threshold) {
      urgency = 'HIGH';
      reason = `Available (${avail}) and projected (${projectedStock}) stock remain at or below threshold (${threshold}).`;
    }

    const unitCost = item.unitCost && item.unitCost > 0 ? item.unitCost : null;

    suggestions.push({
      inventoryItemId: item.inventoryItemId,
      sku: item.sku,
      warehouseId: item.warehouseId || null,
      warehouseName: item.warehouseName || 'Store Default Ledger',
      storeId: item.storeId,
      availableQuantity: avail,
      incomingQuantity: incoming,
      inTransitQuantity: inTransit,
      reorderThreshold: threshold,
      projectedStock,
      suggestedReorderQuantity: suggestedQty,
      estimatedOrderCost: unitCost !== null ? Number((suggestedQty * unitCost).toFixed(2)) : null,
      currency: (item.currency || 'USD').toUpperCase(),
      urgency,
      reason,
      autoOrderCreated: false
    });
  }

  // Sort CRITICAL -> HIGH -> MEDIUM, then lowest available first
  const urgencyRank = { CRITICAL: 0, HIGH: 1, MEDIUM: 2 };
  suggestions.sort((a, b) => {
    const rankDiff = urgencyRank[a.urgency] - urgencyRank[b.urgency];
    if (rankDiff !== 0) return rankDiff;
    return a.availableQuantity - b.availableQuantity;
  });

  return {
    totalAlerts: suggestions.length,
    suggestions,
    disclaimer:
      'Advisory reorder suggestions only. No purchase orders are created automatically. Human review and formal Purchase Order approval are strictly required.'
  };
}

export const ALLOWED_WAREHOUSE_TRANSFER_TRANSITIONS: Record<WarehouseTransferStatus, WarehouseTransferStatus[]> = {
  [WarehouseTransferStatus.DRAFT]: [
    WarehouseTransferStatus.PENDING_APPROVAL,
    WarehouseTransferStatus.CANCELLED
  ],
  [WarehouseTransferStatus.PENDING_APPROVAL]: [
    WarehouseTransferStatus.APPROVED,
    WarehouseTransferStatus.REJECTED,
    WarehouseTransferStatus.CANCELLED
  ],
  [WarehouseTransferStatus.APPROVED]: [
    WarehouseTransferStatus.DISPATCHED,
    WarehouseTransferStatus.CANCELLED
  ],
  [WarehouseTransferStatus.DISPATCHED]: [
    WarehouseTransferStatus.RECEIVED
  ],
  [WarehouseTransferStatus.RECEIVED]: [],
  [WarehouseTransferStatus.REJECTED]: [
    WarehouseTransferStatus.CANCELLED
  ],
  [WarehouseTransferStatus.CANCELLED]: []
};

export function canTransitionWarehouseTransferStatus(
  from: WarehouseTransferStatus,
  to: WarehouseTransferStatus
): boolean {
  return (ALLOWED_WAREHOUSE_TRANSFER_TRANSITIONS[from] || []).includes(to);
}
