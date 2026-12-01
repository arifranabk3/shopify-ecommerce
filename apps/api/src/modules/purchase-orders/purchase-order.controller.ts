import { Router, Response } from 'express';
import { Types } from 'mongoose';
import {
  PurchaseOrderModel,
  FulfillmentEventModel,
  InventoryReceiptModel,
  InventoryItemModel,
  SupplierModel,
  SupplierProductModel,
  SourcingDecisionModel,
  StoreModel
} from '@elvora/database';
import {
  createPurchaseOrderSchema,
  updatePurchaseOrderSchema,
  requestPurchaseOrderApprovalSchema,
  reviewPurchaseOrderSchema,
  submitPurchaseOrderSchema,
  cancelPurchaseOrderSchema,
  recordFulfillmentEventSchema,
  recordInventoryReceiptSchema
} from '@elvora/validation';
import {
  ActorType,
  AuditResult,
  RiskLevel,
  PurchaseOrderStatus,
  FulfillmentEventType,
  FulfillmentStatus,
  SourcingDecisionStatus,
  canTransitionPurchaseOrderStatus,
  calculatePurchaseOrderTotals,
  calculateInventoryReceiptAdjustment,
  calculateSupplierOperationalReliability
} from '@elvora/shared';
import { AuditEngine } from '@elvora/audit-engine';
import { ApprovalEngine } from '@elvora/approval-engine';
import { sendSuccess, sendError } from '../../middleware/response';
import { authMiddleware, tenantMiddleware, AuthenticatedRequest } from '../../middleware/auth';
import {
  generatePurchaseOrderNumber,
  recalculateSupplierPerformance
} from './purchase-order.service';
import {
  InventoryDomainError,
  recordVerifiedPurchaseOrderReceipt
} from '../inventory/inventory.service';

export const purchaseOrderRouter = Router();

// Enforce authentication on all purchase order & fulfillment endpoints
purchaseOrderRouter.use(authMiddleware);

const REVIEWER_ROLES = ['OWNER', 'ADMIN', 'MANAGER'];
const OPERATOR_OR_HIGHER_ROLES = ['OWNER', 'ADMIN', 'MANAGER', 'OPERATOR'];

function computeApprovalRiskLevel(totalPurchaseCost: number): RiskLevel {
  if (totalPurchaseCost >= 10000) return RiskLevel.CRITICAL;
  if (totalPurchaseCost >= 2500) return RiskLevel.HIGH;
  if (totalPurchaseCost >= 500) return RiskLevel.MEDIUM;
  return RiskLevel.LOW;
}

// ============================================================================
// 1. PURCHASE ORDER DASHBOARD & LISTING
// ============================================================================

/**
 * GET /api/v1/purchase-orders
 * Lists organization-scoped purchase orders with filters, pagination, and KPI summary
 */
purchaseOrderRouter.get('/', tenantMiddleware(), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgObjId = new Types.ObjectId(req.organizationId!);
    const page = Math.max(1, parseInt((req.query.page as string) || '1', 10));
    const limit = Math.min(100, Math.max(1, parseInt((req.query.limit as string) || '20', 10)));
    const skip = (page - 1) * limit;

    const filter: any = { organizationId: orgObjId };

    if (req.query.status && req.query.status !== 'ALL') {
      filter.status = req.query.status;
    }
    if (req.query.storeId && Types.ObjectId.isValid(req.query.storeId as string)) {
      filter.storeId = new Types.ObjectId(req.query.storeId as string);
    }
    if (req.query.supplierId && Types.ObjectId.isValid(req.query.supplierId as string)) {
      filter.supplierId = new Types.ObjectId(req.query.supplierId as string);
    }
    if (req.query.search) {
      const rx = new RegExp((req.query.search as string).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [
        { poNumber: rx },
        { sku: rx },
        { supplierReferenceNumber: rx },
        { trackingNumber: rx }
      ];
    }

    const [items, total, allForSummary] = await Promise.all([
      PurchaseOrderModel.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('supplierId', 'name country verificationStatus')
        .populate('storeId', 'name currency country')
        .populate('createdBy', 'name email')
        .populate('approvedBy', 'name email')
        .lean(),
      PurchaseOrderModel.countDocuments(filter),
      PurchaseOrderModel.find({ organizationId: orgObjId })
        .select('status totalPurchaseCost currency')
        .lean()
    ]);

    const summary = {
      totalCount: allForSummary.length,
      draftCount: 0,
      pendingApprovalCount: 0,
      approvedCount: 0,
      inFulfillmentCount: 0,
      fulfilledCount: 0,
      cancelledOrRejectedCount: 0,
      totalCommittedValue: 0
    };

    for (const po of allForSummary as any[]) {
      if (po.status === PurchaseOrderStatus.DRAFT) summary.draftCount += 1;
      else if (po.status === PurchaseOrderStatus.PENDING_APPROVAL) summary.pendingApprovalCount += 1;
      else if (po.status === PurchaseOrderStatus.APPROVED) {
        summary.approvedCount += 1;
        summary.totalCommittedValue += po.totalPurchaseCost || 0;
      } else if (
        po.status === PurchaseOrderStatus.SUBMITTED_TO_SUPPLIER ||
        po.status === PurchaseOrderStatus.CONFIRMED ||
        po.status === PurchaseOrderStatus.PARTIALLY_FULFILLED
      ) {
        summary.inFulfillmentCount += 1;
        summary.totalCommittedValue += po.totalPurchaseCost || 0;
      } else if (po.status === PurchaseOrderStatus.FULFILLED) {
        summary.fulfilledCount += 1;
        summary.totalCommittedValue += po.totalPurchaseCost || 0;
      } else {
        summary.cancelledOrRejectedCount += 1;
      }
    }
    summary.totalCommittedValue = Number(summary.totalCommittedValue.toFixed(2));

    return sendSuccess(res, {
      items,
      summary,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit))
      }
    });
  } catch (err: any) {
    return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to list purchase orders', [], 500);
  }
});

// ============================================================================
// 2. INVENTORY SUMMARY & SUPPLIER ORDER HISTORY
// ============================================================================

/**
 * GET /api/v1/purchase-orders/inventory/summary
 * Returns store-scoped sellable inventory ledger updated strictly by verified receipts
 */
purchaseOrderRouter.get('/inventory/summary', tenantMiddleware(), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const query: any = { organizationId: new Types.ObjectId(req.organizationId!) };
    if (req.query.storeId && Types.ObjectId.isValid(req.query.storeId as string)) {
      query.storeId = new Types.ObjectId(req.query.storeId as string);
    }
    if (req.query.sku) {
      query.sku = (req.query.sku as string).trim();
    }

    const items = await InventoryItemModel.find(query)
      .sort({ updatedAt: -1 })
      .populate('storeId', 'name currency')
      .lean();

    return sendSuccess(res, items);
  } catch (err: any) {
    return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to retrieve inventory summary', [], 500);
  }
});

/**
 * GET /api/v1/purchase-orders/supplier/:supplierId/history
 * Returns Supplier Order History with real PO performance metrics and reliability evaluation
 */
purchaseOrderRouter.get('/supplier/:supplierId/history', tenantMiddleware(), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { supplierId } = req.params;
    if (!Types.ObjectId.isValid(supplierId)) {
      return sendError(res, 'INVALID_ID', 'Malformed supplier identifier', [], 400);
    }

    const orgObjId = new Types.ObjectId(req.organizationId!);
    const supObjId = new Types.ObjectId(supplierId);

    const supplier = await SupplierModel.findOne({ _id: supObjId, organizationId: orgObjId }).lean();
    if (!supplier) {
      return sendError(res, 'NOT_FOUND', 'Supplier not found in organization', [], 404);
    }

    const [orders, metrics] = await Promise.all([
      PurchaseOrderModel.find({ organizationId: orgObjId, supplierId: supObjId })
        .sort({ createdAt: -1 })
        .populate('storeId', 'name currency')
        .populate('createdBy', 'name email')
        .populate('approvedBy', 'name email')
        .lean(),
      recalculateSupplierPerformance(req.organizationId!, supplierId)
    ]);

    const reliability = calculateSupplierOperationalReliability({
      ordersPlaced: metrics.ordersPlaced,
      ordersFulfilled: metrics.ordersFulfilled,
      onTimeDeliveryRate: metrics.onTimeDeliveryRate,
      cancellationRate: metrics.cancellationRate,
      refundRate: metrics.refundRate,
      qualityComplaints: metrics.qualityComplaints,
      averageFulfillmentTimeDays: metrics.averageFulfillmentTimeDays,
      lastCalculatedAt: metrics.lastCalculatedAt
    });

    return sendSuccess(res, {
      supplier: {
        id: (supplier as any)._id,
        name: (supplier as any).name,
        country: (supplier as any).country,
        verificationStatus: (supplier as any).verificationStatus
      },
      performanceMetrics: metrics,
      reliabilityEvaluation: reliability,
      orders
    });
  } catch (err: any) {
    return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to fetch supplier order history', [], 500);
  }
});

// ============================================================================
// 3. CREATE PURCHASE ORDER (DRAFT)
// ============================================================================

/**
 * POST /api/v1/purchase-orders
 * Creates a new Purchase Order in DRAFT status. Never increases sellable inventory or executes payment.
 */
purchaseOrderRouter.post(
  '/',
  tenantMiddleware(OPERATOR_OR_HIGHER_ROLES),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const parsed = createPurchaseOrderSchema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(
          res,
          'VALIDATION_ERROR',
          parsed.error.errors[0]?.message || 'Invalid purchase order payload',
          parsed.error.errors,
          400
        );
      }

      const data = parsed.data;
      const orgObjId = new Types.ObjectId(req.organizationId!);

      if (
        !Types.ObjectId.isValid(data.storeId) ||
        !Types.ObjectId.isValid(data.supplierId) ||
        !Types.ObjectId.isValid(data.supplierProductId)
      ) {
        return sendError(res, 'INVALID_ID', 'Malformed store, supplier, or supplierProduct identifier', [], 400);
      }

      if (data.sourcingDecisionId && !Types.ObjectId.isValid(data.sourcingDecisionId)) {
        return sendError(res, 'INVALID_ID', 'Malformed sourcingDecisionId', [], 400);
      }

      // Duplicate order prevention via idempotencyKey
      if (data.idempotencyKey) {
        const existingPo = await PurchaseOrderModel.findOne({
          organizationId: orgObjId,
          idempotencyKey: data.idempotencyKey
        }).lean();

        if (existingPo) {
          return sendError(
            res,
            'DUPLICATE_ORDER',
            `A purchase order with idempotency key '${data.idempotencyKey}' already exists (${(existingPo as any).poNumber})`,
            [{ existingOrderId: (existingPo as any)._id, poNumber: (existingPo as any).poNumber }],
            409
          );
        }
      }

      // Strictly verify tenant ownership of Store, Supplier, and SupplierProduct
      const [store, supplier, supplierProduct] = await Promise.all([
        StoreModel.findOne({ _id: new Types.ObjectId(data.storeId), organizationId: orgObjId }).lean(),
        SupplierModel.findOne({ _id: new Types.ObjectId(data.supplierId), organizationId: orgObjId }).lean(),
        SupplierProductModel.findOne({
          _id: new Types.ObjectId(data.supplierProductId),
          organizationId: orgObjId
        }).lean()
      ]);

      if (!store) {
        return sendError(res, 'STORE_NOT_FOUND', 'Store not found in active organization', [], 404);
      }
      if (!supplier) {
        return sendError(res, 'SUPPLIER_NOT_FOUND', 'Supplier not found in active organization', [], 404);
      }
      if (!supplierProduct) {
        return sendError(res, 'SUPPLIER_PRODUCT_NOT_FOUND', 'Supplier product not found in active organization', [], 404);
      }
      if ((supplierProduct as any).supplierId.toString() !== (supplier as any)._id.toString()) {
        return sendError(
          res,
          'SUPPLIER_MISMATCH',
          'Supplier product does not belong to the specified supplier',
          [],
          400
        );
      }

      // Verify optional sourcing decision belongs to organization and is valid
      if (data.sourcingDecisionId) {
        const sourcingDecision = await SourcingDecisionModel.findOne({
          _id: new Types.ObjectId(data.sourcingDecisionId),
          organizationId: orgObjId
        }).lean();

        if (!sourcingDecision) {
          return sendError(res, 'SOURCING_DECISION_NOT_FOUND', 'Sourcing decision not found in active organization', [], 404);
        }
        if (
          (sourcingDecision as any).status === SourcingDecisionStatus.REJECTED ||
          (sourcingDecision as any).status === SourcingDecisionStatus.EXPIRED
        ) {
          return sendError(
            res,
            'INVALID_SOURCING_DECISION',
            `Cannot create purchase order from a ${(sourcingDecision as any).status} sourcing decision`,
            [],
            400
          );
        }
      }

      const totals = calculatePurchaseOrderTotals({
        quantity: data.quantity,
        unitCost: data.unitCost,
        shippingCost: data.shippingCost,
        additionalCosts: data.additionalCosts
      });

      const poNumber = await generatePurchaseOrderNumber(req.organizationId!);

      const po = await PurchaseOrderModel.create({
        poNumber,
        idempotencyKey: data.idempotencyKey,
        organizationId: orgObjId,
        storeId: new Types.ObjectId(data.storeId),
        supplierId: new Types.ObjectId(data.supplierId),
        supplierProductId: new Types.ObjectId(data.supplierProductId),
        sourcingDecisionId: data.sourcingDecisionId ? new Types.ObjectId(data.sourcingDecisionId) : undefined,
        sku: data.sku,
        selectedVariant: data.selectedVariant || {},
        quantity: data.quantity,
        unitCost: Number(data.unitCost.toFixed(2)),
        shippingCost: totals.shippingCost,
        additionalCosts: {
          packaging: data.additionalCosts?.packaging || 0,
          dutyTariff: data.additionalCosts?.dutyTariff || 0,
          insurance: data.additionalCosts?.insurance || 0,
          inspection: data.additionalCosts?.inspection || 0,
          other: data.additionalCosts?.other || 0
        },
        additionalCostsTotal: totals.additionalCostsTotal,
        totalPurchaseCost: totals.totalPurchaseCost,
        currency: data.currency,
        expectedDeliveryDate: data.expectedDeliveryDate ? new Date(data.expectedDeliveryDate) : null,
        supplierReferenceNumber: data.supplierReferenceNumber,
        status: PurchaseOrderStatus.DRAFT,
        fulfillmentStatus: FulfillmentStatus.PENDING,
        createdBy: req.user!._id,
        notes: data.notes,
        statusHistory: [
          {
            fromStatus: null,
            toStatus: PurchaseOrderStatus.DRAFT,
            changedBy: req.user!._id,
            reason: 'Purchase order draft created',
            changedAt: new Date()
          }
        ]
      });

      await AuditEngine.record({
        organizationId: req.organizationId!,
        storeId: data.storeId,
        actorType: ActorType.USER,
        actorId: req.user!._id.toString(),
        action: 'PURCHASE_ORDER_CREATE',
        resourceType: 'PurchaseOrder',
        resourceId: po._id.toString(),
        result: AuditResult.SUCCESS,
        metadata: {
          poNumber: po.poNumber,
          supplierId: data.supplierId,
          sku: po.sku,
          quantity: po.quantity,
          totalPurchaseCost: po.totalPurchaseCost,
          currency: po.currency
        }
      });

      return sendSuccess(res, po, undefined, 201);
    } catch (err: any) {
      if (err?.code === 11000) {
        return sendError(res, 'DUPLICATE_ORDER', 'Duplicate purchase order or idempotency key detected', [], 409);
      }
      return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to create purchase order', [], 500);
    }
  }
);

// ============================================================================
// 4. GET PURCHASE ORDER DETAILS
// ============================================================================

/**
 * GET /api/v1/purchase-orders/:id
 * Retrieves full Purchase Order details, approval history, fulfillment timeline, and inventory receipts
 */
purchaseOrderRouter.get('/:id', tenantMiddleware(), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    if (!Types.ObjectId.isValid(id)) {
      return sendError(res, 'INVALID_ID', 'Malformed purchase order identifier', [], 400);
    }

    const orgObjId = new Types.ObjectId(req.organizationId!);
    const po = await PurchaseOrderModel.findOne({
      _id: new Types.ObjectId(id),
      organizationId: orgObjId
    })
      .populate('supplierId', 'name country verificationStatus contactInformation performanceMetrics')
      .populate('storeId', 'name currency country')
      .populate('supplierProductId', 'supplierSku productCost shippingCost currency variantInformation deliveryEstimate')
      .populate('sourcingDecisionId', 'status overallRiskLevel decisionReason expectedGrossMargin')
      .populate('createdBy', 'name email')
      .populate('approvedBy', 'name email')
      .populate('submittedBy', 'name email')
      .populate('approvalRequestId', 'status riskLevel payloadHash expiresAt reviewedAt')
      .populate('approvalHistory.approverId', 'name email')
      .populate('statusHistory.changedBy', 'name email')
      .lean();

    if (!po) {
      return sendError(res, 'NOT_FOUND', 'Purchase order not found', [], 404);
    }

    const [fulfillmentEvents, receipts, inventoryItem] = await Promise.all([
      FulfillmentEventModel.find({
        organizationId: orgObjId,
        purchaseOrderId: (po as any)._id
      })
        .sort({ occurredAt: 1, createdAt: 1 })
        .populate('recordedBy', 'name email')
        .lean(),
      InventoryReceiptModel.find({
        organizationId: orgObjId,
        purchaseOrderId: (po as any)._id
      })
        .sort({ receivedAt: -1, createdAt: -1 })
        .populate('verifiedBy', 'name email')
        .lean(),
      InventoryItemModel.findOne({
        organizationId: orgObjId,
        storeId: (po as any).storeId._id || (po as any).storeId,
        sku: (po as any).sku
      }).lean()
    ]);

    return sendSuccess(res, {
      ...po,
      fulfillmentEvents,
      receipts,
      currentInventory: inventoryItem || {
        sku: (po as any).sku,
        sellableQuantity: 0,
        damagedQuantity: 0,
        missingQuantity: 0
      }
    });
  } catch (err: any) {
    return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to retrieve purchase order details', [], 500);
  }
});

// ============================================================================
// 5. UPDATE PURCHASE ORDER (WITH MANDATORY APPROVAL INVALIDATION)
// ============================================================================

/**
 * PATCH /api/v1/purchase-orders/:id
 * Edits PO fields. Any edit to an APPROVED PO strictly invalidates the prior approval and resets status to DRAFT.
 */
purchaseOrderRouter.patch(
  '/:id',
  tenantMiddleware(OPERATOR_OR_HIGHER_ROLES),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { id } = req.params;
      if (!Types.ObjectId.isValid(id)) {
        return sendError(res, 'INVALID_ID', 'Malformed purchase order identifier', [], 400);
      }

      const parsed = updatePurchaseOrderSchema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(
          res,
          'VALIDATION_ERROR',
          parsed.error.errors[0]?.message || 'Invalid update payload',
          parsed.error.errors,
          400
        );
      }

      const po = await PurchaseOrderModel.findOne({
        _id: new Types.ObjectId(id),
        organizationId: new Types.ObjectId(req.organizationId!)
      });
      if (!po) {
        return sendError(res, 'NOT_FOUND', 'Purchase order not found', [], 404);
      }

      // Cannot edit orders already submitted, fulfilled, or cancelled
      const editableStatuses = [
        PurchaseOrderStatus.DRAFT,
        PurchaseOrderStatus.PENDING_APPROVAL,
        PurchaseOrderStatus.APPROVED,
        PurchaseOrderStatus.REJECTED
      ];
      if (!editableStatuses.includes(po.status)) {
        return sendError(
          res,
          'INVALID_STATE',
          `Purchase order cannot be modified in '${po.status}' status`,
          [],
          400
        );
      }

      const data = parsed.data;
      const previousStatus = po.status;
      const previousQuantity = po.quantity;
      const previousTotal = po.totalPurchaseCost;
      const previousCurrency = po.currency;

      if (data.sku !== undefined) po.sku = data.sku;
      if (data.selectedVariant !== undefined) po.selectedVariant = data.selectedVariant;
      if (data.quantity !== undefined) po.quantity = data.quantity;
      if (data.unitCost !== undefined) po.unitCost = Number(data.unitCost.toFixed(2));
      if (data.shippingCost !== undefined) po.shippingCost = Number(data.shippingCost.toFixed(2));
      if (data.currency !== undefined) po.currency = data.currency;
      if (data.expectedDeliveryDate !== undefined) {
        po.expectedDeliveryDate = data.expectedDeliveryDate ? new Date(data.expectedDeliveryDate) : null;
      }
      if (data.supplierReferenceNumber !== undefined) po.supplierReferenceNumber = data.supplierReferenceNumber;
      if (data.notes !== undefined) po.notes = data.notes;

      if (data.additionalCosts !== undefined) {
        po.additionalCosts = {
          packaging: data.additionalCosts.packaging ?? po.additionalCosts.packaging ?? 0,
          dutyTariff: data.additionalCosts.dutyTariff ?? po.additionalCosts.dutyTariff ?? 0,
          insurance: data.additionalCosts.insurance ?? po.additionalCosts.insurance ?? 0,
          inspection: data.additionalCosts.inspection ?? po.additionalCosts.inspection ?? 0,
          other: data.additionalCosts.other ?? po.additionalCosts.other ?? 0
        };
      }

      const totals = calculatePurchaseOrderTotals({
        quantity: po.quantity,
        unitCost: po.unitCost,
        shippingCost: po.shippingCost,
        additionalCosts: po.additionalCosts
      });
      po.additionalCostsTotal = totals.additionalCostsTotal;
      po.totalPurchaseCost = totals.totalPurchaseCost;

      let approvalInvalidated = false;

      // STEP 3 CRITICAL RULE: Changing an APPROVED (or PENDING_APPROVAL) purchase order
      // invalidates the previous approval and requires fresh re-approval!
      if (
        previousStatus === PurchaseOrderStatus.APPROVED ||
        previousStatus === PurchaseOrderStatus.PENDING_APPROVAL
      ) {
        approvalInvalidated = true;
        const invalidationReason =
          data.editReason ||
          `Purchase order modified after ${previousStatus} (qty: ${previousQuantity}->${po.quantity}, total: ${previousTotal} ${previousCurrency}->${po.totalPurchaseCost} ${po.currency})`;

        // Cancel pending approval request if it was pending
        if (previousStatus === PurchaseOrderStatus.PENDING_APPROVAL && po.approvalRequestId) {
          try {
            await ApprovalEngine.cancel(po.approvalRequestId.toString());
          } catch {
            // Ignore if already transitioned
          }
        }

        // Archive invalidated approval snapshot in approvalHistory
        if (po.approvalRecord) {
          const plainRecord =
            typeof (po.approvalRecord as any).toObject === 'function'
              ? (po.approvalRecord as any).toObject()
              : po.approvalRecord;
          po.approvalHistory.push({
            approverId: plainRecord.approverId,
            approvedAt: plainRecord.approvedAt,
            approvedAmount: plainRecord.approvedAmount,
            currency: plainRecord.currency,
            reason: plainRecord.reason,
            approvalRequestId: plainRecord.approvalRequestId,
            auditLogId: plainRecord.auditLogId,
            action: 'INVALIDATED',
            invalidatedAt: new Date(),
            invalidationReason
          });
        }

        po.approvalRecord = null;
        po.approvedBy = null;
        po.approvedAt = null;
        po.approvalRequestId = null;
        po.status = PurchaseOrderStatus.DRAFT;

        po.statusHistory.push({
          fromStatus: previousStatus,
          toStatus: PurchaseOrderStatus.DRAFT,
          changedBy: req.user!._id,
          reason: `Approval invalidated: ${invalidationReason}`,
          metadata: {
            previousQuantity,
            newQuantity: po.quantity,
            previousTotal,
            newTotal: po.totalPurchaseCost,
            previousCurrency,
            newCurrency: po.currency
          },
          changedAt: new Date()
        });
      }

      await po.save();

      await AuditEngine.record({
        organizationId: req.organizationId!,
        storeId: po.storeId.toString(),
        actorType: ActorType.USER,
        actorId: req.user!._id.toString(),
        action: approvalInvalidated ? 'PURCHASE_ORDER_APPROVAL_INVALIDATED' : 'PURCHASE_ORDER_UPDATE',
        resourceType: 'PurchaseOrder',
        resourceId: po._id.toString(),
        result: AuditResult.SUCCESS,
        metadata: {
          poNumber: po.poNumber,
          previousStatus,
          newStatus: po.status,
          approvalInvalidated,
          previousQuantity,
          newQuantity: po.quantity,
          previousTotal,
          newTotal: po.totalPurchaseCost
        }
      });

      return sendSuccess(res, {
        purchaseOrder: po,
        approvalInvalidated
      });
    } catch (err: any) {
      return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to update purchase order', [], 500);
    }
  }
);

// ============================================================================
// 6. APPROVAL WORKFLOW (REQUEST, APPROVE/REJECT, SUBMIT TO SUPPLIER)
// ============================================================================

/**
 * POST /api/v1/purchase-orders/:id/request-approval
 * Submits a DRAFT or REJECTED PO into PENDING_APPROVAL and creates a hashed ApprovalRequest
 */
purchaseOrderRouter.post(
  '/:id/request-approval',
  tenantMiddleware(OPERATOR_OR_HIGHER_ROLES),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { id } = req.params;
      if (!Types.ObjectId.isValid(id)) {
        return sendError(res, 'INVALID_ID', 'Malformed purchase order identifier', [], 400);
      }

      const parsed = requestPurchaseOrderApprovalSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return sendError(res, 'VALIDATION_ERROR', parsed.error.errors[0]?.message || 'Invalid payload', [], 400);
      }

      const po = await PurchaseOrderModel.findOne({
        _id: new Types.ObjectId(id),
        organizationId: new Types.ObjectId(req.organizationId!)
      });
      if (!po) {
        return sendError(res, 'NOT_FOUND', 'Purchase order not found', [], 404);
      }

      if (!canTransitionPurchaseOrderStatus(po.status, PurchaseOrderStatus.PENDING_APPROVAL)) {
        return sendError(
          res,
          'INVALID_STATE_TRANSITION',
          `Cannot request approval when purchase order is in '${po.status}' status`,
          [],
          400
        );
      }

      const previousStatus = po.status;
      const riskLevel = computeApprovalRiskLevel(po.totalPurchaseCost);

      const approvalRequest = await ApprovalEngine.createRequest({
        organizationId: req.organizationId!,
        storeId: po.storeId.toString(),
        requestedBy: req.user!._id.toString(),
        actionType: 'PURCHASE_ORDER_APPROVE',
        resourceType: 'PurchaseOrder',
        resourceId: po._id.toString(),
        riskLevel,
        payload: {
          purchaseOrderId: po._id.toString(),
          poNumber: po.poNumber,
          supplierId: po.supplierId.toString(),
          supplierProductId: po.supplierProductId.toString(),
          sku: po.sku,
          quantity: po.quantity,
          unitCost: po.unitCost,
          shippingCost: po.shippingCost,
          additionalCostsTotal: po.additionalCostsTotal,
          totalPurchaseCost: po.totalPurchaseCost,
          currency: po.currency
        }
      });

      po.status = PurchaseOrderStatus.PENDING_APPROVAL;
      po.approvalRequestId = approvalRequest._id;
      po.statusHistory.push({
        fromStatus: previousStatus,
        toStatus: PurchaseOrderStatus.PENDING_APPROVAL,
        changedBy: req.user!._id,
        reason: parsed.data.reason || 'Submitted purchase order for explicit financial approval',
        metadata: { approvalRequestId: approvalRequest._id.toString(), totalPurchaseCost: po.totalPurchaseCost },
        changedAt: new Date()
      });

      await po.save();

      await AuditEngine.record({
        organizationId: req.organizationId!,
        storeId: po.storeId.toString(),
        actorType: ActorType.USER,
        actorId: req.user!._id.toString(),
        action: 'PURCHASE_ORDER_APPROVAL_REQUEST',
        resourceType: 'PurchaseOrder',
        resourceId: po._id.toString(),
        result: AuditResult.SUCCESS,
        metadata: {
          poNumber: po.poNumber,
          approvalRequestId: approvalRequest._id.toString(),
          totalPurchaseCost: po.totalPurchaseCost,
          currency: po.currency,
          riskLevel
        }
      });

      return sendSuccess(res, po);
    } catch (err: any) {
      return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to request purchase order approval', [], 500);
    }
  }
);

/**
 * POST /api/v1/purchase-orders/:id/review
 * Explicit human approval or rejection (OWNER, ADMIN, MANAGER only).
 * Records approver identity, timestamp, approved amount, currency, reason, and audit reference.
 * Strictly does NOT increase sellable inventory.
 */
purchaseOrderRouter.post(
  '/:id/review',
  tenantMiddleware(),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { id } = req.params;
      if (!Types.ObjectId.isValid(id)) {
        return sendError(res, 'INVALID_ID', 'Malformed purchase order identifier', [], 400);
      }

      const userRole = req.membership?.role || '';
      if (!REVIEWER_ROLES.includes(userRole)) {
        await AuditEngine.record({
          organizationId: req.organizationId!,
          actorType: ActorType.USER,
          actorId: req.user!._id.toString(),
          action: 'PURCHASE_ORDER_REVIEW_UNAUTHORIZED',
          resourceType: 'PurchaseOrder',
          resourceId: id,
          result: AuditResult.BLOCKED,
          metadata: { role: userRole, reason: 'Unauthorized role attempted PO review' }
        });
        return sendError(
          res,
          'FORBIDDEN',
          `Role '${userRole}' is not authorized to approve or reject purchase orders. Requires OWNER, ADMIN, or MANAGER.`,
          [],
          403
        );
      }

      const parsed = reviewPurchaseOrderSchema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(
          res,
          'VALIDATION_ERROR',
          parsed.error.errors[0]?.message || 'Invalid review payload',
          parsed.error.errors,
          400
        );
      }

      const po = await PurchaseOrderModel.findOne({
        _id: new Types.ObjectId(id),
        organizationId: new Types.ObjectId(req.organizationId!)
      });
      if (!po) {
        return sendError(res, 'NOT_FOUND', 'Purchase order not found', [], 404);
      }

      if (po.status !== PurchaseOrderStatus.PENDING_APPROVAL) {
        return sendError(
          res,
          'INVALID_STATE',
          `Only purchase orders in PENDING_APPROVAL can be reviewed (current: '${po.status}')`,
          [],
          400
        );
      }

      const { action, reason } = parsed.data;
      const now = new Date();

      if (po.approvalRequestId) {
        if (action === 'APPROVE') {
          await ApprovalEngine.approve(po.approvalRequestId.toString(), req.user!._id.toString(), userRole);
        } else {
          await ApprovalEngine.reject(po.approvalRequestId.toString(), req.user!._id.toString(), userRole);
        }
      }

      const auditEntry = await AuditEngine.record({
        organizationId: req.organizationId!,
        storeId: po.storeId.toString(),
        actorType: ActorType.USER,
        actorId: req.user!._id.toString(),
        action: action === 'APPROVE' ? 'PURCHASE_ORDER_APPROVED' : 'PURCHASE_ORDER_REJECTED',
        resourceType: 'PurchaseOrder',
        resourceId: po._id.toString(),
        result: AuditResult.SUCCESS,
        metadata: {
          poNumber: po.poNumber,
          action,
          reason,
          approvedAmount: po.totalPurchaseCost,
          currency: po.currency,
          reviewerRole: userRole,
          approvalRequestId: po.approvalRequestId?.toString()
        }
      });

      const approvalSnapshot = {
        action: action === 'APPROVE' ? ('APPROVED' as const) : ('REJECTED' as const),
        approverId: req.user!._id,
        approvedAt: now,
        approvedAmount: po.totalPurchaseCost,
        currency: po.currency,
        reason,
        approvalRequestId: po.approvalRequestId || undefined,
        auditLogId: auditEntry._id
      };

      const targetStatus =
        action === 'APPROVE' ? PurchaseOrderStatus.APPROVED : PurchaseOrderStatus.REJECTED;

      po.status = targetStatus;
      if (action === 'APPROVE') {
        po.approvedBy = req.user!._id;
        po.approvedAt = now;
        po.approvalRecord = approvalSnapshot;
      } else {
        po.approvedBy = null;
        po.approvedAt = null;
        po.approvalRecord = null;
      }

      po.approvalHistory.push(approvalSnapshot);
      po.statusHistory.push({
        fromStatus: PurchaseOrderStatus.PENDING_APPROVAL,
        toStatus: targetStatus,
        changedBy: req.user!._id,
        reason,
        metadata: {
          approvedAmount: po.totalPurchaseCost,
          currency: po.currency,
          auditLogId: auditEntry._id.toString()
        },
        changedAt: now
      });

      await po.save();

      return sendSuccess(res, po);
    } catch (err: any) {
      return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to review purchase order', [], 500);
    }
  }
);

/**
 * POST /api/v1/purchase-orders/:id/submit
 * Records explicitly authorized external submission of an APPROVED purchase order to a supplier.
 * Strictly validates ApprovalEngine execution policy (status APPROVED, valid hash, not invalidated).
 * Zero-cost policy: does NOT execute external paid API calls or automatic payments.
 */
purchaseOrderRouter.post(
  '/:id/submit',
  tenantMiddleware(OPERATOR_OR_HIGHER_ROLES),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { id } = req.params;
      if (!Types.ObjectId.isValid(id)) {
        return sendError(res, 'INVALID_ID', 'Malformed purchase order identifier', [], 400);
      }

      const parsed = submitPurchaseOrderSchema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(
          res,
          'VALIDATION_ERROR',
          parsed.error.errors[0]?.message || 'Invalid submission payload',
          parsed.error.errors,
          400
        );
      }

      const po = await PurchaseOrderModel.findOne({
        _id: new Types.ObjectId(id),
        organizationId: new Types.ObjectId(req.organizationId!)
      });
      if (!po) {
        return sendError(res, 'NOT_FOUND', 'Purchase order not found', [], 404);
      }

      if (po.status !== PurchaseOrderStatus.APPROVED || !po.approvalRequestId || !po.approvalRecord) {
        await AuditEngine.record({
          organizationId: req.organizationId!,
          storeId: po.storeId.toString(),
          actorType: ActorType.USER,
          actorId: req.user!._id.toString(),
          action: 'PURCHASE_ORDER_SUBMIT_BLOCKED',
          resourceType: 'PurchaseOrder',
          resourceId: po._id.toString(),
          result: AuditResult.BLOCKED,
          metadata: { currentStatus: po.status, reason: 'Unapproved purchase order cannot be submitted to supplier' }
        });
        return sendError(
          res,
          'APPROVAL_REQUIRED',
          `Purchase order must be explicitly APPROVED before submission to supplier (current: '${po.status}')`,
          [],
          403
        );
      }

      // Enforce ApprovalEngine execution authorization policy
      await ApprovalEngine.authorizeExecution(po.approvalRequestId.toString(), {
        organizationId: req.organizationId!,
        storeId: po.storeId.toString(),
        executorId: req.user!._id.toString(),
        executorRole: req.membership!.role,
        idempotencyKey: parsed.data.idempotencyKey || `po-submit-${po._id.toString()}`
      });

      const now = new Date();
      po.status = PurchaseOrderStatus.SUBMITTED_TO_SUPPLIER;
      po.supplierReferenceNumber = parsed.data.supplierReferenceNumber;
      po.submissionChannel = parsed.data.submissionChannel;
      po.submittedToSupplierAt = now;
      po.submittedBy = req.user!._id;
      po.statusHistory.push({
        fromStatus: PurchaseOrderStatus.APPROVED,
        toStatus: PurchaseOrderStatus.SUBMITTED_TO_SUPPLIER,
        changedBy: req.user!._id,
        reason:
          parsed.data.confirmationNote ||
          `Submitted externally via ${parsed.data.submissionChannel} (Ref: ${parsed.data.supplierReferenceNumber})`,
        metadata: {
          supplierReferenceNumber: parsed.data.supplierReferenceNumber,
          submissionChannel: parsed.data.submissionChannel
        },
        changedAt: now
      });

      await po.save();

      // Track incoming replenishment units on matching inventory record without ever increasing available stock
      await InventoryItemModel.findOneAndUpdate(
        { organizationId: new Types.ObjectId(req.organizationId!), storeId: po.storeId, sku: po.sku },
        { $inc: { incomingQuantity: po.quantity } }
      );

      // Recalculate supplier performance metrics deterministically
      await recalculateSupplierPerformance(req.organizationId!, po.supplierId.toString());

      await AuditEngine.record({
        organizationId: req.organizationId!,
        storeId: po.storeId.toString(),
        actorType: ActorType.USER,
        actorId: req.user!._id.toString(),
        action: 'PURCHASE_ORDER_SUBMITTED_TO_SUPPLIER',
        resourceType: 'PurchaseOrder',
        resourceId: po._id.toString(),
        result: AuditResult.SUCCESS,
        metadata: {
          poNumber: po.poNumber,
          supplierReferenceNumber: po.supplierReferenceNumber,
          submissionChannel: po.submissionChannel,
          totalPurchaseCost: po.totalPurchaseCost,
          currency: po.currency
        }
      });

      return sendSuccess(res, po);
    } catch (err: any) {
      if (err?.message?.includes('Execution blocked')) {
        return sendError(res, 'EXECUTION_BLOCKED', err.message, [], 403);
      }
      return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to submit purchase order', [], 500);
    }
  }
);

/**
 * POST /api/v1/purchase-orders/:id/cancel
 * Cancels a purchase order and updates supplier cancellation/refund performance metrics if already submitted
 */
purchaseOrderRouter.post(
  '/:id/cancel',
  tenantMiddleware(OPERATOR_OR_HIGHER_ROLES),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { id } = req.params;
      if (!Types.ObjectId.isValid(id)) {
        return sendError(res, 'INVALID_ID', 'Malformed purchase order identifier', [], 400);
      }

      const parsed = cancelPurchaseOrderSchema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(
          res,
          'VALIDATION_ERROR',
          parsed.error.errors[0]?.message || 'Invalid cancellation payload',
          parsed.error.errors,
          400
        );
      }

      const po = await PurchaseOrderModel.findOne({
        _id: new Types.ObjectId(id),
        organizationId: new Types.ObjectId(req.organizationId!)
      });
      if (!po) {
        return sendError(res, 'NOT_FOUND', 'Purchase order not found', [], 404);
      }

      if (!canTransitionPurchaseOrderStatus(po.status, PurchaseOrderStatus.CANCELLED)) {
        return sendError(
          res,
          'INVALID_STATE_TRANSITION',
          `Cannot cancel purchase order in '${po.status}' status`,
          [],
          400
        );
      }

      const previousStatus = po.status;
      if (previousStatus === PurchaseOrderStatus.PENDING_APPROVAL && po.approvalRequestId) {
        try {
          await ApprovalEngine.cancel(po.approvalRequestId.toString());
        } catch {
          // Ignore if already resolved
        }
      }

      const now = new Date();
      po.status = PurchaseOrderStatus.CANCELLED;
      po.fulfillmentStatus = FulfillmentStatus.CANCELLED;
      po.cancelledAt = now;
      po.cancellationReason = parsed.data.reason;
      if (parsed.data.isRefunded) {
        po.isRefunded = true;
      }
      po.statusHistory.push({
        fromStatus: previousStatus,
        toStatus: PurchaseOrderStatus.CANCELLED,
        changedBy: req.user!._id,
        reason: parsed.data.reason,
        metadata: { isRefunded: parsed.data.isRefunded },
        changedAt: now
      });

      await po.save();

      // Update supplier metrics & clear unreceived incoming quantity if this PO was already submitted
      if (po.submittedToSupplierAt) {
        const unreceivedQty = Math.max(
          0,
          po.quantity - (po.receivedAcceptedQuantity + po.receivedDamagedQuantity + po.receivedMissingQuantity)
        );
        if (unreceivedQty > 0) {
          const matchedItem = await InventoryItemModel.findOne({
            organizationId: new Types.ObjectId(req.organizationId!),
            storeId: po.storeId,
            sku: po.sku
          });
          if (matchedItem && matchedItem.incomingQuantity > 0) {
            matchedItem.incomingQuantity = Math.max(0, matchedItem.incomingQuantity - unreceivedQty);
            await matchedItem.save();
          }
        }
        await recalculateSupplierPerformance(req.organizationId!, po.supplierId.toString());
      }

      await AuditEngine.record({
        organizationId: req.organizationId!,
        storeId: po.storeId.toString(),
        actorType: ActorType.USER,
        actorId: req.user!._id.toString(),
        action: 'PURCHASE_ORDER_CANCELLED',
        resourceType: 'PurchaseOrder',
        resourceId: po._id.toString(),
        result: AuditResult.SUCCESS,
        metadata: {
          poNumber: po.poNumber,
          previousStatus,
          reason: parsed.data.reason,
          isRefunded: parsed.data.isRefunded
        }
      });

      return sendSuccess(res, po);
    } catch (err: any) {
      return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to cancel purchase order', [], 500);
    }
  }
);

// ============================================================================
// 7. FULFILLMENT TRACKING & SUPPLIER PERFORMANCE INTEGRATION
// ============================================================================

/**
 * GET /api/v1/purchase-orders/:id/fulfillment
 * Returns chronological fulfillment timeline for a PO
 */
purchaseOrderRouter.get('/:id/fulfillment', tenantMiddleware(), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    if (!Types.ObjectId.isValid(id)) {
      return sendError(res, 'INVALID_ID', 'Malformed purchase order identifier', [], 400);
    }

    const orgObjId = new Types.ObjectId(req.organizationId!);
    const po = await PurchaseOrderModel.findOne({ _id: new Types.ObjectId(id), organizationId: orgObjId }).lean();
    if (!po) {
      return sendError(res, 'NOT_FOUND', 'Purchase order not found', [], 404);
    }

    const events = await FulfillmentEventModel.find({
      organizationId: orgObjId,
      purchaseOrderId: (po as any)._id
    })
      .sort({ occurredAt: 1, createdAt: 1 })
      .populate('recordedBy', 'name email')
      .lean();

    return sendSuccess(res, events);
  } catch (err: any) {
    return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to fetch fulfillment timeline', [], 500);
  }
});

/**
 * POST /api/v1/purchase-orders/:id/fulfillment
 * Records manual fulfillment event (deduplicated via eventKey) and recalculates supplier performance
 */
purchaseOrderRouter.post(
  '/:id/fulfillment',
  tenantMiddleware(OPERATOR_OR_HIGHER_ROLES),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { id } = req.params;
      if (!Types.ObjectId.isValid(id)) {
        return sendError(res, 'INVALID_ID', 'Malformed purchase order identifier', [], 400);
      }

      const parsed = recordFulfillmentEventSchema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(
          res,
          'VALIDATION_ERROR',
          parsed.error.errors[0]?.message || 'Invalid fulfillment event payload',
          parsed.error.errors,
          400
        );
      }

      const orgObjId = new Types.ObjectId(req.organizationId!);
      const po = await PurchaseOrderModel.findOne({
        _id: new Types.ObjectId(id),
        organizationId: orgObjId
      });
      if (!po) {
        return sendError(res, 'NOT_FOUND', 'Purchase order not found', [], 404);
      }

      const validFulfillmentPoStatuses = [
        PurchaseOrderStatus.SUBMITTED_TO_SUPPLIER,
        PurchaseOrderStatus.CONFIRMED,
        PurchaseOrderStatus.PARTIALLY_FULFILLED,
        PurchaseOrderStatus.FULFILLED
      ];

      if (
        !validFulfillmentPoStatuses.includes(po.status) &&
        !(po.status === PurchaseOrderStatus.CANCELLED && parsed.data.eventType === FulfillmentEventType.REFUNDED)
      ) {
        return sendError(
          res,
          'INVALID_STATE',
          `Cannot record fulfillment event while purchase order is in '${po.status}' status`,
          [],
          400
        );
      }

      const data = parsed.data;

      // Strict deduplication check to prevent duplicate fulfillment events / double-counting
      const existingEvent = await FulfillmentEventModel.findOne({
        organizationId: orgObjId,
        purchaseOrderId: po._id,
        eventKey: data.eventKey
      }).lean();

      if (existingEvent) {
        return sendError(
          res,
          'DUPLICATE_FULFILLMENT_EVENT',
          `Fulfillment event with key '${data.eventKey}' was already recorded for ${po.poNumber}`,
          [{ existingEventId: (existingEvent as any)._id }],
          409
        );
      }

      const occurredAt = data.occurredAt ? new Date(data.occurredAt) : new Date();
      const actualDeliveryDate = data.actualDeliveryDate ? new Date(data.actualDeliveryDate) : null;
      const isDelayed =
        data.eventType === FulfillmentEventType.DELAYED ||
        Boolean(
          actualDeliveryDate &&
            po.expectedDeliveryDate &&
            actualDeliveryDate.getTime() > new Date(po.expectedDeliveryDate).getTime() + 86400000
        );

      const event = await FulfillmentEventModel.create({
        organizationId: orgObjId,
        storeId: po.storeId,
        purchaseOrderId: po._id,
        supplierId: po.supplierId,
        eventKey: data.eventKey,
        eventType: data.eventType,
        trackingNumber: data.trackingNumber,
        shippingCarrier: data.shippingCarrier,
        quantityFulfilled: data.quantityFulfilled,
        actualDeliveryDate,
        estimatedDeliveryDate: data.estimatedDeliveryDate ? new Date(data.estimatedDeliveryDate) : null,
        isDelayed,
        notes: data.notes,
        recordedBy: req.user!._id,
        occurredAt
      });

      const previousStatus = po.status;
      if (data.trackingNumber) po.trackingNumber = data.trackingNumber;
      if (data.shippingCarrier) po.shippingCarrier = data.shippingCarrier;
      if (data.estimatedDeliveryDate) po.expectedDeliveryDate = new Date(data.estimatedDeliveryDate);

      switch (data.eventType) {
        case FulfillmentEventType.ORDER_CONFIRMED:
          po.confirmedAt = po.confirmedAt || occurredAt;
          po.fulfillmentStatus = FulfillmentStatus.CONFIRMED;
          if (po.status === PurchaseOrderStatus.SUBMITTED_TO_SUPPLIER) {
            po.status = PurchaseOrderStatus.CONFIRMED;
          }
          break;
        case FulfillmentEventType.PROCESSING:
          po.fulfillmentStatus = FulfillmentStatus.PROCESSING;
          if (po.status === PurchaseOrderStatus.SUBMITTED_TO_SUPPLIER) {
            po.status = PurchaseOrderStatus.CONFIRMED;
          }
          break;
        case FulfillmentEventType.DISPATCHED:
          po.fulfillmentStatus = FulfillmentStatus.DISPATCHED;
          if (po.status === PurchaseOrderStatus.SUBMITTED_TO_SUPPLIER) {
            po.status = PurchaseOrderStatus.CONFIRMED;
          }
          break;
        case FulfillmentEventType.IN_TRANSIT:
          po.fulfillmentStatus = FulfillmentStatus.IN_TRANSIT;
          break;
        case FulfillmentEventType.DELAYED:
          po.fulfillmentStatus = FulfillmentStatus.DELAYED;
          break;
        case FulfillmentEventType.FAILED_DELIVERY:
          po.fulfillmentStatus = FulfillmentStatus.FAILED_DELIVERY;
          break;
        case FulfillmentEventType.PARTIAL_FULFILLMENT: {
          const addedQty = data.quantityFulfilled ?? 0;
          po.fulfilledQuantity = Math.min(po.quantity, po.fulfilledQuantity + addedQty);
          po.fulfillmentStatus =
            po.fulfilledQuantity >= po.quantity
              ? FulfillmentStatus.DELIVERED
              : FulfillmentStatus.PARTIALLY_DELIVERED;
          po.status =
            po.fulfilledQuantity >= po.quantity
              ? PurchaseOrderStatus.FULFILLED
              : PurchaseOrderStatus.PARTIALLY_FULFILLED;
          if (po.status === PurchaseOrderStatus.FULFILLED && (actualDeliveryDate || occurredAt)) {
            po.actualDeliveryDate = actualDeliveryDate || occurredAt;
          }
          break;
        }
        case FulfillmentEventType.DELIVERED: {
          const deliveredQty =
            data.quantityFulfilled !== undefined
              ? Math.min(po.quantity, po.fulfilledQuantity + data.quantityFulfilled)
              : po.quantity;
          po.fulfilledQuantity = deliveredQty;
          po.actualDeliveryDate = actualDeliveryDate || occurredAt;
          if (po.fulfilledQuantity >= po.quantity) {
            po.fulfillmentStatus = FulfillmentStatus.DELIVERED;
            po.status = PurchaseOrderStatus.FULFILLED;
          } else {
            po.fulfillmentStatus = FulfillmentStatus.PARTIALLY_DELIVERED;
            po.status = PurchaseOrderStatus.PARTIALLY_FULFILLED;
          }
          break;
        }
        case FulfillmentEventType.REFUNDED:
          po.isRefunded = true;
          break;
        case FulfillmentEventType.CANCELLED:
          po.status = PurchaseOrderStatus.CANCELLED;
          po.fulfillmentStatus = FulfillmentStatus.CANCELLED;
          po.cancelledAt = occurredAt;
          break;
      }

      if (po.status !== previousStatus) {
        po.statusHistory.push({
          fromStatus: previousStatus,
          toStatus: po.status,
          changedBy: req.user!._id,
          reason: data.notes || `Fulfillment event recorded: ${data.eventType}`,
          metadata: { eventId: event._id.toString(), eventKey: data.eventKey, eventType: data.eventType },
          changedAt: occurredAt
        });
      }

      await po.save();

      // Deterministically recalculate supplier operational performance from actual POs + events
      const updatedSupplierMetrics = await recalculateSupplierPerformance(
        req.organizationId!,
        po.supplierId.toString()
      );

      await AuditEngine.record({
        organizationId: req.organizationId!,
        storeId: po.storeId.toString(),
        actorType: ActorType.USER,
        actorId: req.user!._id.toString(),
        action: 'FULFILLMENT_EVENT_RECORDED',
        resourceType: 'PurchaseOrder',
        resourceId: po._id.toString(),
        result: AuditResult.SUCCESS,
        metadata: {
          poNumber: po.poNumber,
          eventId: event._id.toString(),
          eventKey: data.eventKey,
          eventType: data.eventType,
          trackingNumber: data.trackingNumber,
          shippingCarrier: data.shippingCarrier,
          newPoStatus: po.status
        }
      });

      return sendSuccess(
        res,
        {
          event,
          purchaseOrder: po,
          supplierPerformanceMetrics: updatedSupplierMetrics
        },
        undefined,
        201
      );
    } catch (err: any) {
      if (err?.code === 11000) {
        return sendError(res, 'DUPLICATE_FULFILLMENT_EVENT', 'Duplicate fulfillment event key detected', [], 409);
      }
      return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to record fulfillment event', [], 500);
    }
  }
);

// ============================================================================
// 8. INVENTORY INTEGRATION (VERIFIED RECEIPT ONLY, PARTIAL RECEIPT SUPPORT)
// ============================================================================

/**
 * GET /api/v1/purchase-orders/:id/receipts
 * Lists all verified inventory receipts for a purchase order
 */
purchaseOrderRouter.get('/:id/receipts', tenantMiddleware(), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    if (!Types.ObjectId.isValid(id)) {
      return sendError(res, 'INVALID_ID', 'Malformed purchase order identifier', [], 400);
    }

    const orgObjId = new Types.ObjectId(req.organizationId!);
    const po = await PurchaseOrderModel.findOne({ _id: new Types.ObjectId(id), organizationId: orgObjId }).lean();
    if (!po) {
      return sendError(res, 'NOT_FOUND', 'Purchase order not found', [], 404);
    }

    const receipts = await InventoryReceiptModel.find({
      organizationId: orgObjId,
      purchaseOrderId: (po as any)._id
    })
      .sort({ receivedAt: -1 })
      .populate('verifiedBy', 'name email')
      .lean();

    return sendSuccess(res, receipts);
  } catch (err: any) {
    return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to retrieve inventory receipts', [], 500);
  }
});

/**
 * POST /api/v1/purchase-orders/:id/receipts
 * Records verified physical receipt (supports partial receipts, damaged & missing tracking).
 * RULE: Sellable inventory increases ONLY upon verified receipt and ONLY by acceptedQuantity.
 */
purchaseOrderRouter.post(
  '/:id/receipts',
  tenantMiddleware(OPERATOR_OR_HIGHER_ROLES),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { id } = req.params;
      if (!Types.ObjectId.isValid(id)) {
        return sendError(res, 'INVALID_ID', 'Malformed purchase order identifier', [], 400);
      }

      const parsed = recordInventoryReceiptSchema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(
          res,
          'VALIDATION_ERROR',
          parsed.error.errors[0]?.message || 'Invalid inventory receipt payload',
          parsed.error.errors,
          400
        );
      }

      const result = await recordVerifiedPurchaseOrderReceipt({
        organizationId: req.organizationId!,
        purchaseOrderId: id,
        userId: req.user!._id.toString(),
        ...parsed.data
      });

      return sendSuccess(res, result, undefined, 201);
    } catch (err: any) {
      if (err instanceof InventoryDomainError) {
        return sendError(res, err.code, err.message, err.details || [], err.statusCode);
      }
      if (err?.code === 11000) {
        return sendError(res, 'DUPLICATE_RECEIPT', 'Duplicate inventory receipt key detected', [], 409);
      }
      return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to record inventory receipt', [], 500);
    }
  }
);
