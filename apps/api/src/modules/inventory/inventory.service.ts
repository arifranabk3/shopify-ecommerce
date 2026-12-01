import mongoose, { Types } from 'mongoose';
import {
  WarehouseModel,
  InventoryItemModel,
  InventoryMovementModel,
  InventoryReceiptModel,
  PurchaseOrderModel,
  WarehouseTransferModel,
  SupplierProductModel
} from '@elvora/database';
import {
  ActorType,
  AuditResult,
  FulfillmentStatus,
  InventoryMovementType,
  PurchaseOrderStatus,
  WarehouseStatus,
  calculateInventoryReceiptAdjustment,
  calculateWeightedAverageCost,
  computeStockStatus
} from '@elvora/shared';
import { AuditEngine } from '@elvora/audit-engine';
import { recalculateSupplierPerformance } from '../purchase-orders/purchase-order.service';

export class InventoryDomainError extends Error {
  code: string;
  statusCode: number;
  details?: any[];

  constructor(code: string, message: string, statusCode = 400, details?: any[]) {
    super(message);
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

export async function generateNextTransferNumber(organizationId: string): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `TRF-${year}-`;
  const count = await WarehouseTransferModel.countDocuments({
    organizationId: new Types.ObjectId(organizationId),
    transferNumber: { $regex: `^${prefix}` }
  });
  return `${prefix}${String(count + 1).padStart(4, '0')}`;
}

export async function refreshItemStockStatus(itemId: Types.ObjectId | string, session?: mongoose.ClientSession) {
  const item = await InventoryItemModel.findById(itemId).session(session ?? null);
  if (!item) return null;

  const computedStatus = computeStockStatus({
    availableQuantity: item.availableQuantity,
    reservedQuantity: item.reservedQuantity,
    damagedQuantity: item.damagedQuantity,
    inTransitQuantity: item.inTransitQuantity,
    incomingQuantity: item.incomingQuantity,
    reorderThreshold: item.reorderThreshold
  });

  if (item.stockStatus !== computedStatus || item.sellableQuantity !== item.availableQuantity) {
    item.stockStatus = computedStatus;
    item.sellableQuantity = item.availableQuantity;
    await item.save({ session });
  }
  return item;
}

export interface RecordPOReceiptParams {
  organizationId: string;
  purchaseOrderId: string;
  userId: string;
  receiptKey: string;
  acceptedQuantity: number;
  damagedQuantity: number;
  missingQuantity: number;
  warehouseId?: string;
  warehouseLocation?: string;
  fulfillmentEventId?: string;
  inspectionNotes?: string;
  receivedAt?: string;
}

/**
 * Shared verified goods-receiving workflow used by both Phase 2.8 (/purchase-orders/:id/receipts)
 * and Phase 2.9 (/inventory/receive-po).
 * Enforces:
 * - Only submitted/confirmed/partially_fulfilled/fulfilled POs can receive goods.
 * - Approved POs and supplier dispatch never increase available stock; ONLY verified receipt does.
 * - Partial receipts supported; accepted, damaged, and missing tracked separately.
 * - Duplicate receiptKey strictly blocked (409).
 * - Writes immutable PURCHASE_RECEIVED (and DAMAGED if applicable) ledger movements.
 */
export async function recordVerifiedPurchaseOrderReceipt(params: RecordPOReceiptParams) {
  const orgObjId = new Types.ObjectId(params.organizationId);
  const po = await PurchaseOrderModel.findOne({
    _id: new Types.ObjectId(params.purchaseOrderId),
    organizationId: orgObjId
  });
  if (!po) {
    throw new InventoryDomainError('NOT_FOUND', 'Purchase order not found', 404);
  }

  const receivableStatuses = [
    PurchaseOrderStatus.SUBMITTED_TO_SUPPLIER,
    PurchaseOrderStatus.CONFIRMED,
    PurchaseOrderStatus.PARTIALLY_FULFILLED,
    PurchaseOrderStatus.FULFILLED
  ];
  if (!receivableStatuses.includes(po.status)) {
    throw new InventoryDomainError(
      'RECEIPT_NOT_ALLOWED',
      `Cannot record physical inventory receipt while purchase order is in '${po.status}' status. Order must be submitted to supplier first.`,
      400
    );
  }

  // Validate target warehouse if explicitly provided
  let resolvedWarehouseId: Types.ObjectId | null = null;
  let resolvedWarehouseLocation = params.warehouseLocation;

  if (params.warehouseId) {
    if (!Types.ObjectId.isValid(params.warehouseId)) {
      throw new InventoryDomainError('INVALID_WAREHOUSE_ID', 'Malformed warehouseId', 400);
    }
    const warehouse = await WarehouseModel.findOne({
      _id: new Types.ObjectId(params.warehouseId),
      organizationId: orgObjId
    }).lean();
    if (!warehouse) {
      throw new InventoryDomainError('WAREHOUSE_NOT_FOUND', 'Warehouse not found in active organization', 404);
    }
    if ((warehouse as any).status !== WarehouseStatus.ACTIVE) {
      throw new InventoryDomainError('WAREHOUSE_INACTIVE', 'Cannot receive goods into an inactive warehouse', 400);
    }
    if (
      Array.isArray((warehouse as any).storeIds) &&
      (warehouse as any).storeIds.length > 0 &&
      !(warehouse as any).storeIds.some((sId: Types.ObjectId) => sId.toString() === po.storeId.toString())
    ) {
      throw new InventoryDomainError(
        'STORE_MISMATCH',
        'Selected warehouse is not associated with the purchase order store',
        403
      );
    }
    resolvedWarehouseId = new Types.ObjectId(params.warehouseId);
    if (!resolvedWarehouseLocation) {
      resolvedWarehouseLocation = `${(warehouse as any).name} (${(warehouse as any).city}, ${(warehouse as any).country})`;
    }
  }

  // Duplicate receipt check
  const existingReceipt = await InventoryReceiptModel.findOne({
    organizationId: orgObjId,
    purchaseOrderId: po._id,
    receiptKey: params.receiptKey
  }).lean();
  if (existingReceipt) {
    throw new InventoryDomainError(
      'DUPLICATE_RECEIPT',
      `Inventory receipt with key '${params.receiptKey}' was already recorded`,
      409,
      [{ existingReceiptId: (existingReceipt as any)._id }]
    );
  }

  let adjustment;
  try {
    adjustment = calculateInventoryReceiptAdjustment({
      orderedQuantity: po.quantity,
      alreadyAccepted: po.receivedAcceptedQuantity,
      alreadyDamaged: po.receivedDamagedQuantity,
      alreadyMissing: po.receivedMissingQuantity,
      acceptedQuantity: params.acceptedQuantity,
      damagedQuantity: params.damagedQuantity,
      missingQuantity: params.missingQuantity
    });
  } catch (calcErr: any) {
    throw new InventoryDomainError('VALIDATION_ERROR', calcErr.message, 400);
  }

  const receivedAt = params.receivedAt ? new Date(params.receivedAt) : new Date();
  const totalReceivedThisBatch = params.acceptedQuantity + params.damagedQuantity + params.missingQuantity;

  // Lookup SupplierProduct to attach productId (researchId) if present
  const sp = await SupplierProductModel.findOne({
    _id: po.supplierProductId,
    organizationId: orgObjId
  }).lean();
  const productId = (sp as any)?.researchId || null;

  // Atomic upsert/update of InventoryItem scoped by (organizationId, storeId, warehouseId, sku)
  let inventoryItem = await InventoryItemModel.findOne({
    organizationId: orgObjId,
    storeId: po.storeId,
    warehouseId: resolvedWarehouseId,
    sku: po.sku
  });

  const previousAvailableQuantity = inventoryItem ? inventoryItem.availableQuantity : 0;
  const previousDamagedQuantity = inventoryItem ? inventoryItem.damagedQuantity : 0;
  const newAvailableQuantity = previousAvailableQuantity + adjustment.sellableInventoryDelta;

  if (!inventoryItem) {
    const initialStatus = computeStockStatus({
      availableQuantity: newAvailableQuantity,
      reservedQuantity: 0,
      damagedQuantity: params.damagedQuantity,
      inTransitQuantity: 0,
      incomingQuantity: 0,
      reorderThreshold: 10
    });

    inventoryItem = await InventoryItemModel.create({
      organizationId: orgObjId,
      storeId: po.storeId,
      warehouseId: resolvedWarehouseId,
      productId,
      productVariantId: po.selectedVariant?.label || po.selectedVariant?.color || null,
      sku: po.sku,
      supplierProductId: po.supplierProductId,
      availableQuantity: newAvailableQuantity,
      sellableQuantity: newAvailableQuantity,
      reservedQuantity: 0,
      incomingQuantity: 0,
      damagedQuantity: params.damagedQuantity,
      inTransitQuantity: 0,
      missingQuantity: params.missingQuantity,
      reorderThreshold: 10,
      unitCost: po.unitCost,
      currency: po.currency,
      costBasisSource: 'WEIGHTED_AVERAGE',
      stockStatus: initialStatus,
      lastVerifiedReceiptAt: receivedAt,
      lastStockVerificationAt: receivedAt,
      version: 1
    });
  } else {
    const nextIncoming = Math.max(0, (inventoryItem.incomingQuantity || 0) - totalReceivedThisBatch);
    const nextDamaged = (inventoryItem.damagedQuantity || 0) + params.damagedQuantity;
    const nextMissing = (inventoryItem.missingQuantity || 0) + params.missingQuantity;
    const nextStatus = computeStockStatus({
      availableQuantity: newAvailableQuantity,
      reservedQuantity: inventoryItem.reservedQuantity,
      damagedQuantity: nextDamaged,
      inTransitQuantity: inventoryItem.inTransitQuantity,
      incomingQuantity: nextIncoming,
      reorderThreshold: inventoryItem.reorderThreshold
    });

    const existingPhysicalQty =
      (inventoryItem.availableQuantity || 0) +
      (inventoryItem.reservedQuantity || 0) +
      (inventoryItem.damagedQuantity || 0);
    const weightedUnitCost =
      params.acceptedQuantity > 0
        ? calculateWeightedAverageCost({
            existingQuantity: existingPhysicalQty,
            existingUnitCost: inventoryItem.unitCost || 0,
            newReceiptQuantity: params.acceptedQuantity,
            newReceiptUnitCost: po.unitCost
          })
        : inventoryItem.unitCost || 0;

    const updated = await InventoryItemModel.findOneAndUpdate(
      { _id: inventoryItem._id, organizationId: orgObjId },
      {
        $inc: {
          availableQuantity: adjustment.sellableInventoryDelta,
          sellableQuantity: adjustment.sellableInventoryDelta,
          damagedQuantity: params.damagedQuantity,
          missingQuantity: params.missingQuantity,
          version: 1
        },
        $set: {
          incomingQuantity: nextIncoming,
          unitCost: weightedUnitCost,
          currency: po.currency,
          costBasisSource: 'WEIGHTED_AVERAGE',
          stockStatus: nextStatus,
          lastVerifiedReceiptAt: receivedAt,
          lastStockVerificationAt: receivedAt
        }
      },
      { new: true }
    );
    if (updated) inventoryItem = updated;
  }

  const receipt = await InventoryReceiptModel.create({
    organizationId: orgObjId,
    storeId: po.storeId,
    purchaseOrderId: po._id,
    supplierId: po.supplierId,
    supplierProductId: po.supplierProductId,
    productId,
    sku: po.sku,
    receiptKey: params.receiptKey,
    fulfillmentEventId:
      params.fulfillmentEventId && Types.ObjectId.isValid(params.fulfillmentEventId)
        ? new Types.ObjectId(params.fulfillmentEventId)
        : undefined,
    acceptedQuantity: params.acceptedQuantity,
    damagedQuantity: params.damagedQuantity,
    missingQuantity: params.missingQuantity,
    receivedQuantity: params.acceptedQuantity,
    remainingQuantity: params.acceptedQuantity,
    unitAcquisitionCost: po.unitCost,
    currency: po.currency,
    costCalculationMethod: 'WEIGHTED_AVERAGE',
    warehouseId: resolvedWarehouseId,
    warehouseLocation: resolvedWarehouseLocation,
    inspectionNotes: params.inspectionNotes,
    verifiedBy: new Types.ObjectId(params.userId),
    receivedAt,
    previousSellableQuantity: previousAvailableQuantity,
    newSellableQuantity: newAvailableQuantity
  });

  inventoryItem.lastReceiptId = receipt._id;
  await inventoryItem.save();

  // Immutable movement ledger entry for accepted goods received
  const movementsCreated: any[] = [];
  if (params.acceptedQuantity > 0) {
    const rcvMovement = await InventoryMovementModel.create({
      organizationId: orgObjId,
      storeId: po.storeId,
      warehouseId: resolvedWarehouseId,
      inventoryItemId: inventoryItem._id,
      productId,
      productVariantId: inventoryItem.productVariantId,
      sku: po.sku,
      movementKey: `PO_RCV:${po._id.toString()}:${params.receiptKey}`,
      movementType: InventoryMovementType.PURCHASE_RECEIVED,
      affectedField: 'availableQuantity',
      quantity: params.acceptedQuantity,
      previousQuantity: previousAvailableQuantity,
      newQuantity: newAvailableQuantity,
      referenceType: 'PurchaseOrder',
      referenceId: po._id.toString(),
      performedBy: new Types.ObjectId(params.userId),
      reason: params.inspectionNotes || `Verified goods receipt for ${po.poNumber} (${params.acceptedQuantity} accepted)`,
      metadata: {
        poNumber: po.poNumber,
        receiptId: receipt._id.toString(),
        receiptKey: params.receiptKey,
        damagedQuantity: params.damagedQuantity,
        missingQuantity: params.missingQuantity
      },
      occurredAt: receivedAt
    });
    movementsCreated.push(rcvMovement);
  }

  // Separate immutable ledger entry if damaged goods were received
  if (params.damagedQuantity > 0) {
    const dmgMovement = await InventoryMovementModel.create({
      organizationId: orgObjId,
      storeId: po.storeId,
      warehouseId: resolvedWarehouseId,
      inventoryItemId: inventoryItem._id,
      productId,
      productVariantId: inventoryItem.productVariantId,
      sku: po.sku,
      movementKey: `PO_DMG:${po._id.toString()}:${params.receiptKey}`,
      movementType: InventoryMovementType.DAMAGED,
      affectedField: 'damagedQuantity',
      quantity: params.damagedQuantity,
      previousQuantity: previousDamagedQuantity,
      newQuantity: previousDamagedQuantity + params.damagedQuantity,
      referenceType: 'PurchaseOrder',
      referenceId: po._id.toString(),
      performedBy: new Types.ObjectId(params.userId),
      reason: params.inspectionNotes || `Damaged units recorded during receipt of ${po.poNumber}`,
      metadata: {
        poNumber: po.poNumber,
        receiptId: receipt._id.toString(),
        receiptKey: params.receiptKey
      },
      occurredAt: receivedAt
    });
    movementsCreated.push(dmgMovement);
  }

  // Update PO cumulative receipt quantities and transition status cleanly
  const previousPoStatus = po.status;
  po.receivedAcceptedQuantity += params.acceptedQuantity;
  po.receivedDamagedQuantity += params.damagedQuantity;
  po.receivedMissingQuantity += params.missingQuantity;
  po.fulfilledQuantity = Math.max(po.fulfilledQuantity, adjustment.cumulativeAccounted);

  if (adjustment.isCompleteReceipt) {
    po.status = PurchaseOrderStatus.FULFILLED;
    po.fulfillmentStatus = FulfillmentStatus.DELIVERED;
    if (!po.actualDeliveryDate) {
      po.actualDeliveryDate = receivedAt;
    }
  } else if (adjustment.cumulativeAccounted > 0) {
    po.status = PurchaseOrderStatus.PARTIALLY_FULFILLED;
    po.fulfillmentStatus = FulfillmentStatus.PARTIALLY_DELIVERED;
  }

  if (po.status !== previousPoStatus) {
    po.statusHistory.push({
      fromStatus: previousPoStatus,
      toStatus: po.status,
      changedBy: new Types.ObjectId(params.userId),
      reason: `Physical receipt '${params.receiptKey}': ${params.acceptedQuantity} accepted, ${params.damagedQuantity} damaged, ${params.missingQuantity} missing`,
      metadata: { receiptId: receipt._id.toString(), warehouseId: resolvedWarehouseId?.toString() || null },
      changedAt: receivedAt
    });
  }

  await po.save();

  // Recalculate supplier metrics cleanly
  const updatedMetrics = await recalculateSupplierPerformance(params.organizationId, po.supplierId.toString());

  await AuditEngine.record({
    organizationId: params.organizationId,
    storeId: po.storeId.toString(),
    actorType: ActorType.USER,
    actorId: params.userId,
    action: 'INVENTORY_RECEIPT_RECORD',
    resourceType: 'InventoryReceipt',
    resourceId: receipt._id.toString(),
    result: AuditResult.SUCCESS,
    metadata: {
      poNumber: po.poNumber,
      purchaseOrderId: po._id.toString(),
      warehouseId: resolvedWarehouseId?.toString() || null,
      sku: po.sku,
      receiptKey: params.receiptKey,
      acceptedQuantity: params.acceptedQuantity,
      damagedQuantity: params.damagedQuantity,
      missingQuantity: params.missingQuantity,
      previousSellableQuantity: previousAvailableQuantity,
      newSellableQuantity: newAvailableQuantity,
      remainingQuantity: adjustment.remainingQuantity
    }
  });

  return {
    receipt,
    inventory: inventoryItem,
    movements: movementsCreated,
    purchaseOrder: po,
    remainingQuantity: adjustment.remainingQuantity,
    supplierPerformanceMetrics: updatedMetrics
  };
}

export interface CostHistoryMigrationResult {
  dryRun: boolean;
  scannedCount: number;
  migratedFromReceiptsCount: number;
  markedHistoricalCount: number;
  markedUnknownCount: number;
  skippedAlreadyMigratedCount: number;
  totalReconciledValue: number;
}

/**
 * Idempotent, dry-run-capable migration for existing InventoryItem records
 * without receipt-level cost history.
 */
export async function migrateInventoryCostHistory(params: {
  organizationId?: string;
  dryRun?: boolean;
}): Promise<CostHistoryMigrationResult> {
  const dryRun = Boolean(params.dryRun);
  const filter: Record<string, any> = {};
  if (params.organizationId) {
    filter.organizationId = new Types.ObjectId(params.organizationId);
  }

  const items = await InventoryItemModel.find(filter).lean();
  let migratedFromReceiptsCount = 0;
  let markedHistoricalCount = 0;
  let markedUnknownCount = 0;
  let skippedAlreadyMigratedCount = 0;
  let totalReconciledValue = 0;

  for (const item of items as any[]) {
    const physicalQty = (item.availableQuantity || 0) + (item.reservedQuantity || 0) + (item.damagedQuantity || 0);
    if (item.costBasisSource === 'WEIGHTED_AVERAGE' || item.costBasisSource === 'MIGRATED_HISTORICAL') {
      skippedAlreadyMigratedCount += 1;
      totalReconciledValue += physicalQty * (item.unitCost || 0);
      continue;
    }

    const receipts = await InventoryReceiptModel.find({
      organizationId: item.organizationId,
      storeId: item.storeId,
      warehouseId: item.warehouseId || null,
      sku: item.sku,
      unitAcquisitionCost: { $ne: null }
    }).lean();

    if (receipts.length > 0) {
      let runningQty = 0;
      let runningCost = 0;
      for (const r of receipts as any[]) {
        const rQty = r.receivedQuantity ?? r.acceptedQuantity ?? 0;
        const rCost = r.unitAcquisitionCost ?? 0;
        if (rQty > 0) {
          runningCost = calculateWeightedAverageCost({
            existingQuantity: runningQty,
            existingUnitCost: runningCost,
            newReceiptQuantity: rQty,
            newReceiptUnitCost: rCost
          });
          runningQty += rQty;
        }
      }
      if (!dryRun) {
        await InventoryItemModel.updateOne(
          { _id: item._id },
          { $set: { unitCost: runningCost, costBasisSource: 'WEIGHTED_AVERAGE' } }
        );
      }
      migratedFromReceiptsCount += 1;
      totalReconciledValue += physicalQty * runningCost;
    } else if ((item.unitCost || 0) > 0) {
      if (!dryRun) {
        await InventoryItemModel.updateOne(
          { _id: item._id },
          { $set: { costBasisSource: 'MIGRATED_HISTORICAL' } }
        );
      }
      markedHistoricalCount += 1;
      totalReconciledValue += physicalQty * (item.unitCost || 0);
    } else {
      if (!dryRun) {
        await InventoryItemModel.updateOne(
          { _id: item._id },
          { $set: { costBasisSource: 'UNKNOWN' } }
        );
      }
      markedUnknownCount += 1;
    }
  }

  return {
    dryRun,
    scannedCount: items.length,
    migratedFromReceiptsCount,
    markedHistoricalCount,
    markedUnknownCount,
    skippedAlreadyMigratedCount,
    totalReconciledValue: Number(totalReconciledValue.toFixed(2))
  };
}
