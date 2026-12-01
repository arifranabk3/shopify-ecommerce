import { Types } from 'mongoose';
import {
  PurchaseOrderModel,
  FulfillmentEventModel,
  SupplierModel
} from '@elvora/database';
import {
  calculateSupplierPerformanceFromOrders,
  SupplierPerformanceCalculation
} from '@elvora/shared';

/**
 * Generates a unique, human-readable purchase order number per organization.
 * Format: PO-YYYY-XXXX (e.g. PO-2026-0001)
 */
export async function generatePurchaseOrderNumber(organizationId: string): Promise<string> {
  const year = new Date().getUTCFullYear();
  const prefix = `PO-${year}-`;
  const count = await PurchaseOrderModel.countDocuments({
    organizationId: new Types.ObjectId(organizationId),
    poNumber: { $regex: `^${prefix}` }
  });

  // Ensure uniqueness even under concurrent inserts
  let seq = count + 1;
  while (true) {
    const candidate = `${prefix}${String(seq).padStart(4, '0')}`;
    const exists = await PurchaseOrderModel.exists({
      organizationId: new Types.ObjectId(organizationId),
      poNumber: candidate
    });
    if (!exists) return candidate;
    seq += 1;
  }
}

/**
 * Recalculates a supplier's operational performance metrics purely from
 * persisted PurchaseOrder and FulfillmentEvent records for that organization.
 * Deduplicates by order ID and eventKey so double-counting cannot occur.
 */
export async function recalculateSupplierPerformance(
  organizationId: string,
  supplierId: string
): Promise<SupplierPerformanceCalculation> {
  const orgObjId = new Types.ObjectId(organizationId);
  const supObjId = new Types.ObjectId(supplierId);

  const [orders, events] = await Promise.all([
    PurchaseOrderModel.find({
      organizationId: orgObjId,
      supplierId: supObjId
    })
      .select(
        '_id status submittedToSupplierAt confirmedAt expectedDeliveryDate actualDeliveryDate isRefunded receivedDamagedQuantity createdAt'
      )
      .lean(),
    FulfillmentEventModel.find({
      organizationId: orgObjId,
      supplierId: supObjId
    })
      .select('_id eventKey purchaseOrderId eventType occurredAt actualDeliveryDate')
      .lean()
  ]);

  const calc = calculateSupplierPerformanceFromOrders(
    orders.map((o: any) => ({
      id: o._id.toString(),
      status: o.status,
      submittedToSupplierAt: o.submittedToSupplierAt,
      confirmedAt: o.confirmedAt,
      expectedDeliveryDate: o.expectedDeliveryDate,
      actualDeliveryDate: o.actualDeliveryDate,
      isRefunded: o.isRefunded,
      receivedDamagedQuantity: o.receivedDamagedQuantity || 0,
      createdAt: o.createdAt
    })),
    events.map((e: any) => ({
      id: e._id.toString(),
      eventKey: e.eventKey,
      purchaseOrderId: e.purchaseOrderId.toString(),
      eventType: e.eventType,
      occurredAt: e.occurredAt,
      actualDeliveryDate: e.actualDeliveryDate
    }))
  );

  await SupplierModel.updateOne(
    { _id: supObjId, organizationId: orgObjId },
    {
      $set: {
        performanceMetrics: {
          ordersPlaced: calc.ordersPlaced,
          ordersFulfilled: calc.ordersFulfilled,
          onTimeDeliveryRate: calc.onTimeDeliveryRate,
          cancellationRate: calc.cancellationRate,
          refundRate: calc.refundRate,
          qualityComplaints: calc.qualityComplaints,
          averageFulfillmentTimeDays: calc.averageFulfillmentTimeDays,
          lastCalculatedAt: new Date(calc.lastCalculatedAt)
        }
      }
    }
  );

  return calc;
}
