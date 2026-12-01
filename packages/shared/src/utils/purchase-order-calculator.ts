import { PurchaseOrderStatus, FulfillmentEventType } from '../enums';
import { SUPPORTED_CURRENCIES } from '../constants';

// ============================================================================
// PHASE 2.8: PURCHASE ORDER & FULFILLMENT DETERMINISTIC ENGINE
// ============================================================================

export const ALLOWED_PO_TRANSITIONS: Record<PurchaseOrderStatus, PurchaseOrderStatus[]> = {
  [PurchaseOrderStatus.DRAFT]: [
    PurchaseOrderStatus.PENDING_APPROVAL,
    PurchaseOrderStatus.CANCELLED
  ],
  [PurchaseOrderStatus.PENDING_APPROVAL]: [
    PurchaseOrderStatus.APPROVED,
    PurchaseOrderStatus.REJECTED,
    PurchaseOrderStatus.DRAFT, // If edited/retracted
    PurchaseOrderStatus.CANCELLED
  ],
  [PurchaseOrderStatus.APPROVED]: [
    PurchaseOrderStatus.SUBMITTED_TO_SUPPLIER,
    PurchaseOrderStatus.DRAFT, // Approval invalidated due to edit
    PurchaseOrderStatus.CANCELLED
  ],
  [PurchaseOrderStatus.REJECTED]: [
    PurchaseOrderStatus.DRAFT,
    PurchaseOrderStatus.PENDING_APPROVAL,
    PurchaseOrderStatus.CANCELLED
  ],
  [PurchaseOrderStatus.SUBMITTED_TO_SUPPLIER]: [
    PurchaseOrderStatus.CONFIRMED,
    PurchaseOrderStatus.PARTIALLY_FULFILLED,
    PurchaseOrderStatus.FULFILLED,
    PurchaseOrderStatus.CANCELLED
  ],
  [PurchaseOrderStatus.CONFIRMED]: [
    PurchaseOrderStatus.PARTIALLY_FULFILLED,
    PurchaseOrderStatus.FULFILLED,
    PurchaseOrderStatus.CANCELLED
  ],
  [PurchaseOrderStatus.PARTIALLY_FULFILLED]: [
    PurchaseOrderStatus.PARTIALLY_FULFILLED,
    PurchaseOrderStatus.FULFILLED,
    PurchaseOrderStatus.CANCELLED
  ],
  [PurchaseOrderStatus.FULFILLED]: [],
  [PurchaseOrderStatus.CANCELLED]: []
};

export function canTransitionPurchaseOrderStatus(
  from: PurchaseOrderStatus,
  to: PurchaseOrderStatus
): boolean {
  const allowed = ALLOWED_PO_TRANSITIONS[from];
  if (!allowed) return false;
  return allowed.includes(to);
}

export function validateCurrencyCode(currency: string): boolean {
  if (!currency || typeof currency !== 'string') return false;
  const normalized = currency.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(normalized)) return false;
  return (SUPPORTED_CURRENCIES as readonly string[]).includes(normalized);
}

export interface PurchaseOrderAdditionalCosts {
  packaging?: number;
  dutyTariff?: number;
  insurance?: number;
  inspection?: number;
  other?: number;
}

export interface PurchaseOrderCostInput {
  quantity: number;
  unitCost: number;
  shippingCost?: number;
  additionalCosts?: PurchaseOrderAdditionalCosts;
}

export interface PurchaseOrderCostResult {
  subtotal: number;
  shippingCost: number;
  additionalCostsTotal: number;
  totalPurchaseCost: number;
}

export function calculatePurchaseOrderTotals(
  input: PurchaseOrderCostInput
): PurchaseOrderCostResult {
  if (!Number.isInteger(input.quantity) || input.quantity < 1) {
    throw new Error('Quantity must be a positive integer >= 1');
  }
  if (typeof input.unitCost !== 'number' || Number.isNaN(input.unitCost) || input.unitCost < 0) {
    throw new Error('Unit cost must be a non-negative number');
  }

  const shippingCost = input.shippingCost ?? 0;
  if (typeof shippingCost !== 'number' || Number.isNaN(shippingCost) || shippingCost < 0) {
    throw new Error('Shipping cost must be a non-negative number');
  }

  const add = input.additionalCosts || {};
  const fields = [add.packaging, add.dutyTariff, add.insurance, add.inspection, add.other];
  for (const val of fields) {
    if (val !== undefined && (typeof val !== 'number' || Number.isNaN(val) || val < 0)) {
      throw new Error('Additional cost values must be non-negative numbers');
    }
  }

  const additionalCostsTotal = Number(
    (
      (add.packaging || 0) +
      (add.dutyTariff || 0) +
      (add.insurance || 0) +
      (add.inspection || 0) +
      (add.other || 0)
    ).toFixed(2)
  );

  const subtotal = Number((input.quantity * input.unitCost).toFixed(2));
  const totalPurchaseCost = Number((subtotal + shippingCost + additionalCostsTotal).toFixed(2));

  return {
    subtotal,
    shippingCost: Number(shippingCost.toFixed(2)),
    additionalCostsTotal,
    totalPurchaseCost
  };
}

export interface InventoryReceiptInput {
  orderedQuantity: number;
  alreadyAccepted: number;
  alreadyDamaged: number;
  alreadyMissing: number;
  acceptedQuantity: number;
  damagedQuantity?: number;
  missingQuantity?: number;
}

export interface InventoryReceiptResult {
  sellableInventoryDelta: number; // Strictly equals acceptedQuantity ONLY
  cumulativeAccepted: number;
  cumulativeDamaged: number;
  cumulativeMissing: number;
  cumulativeAccounted: number;
  remainingQuantity: number;
  isCompleteReceipt: boolean;
}

/**
 * Validates and computes physical inventory receipt adjustments.
 * Rule: Only verified acceptedQuantity increases sellable inventory.
 * Damaged and missing quantities are recorded separately and never increase sellable stock.
 */
export function calculateInventoryReceiptAdjustment(
  input: InventoryReceiptInput
): InventoryReceiptResult {
  const accepted = input.acceptedQuantity;
  const damaged = input.damagedQuantity ?? 0;
  const missing = input.missingQuantity ?? 0;

  if (!Number.isInteger(accepted) || accepted < 0) {
    throw new Error('Accepted quantity must be a non-negative integer');
  }
  if (!Number.isInteger(damaged) || damaged < 0) {
    throw new Error('Damaged quantity must be a non-negative integer');
  }
  if (!Number.isInteger(missing) || missing < 0) {
    throw new Error('Missing quantity must be a non-negative integer');
  }
  if (accepted + damaged + missing <= 0) {
    throw new Error('Receipt must account for at least 1 unit (accepted, damaged, or missing)');
  }

  const previousAccounted = input.alreadyAccepted + input.alreadyDamaged + input.alreadyMissing;
  const batchTotal = accepted + damaged + missing;
  const cumulativeAccounted = previousAccounted + batchTotal;

  if (cumulativeAccounted > input.orderedQuantity) {
    throw new Error(
      `Receipt quantities (${batchTotal}) exceed remaining ordered units (${Math.max(0, input.orderedQuantity - previousAccounted)})`
    );
  }

  const cumulativeAccepted = input.alreadyAccepted + accepted;
  const cumulativeDamaged = input.alreadyDamaged + damaged;
  const cumulativeMissing = input.alreadyMissing + missing;
  const remainingQuantity = input.orderedQuantity - cumulativeAccounted;

  return {
    sellableInventoryDelta: accepted,
    cumulativeAccepted,
    cumulativeDamaged,
    cumulativeMissing,
    cumulativeAccounted,
    remainingQuantity,
    isCompleteReceipt: remainingQuantity === 0
  };
}

export interface OrderPerformanceInput {
  id: string;
  status: PurchaseOrderStatus;
  submittedToSupplierAt?: Date | string | null;
  confirmedAt?: Date | string | null;
  expectedDeliveryDate?: Date | string | null;
  actualDeliveryDate?: Date | string | null;
  isRefunded?: boolean;
  receivedDamagedQuantity?: number;
  createdAt?: Date | string | null;
}

export interface FulfillmentEventPerformanceInput {
  id?: string;
  eventKey: string;
  purchaseOrderId: string;
  eventType: FulfillmentEventType;
  occurredAt?: Date | string | null;
  actualDeliveryDate?: Date | string | null;
}

export interface SupplierPerformanceCalculation {
  ordersPlaced: number;
  ordersFulfilled: number;
  onTimeDeliveries: number;
  onTimeDeliveryRate: number | null;
  cancelledOrders: number;
  cancellationRate: number | null;
  refundedOrders: number;
  refundRate: number | null;
  qualityComplaints: number;
  averageFulfillmentTimeDays: number | null;
  lastCalculatedAt: string;
}

const PLACED_STATUSES = new Set<PurchaseOrderStatus>([
  PurchaseOrderStatus.SUBMITTED_TO_SUPPLIER,
  PurchaseOrderStatus.CONFIRMED,
  PurchaseOrderStatus.PARTIALLY_FULFILLED,
  PurchaseOrderStatus.FULFILLED
]);

/**
 * Deterministically computes supplier performance metrics from actual PO and fulfillment records.
 * Prevents double-counting by deduplicating by purchaseOrderId and eventKey.
 * Unsubmitted drafts, pending approvals, and rejected POs are never counted as placed supplier orders.
 */
export function calculateSupplierPerformanceFromOrders(
  orders: OrderPerformanceInput[],
  events: FulfillmentEventPerformanceInput[] = []
): SupplierPerformanceCalculation {
  // Deduplicate orders by ID
  const uniqueOrdersMap = new Map<string, OrderPerformanceInput>();
  for (const order of orders) {
    if (order.id && !uniqueOrdersMap.has(order.id)) {
      uniqueOrdersMap.set(order.id, order);
    }
  }
  const uniqueOrders = Array.from(uniqueOrdersMap.values());

  // Deduplicate fulfillment events by (purchaseOrderId + eventKey)
  const uniqueEventsByPo = new Map<string, Map<string, FulfillmentEventPerformanceInput>>();
  for (const ev of events) {
    if (!ev.purchaseOrderId || !ev.eventKey) continue;
    if (!uniqueEventsByPo.has(ev.purchaseOrderId)) {
      uniqueEventsByPo.set(ev.purchaseOrderId, new Map());
    }
    const poMap = uniqueEventsByPo.get(ev.purchaseOrderId)!;
    if (!poMap.has(ev.eventKey)) {
      poMap.set(ev.eventKey, ev);
    }
  }

  let ordersPlaced = 0;
  let ordersFulfilled = 0;
  let onTimeEvaluated = 0;
  let onTimeDeliveries = 0;
  let cancelledOrders = 0;
  let refundedOrders = 0;
  let qualityComplaints = 0;
  const fulfillmentDurationsDays: number[] = [];

  for (const order of uniqueOrders) {
    const poEvents = Array.from(uniqueEventsByPo.get(order.id)?.values() || []);
    const wasSubmitted =
      PLACED_STATUSES.has(order.status) ||
      Boolean(order.submittedToSupplierAt) ||
      Boolean(order.confirmedAt);

    if (!wasSubmitted) {
      // Drafts, pending approvals, rejected orders, or drafts cancelled before submission
      // do not reflect supplier operational performance
      continue;
    }

    ordersPlaced += 1;

    if (order.status === PurchaseOrderStatus.CANCELLED) {
      cancelledOrders += 1;
    }

    const hasRefundEvent = poEvents.some((e) => e.eventType === FulfillmentEventType.REFUNDED);
    if (order.isRefunded || hasRefundEvent) {
      refundedOrders += 1;
    }

    const hasFailedDelivery = poEvents.some((e) => e.eventType === FulfillmentEventType.FAILED_DELIVERY);
    const hasDamagedReceipt = (order.receivedDamagedQuantity || 0) > 0;
    if (hasFailedDelivery || hasDamagedReceipt) {
      qualityComplaints += 1;
    }

    if (order.status === PurchaseOrderStatus.FULFILLED) {
      ordersFulfilled += 1;

      // Determine actual delivery date (from order or latest DELIVERED event)
      let deliveryDate: Date | null = order.actualDeliveryDate ? new Date(order.actualDeliveryDate) : null;
      if (!deliveryDate) {
        const deliveredEvents = poEvents
          .filter((e) => e.eventType === FulfillmentEventType.DELIVERED)
          .sort((a, b) => {
            const ta = new Date(a.actualDeliveryDate || a.occurredAt || 0).getTime();
            const tb = new Date(b.actualDeliveryDate || b.occurredAt || 0).getTime();
            return tb - ta;
          });
        if (deliveredEvents.length > 0) {
          const d = deliveredEvents[0].actualDeliveryDate || deliveredEvents[0].occurredAt;
          if (d) deliveryDate = new Date(d);
        }
      }

      if (deliveryDate && order.expectedDeliveryDate) {
        const expected = new Date(order.expectedDeliveryDate);
        // Compare end-of-day tolerance for expected date
        const expectedEndOfDay = new Date(expected.getTime());
        expectedEndOfDay.setUTCHours(23, 59, 59, 999);
        onTimeEvaluated += 1;
        if (deliveryDate.getTime() <= expectedEndOfDay.getTime()) {
          onTimeDeliveries += 1;
        }
      }

      const startRef = order.submittedToSupplierAt || order.confirmedAt || order.createdAt;
      if (deliveryDate && startRef) {
        const startDate = new Date(startRef);
        const diffMs = Math.max(0, deliveryDate.getTime() - startDate.getTime());
        const diffDays = diffMs / (1000 * 60 * 60 * 24);
        fulfillmentDurationsDays.push(diffDays);
      }
    }
  }

  const onTimeDeliveryRate =
    onTimeEvaluated > 0
      ? Number(((onTimeDeliveries / onTimeEvaluated) * 100).toFixed(1))
      : null;

  const cancellationRate =
    ordersPlaced > 0
      ? Number(((cancelledOrders / ordersPlaced) * 100).toFixed(1))
      : null;

  const refundRate =
    ordersPlaced > 0
      ? Number(((refundedOrders / ordersPlaced) * 100).toFixed(1))
      : null;

  const averageFulfillmentTimeDays =
    fulfillmentDurationsDays.length > 0
      ? Number(
          (
            fulfillmentDurationsDays.reduce((acc, v) => acc + v, 0) /
            fulfillmentDurationsDays.length
          ).toFixed(1)
        )
      : null;

  return {
    ordersPlaced,
    ordersFulfilled,
    onTimeDeliveries,
    onTimeDeliveryRate,
    cancelledOrders,
    cancellationRate,
    refundedOrders,
    refundRate,
    qualityComplaints,
    averageFulfillmentTimeDays,
    lastCalculatedAt: new Date().toISOString()
  };
}
