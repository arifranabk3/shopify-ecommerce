import { Router, Response } from 'express';
import mongoose, { Types } from 'mongoose';
import {
  WarehouseModel,
  InventoryItemModel,
  InventoryMovementModel,
  InventoryReceiptModel,
  WarehouseTransferModel,
  StoreModel,
  PurchaseOrderModel,
  ProductResearchModel,
  SupplierProductModel,
  StockReservationModel
} from '@elvora/database';
import {
  createWarehouseSchema,
  updateWarehouseSchema,
  createInventoryItemSchema,
  updateInventoryItemConfigSchema,
  manualInventoryAdjustmentSchema,
  orderInventoryMovementSchema,
  createWarehouseTransferSchema,
  reviewWarehouseTransferSchema,
  dispatchWarehouseTransferSchema,
  receiveWarehouseTransferSchema,
  recordInventoryReceiptSchema,
  createStockReservationSchema,
  fulfillStockReservationSchema,
  releaseOrCancelReservationSchema
} from '@elvora/validation';
import {
  ActorType,
  AuditResult,
  InventoryMovementType,
  MembershipRole,
  RiskLevel,
  StockStatus,
  WarehouseStatus,
  WarehouseTransferStatus,
  calculateInventoryValuation,
  calculateStockAging,
  canTransitionWarehouseTransferStatus,
  computeStockStatus,
  generateReorderSuggestions,
  calculateStockAvailability,
  calculateDetailedInventoryValuation,
  analyzeStockIntelligence,
  generateDetailedReorderRecommendations,
  calculateSupplierOperationalReliability
} from '@elvora/shared';
import { AuditEngine } from '@elvora/audit-engine';
import { ApprovalEngine } from '@elvora/approval-engine';
import { authMiddleware, tenantMiddleware, AuthenticatedRequest } from '../../middleware/auth';
import { sendSuccess, sendError } from '../../middleware/response';
import {
  InventoryDomainError,
  generateNextTransferNumber,
  recordVerifiedPurchaseOrderReceipt,
  refreshItemStockStatus
} from './inventory.service';

export const inventoryRouter = Router();

inventoryRouter.use(authMiddleware);

const OPERATOR_OR_HIGHER = [
  MembershipRole.OWNER,
  MembershipRole.ADMIN,
  MembershipRole.MANAGER,
  MembershipRole.OPERATOR
];
const APPROVER_ROLES = [MembershipRole.OWNER, MembershipRole.ADMIN, MembershipRole.MANAGER];

// ============================================================================
// 1. INVENTORY DASHBOARD
// ============================================================================

/**
 * GET /api/v1/inventory/dashboard
 * High-level KPI overview for inventory & warehouse operations
 */
inventoryRouter.get('/dashboard', tenantMiddleware(), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgObjId = new Types.ObjectId(req.organizationId!);
    const { storeId, warehouseId } = req.query;

    const itemFilter: Record<string, any> = { organizationId: orgObjId };
    if (storeId && Types.ObjectId.isValid(storeId as string)) {
      itemFilter.storeId = new Types.ObjectId(storeId as string);
    }
    if (warehouseId && Types.ObjectId.isValid(warehouseId as string)) {
      itemFilter.warehouseId = new Types.ObjectId(warehouseId as string);
    }

    const [warehouses, items, recentMovements, pendingTransfersCount, inTransitTransfersCount] = await Promise.all([
      WarehouseModel.find({ organizationId: orgObjId }).lean(),
      InventoryItemModel.find(itemFilter).populate('warehouseId', 'name code city country').lean(),
      InventoryMovementModel.find({
        organizationId: orgObjId,
        ...(itemFilter.storeId ? { storeId: itemFilter.storeId } : {}),
        ...(itemFilter.warehouseId ? { warehouseId: itemFilter.warehouseId } : {})
      })
        .sort({ occurredAt: -1 })
        .limit(10)
        .populate('warehouseId', 'name code')
        .populate('performedBy', 'name email')
        .lean(),
      WarehouseTransferModel.countDocuments({
        organizationId: orgObjId,
        status: WarehouseTransferStatus.PENDING_APPROVAL
      }),
      WarehouseTransferModel.countDocuments({
        organizationId: orgObjId,
        status: WarehouseTransferStatus.DISPATCHED
      })
    ]);

    const valuation = calculateInventoryValuation(
      items.map((it: any) => ({
        sku: it.sku,
        warehouseId: it.warehouseId?._id?.toString() || null,
        warehouseName: it.warehouseId?.name || 'Store Default Ledger',
        availableQuantity: it.availableQuantity ?? it.sellableQuantity ?? 0,
        reservedQuantity: it.reservedQuantity ?? 0,
        damagedQuantity: it.damagedQuantity ?? 0,
        inTransitQuantity: it.inTransitQuantity ?? 0,
        incomingQuantity: it.incomingQuantity ?? 0,
        unitCost: it.unitCost ?? 0,
        currency: it.currency || 'USD'
      }))
    );

    const statusCounts: Record<string, number> = {
      [StockStatus.IN_STOCK]: 0,
      [StockStatus.LOW_STOCK]: 0,
      [StockStatus.OUT_OF_STOCK]: 0,
      [StockStatus.RESERVED]: 0,
      [StockStatus.DAMAGED]: 0,
      [StockStatus.IN_TRANSIT]: 0
    };

    for (const it of items as any[]) {
      const st = it.stockStatus || computeStockStatus({ availableQuantity: it.availableQuantity ?? it.sellableQuantity ?? 0 });
      statusCounts[st] = (statusCounts[st] || 0) + 1;
    }

    return sendSuccess(res, {
      warehouses: {
        total: warehouses.length,
        active: warehouses.filter((w: any) => w.status === WarehouseStatus.ACTIVE).length,
        inactive: warehouses.filter((w: any) => w.status === WarehouseStatus.INACTIVE).length
      },
      inventory: {
        totalSkus: items.length,
        totalAvailableUnits: valuation.totalAvailableUnits,
        totalReservedUnits: valuation.totalReservedUnits,
        totalIncomingUnits: valuation.totalIncomingUnits,
        totalInTransitUnits: valuation.totalInTransitUnits,
        totalDamagedUnits: valuation.totalDamagedUnits,
        statusCounts,
        valuationByCurrency: valuation.valuationByCurrency
      },
      transfers: {
        pendingApproval: pendingTransfersCount,
        inTransit: inTransitTransfersCount
      },
      recentMovements
    });
  } catch (err: any) {
    return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to load inventory dashboard', [], 500);
  }
});

// ============================================================================
// 2. WAREHOUSE MANAGEMENT
// ============================================================================

/**
 * GET /api/v1/inventory/warehouses
 * Lists warehouses for active organization with optional storeId/status filters
 */
inventoryRouter.get('/warehouses', tenantMiddleware(), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgObjId = new Types.ObjectId(req.organizationId!);
    const { status, storeId, search } = req.query;

    const filter: Record<string, any> = { organizationId: orgObjId };
    if (status && status !== 'ALL') {
      filter.status = status;
    }
    if (storeId && Types.ObjectId.isValid(storeId as string)) {
      filter.$or = [
        { storeIds: new Types.ObjectId(storeId as string) },
        { storeIds: { $size: 0 } }
      ];
    }
    if (search && typeof search === 'string' && search.trim()) {
      const regex = new RegExp(search.trim(), 'i');
      filter.$and = [
        ...(filter.$and || []),
        { $or: [{ name: regex }, { code: regex }, { city: regex }, { country: regex }] }
      ];
    }

    const warehouses = await WarehouseModel.find(filter)
      .sort({ isDefault: -1, createdAt: -1 })
      .populate('storeIds', 'name slug country currency')
      .populate('managerId', 'name email')
      .lean();

    // Attach stock rollup counts per warehouse
    const whIds = warehouses.map((w: any) => w._id);
    const stockAgg = await InventoryItemModel.aggregate([
      { $match: { organizationId: orgObjId, warehouseId: { $in: whIds } } },
      {
        $group: {
          _id: '$warehouseId',
          skuCount: { $sum: 1 },
          availableUnits: { $sum: '$availableQuantity' },
          reservedUnits: { $sum: '$reservedQuantity' },
          damagedUnits: { $sum: '$damagedQuantity' },
          inTransitUnits: { $sum: '$inTransitQuantity' }
        }
      }
    ]);

    const aggMap = new Map<string, any>();
    for (const row of stockAgg) {
      aggMap.set(row._id.toString(), row);
    }

    const enriched = warehouses.map((w: any) => {
      const stats = aggMap.get(w._id.toString()) || {
        skuCount: 0,
        availableUnits: 0,
        reservedUnits: 0,
        damagedUnits: 0,
        inTransitUnits: 0
      };
      return { ...w, stockSummary: stats };
    });

    return sendSuccess(res, enriched);
  } catch (err: any) {
    return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to list warehouses', [], 500);
  }
});

/**
 * POST /api/v1/inventory/warehouses
 * Creates a new warehouse under active organization
 */
inventoryRouter.post(
  '/warehouses',
  tenantMiddleware(APPROVER_ROLES),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const parsed = createWarehouseSchema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(
          res,
          'VALIDATION_ERROR',
          parsed.error.errors[0]?.message || 'Invalid warehouse payload',
          parsed.error.errors,
          400
        );
      }

      const orgObjId = new Types.ObjectId(req.organizationId!);
      const data = parsed.data;

      // Verify all linked storeIds belong to active organization
      if (data.storeIds && data.storeIds.length > 0) {
        const storeObjIds = data.storeIds.map((id) => new Types.ObjectId(id));
        const matchingStores = await StoreModel.countDocuments({
          _id: { $in: storeObjIds },
          organizationId: orgObjId
        });
        if (matchingStores !== storeObjIds.length) {
          return sendError(
            res,
            'STORE_NOT_FOUND',
            'One or more specified stores do not belong to the active organization',
            [],
            404
          );
        }
      }

      if (data.isDefault) {
        await WarehouseModel.updateMany(
          { organizationId: orgObjId, isDefault: true },
          { $set: { isDefault: false } }
        );
      }

      const warehouse = await WarehouseModel.create({
        organizationId: orgObjId,
        code: data.code,
        name: data.name,
        country: data.country,
        city: data.city,
        address: data.address,
        warehouseType: data.warehouseType,
        status: data.status,
        capacity: data.capacity ?? null,
        managerId: data.managerId ? new Types.ObjectId(data.managerId) : null,
        managerName: data.managerName,
        contactEmail: data.contactEmail || undefined,
        contactPhone: data.contactPhone,
        storeIds: (data.storeIds || []).map((id) => new Types.ObjectId(id)),
        isDefault: data.isDefault,
        notes: data.notes,
        createdBy: req.user!._id
      });

      await AuditEngine.record({
        organizationId: req.organizationId!,
        actorType: ActorType.USER,
        actorId: req.user!._id.toString(),
        action: 'WAREHOUSE_CREATE',
        resourceType: 'Warehouse',
        resourceId: warehouse._id.toString(),
        result: AuditResult.SUCCESS,
        metadata: { code: warehouse.code, name: warehouse.name, country: warehouse.country, city: warehouse.city }
      });

      return sendSuccess(res, warehouse, undefined, 201);
    } catch (err: any) {
      if (err?.code === 11000) {
        return sendError(res, 'DUPLICATE_WAREHOUSE_CODE', 'A warehouse with this code already exists in your organization', [], 409);
      }
      return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to create warehouse', [], 500);
    }
  }
);

/**
 * GET /api/v1/inventory/warehouses/:id
 * Retrieves warehouse details, stock items, and recent movements
 */
inventoryRouter.get('/warehouses/:id', tenantMiddleware(), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    if (!Types.ObjectId.isValid(id)) {
      return sendError(res, 'INVALID_ID', 'Malformed warehouse identifier', [], 400);
    }

    const orgObjId = new Types.ObjectId(req.organizationId!);
    const warehouse = await WarehouseModel.findOne({
      _id: new Types.ObjectId(id),
      organizationId: orgObjId
    })
      .populate('storeIds', 'name slug country currency')
      .populate('managerId', 'name email')
      .lean();

    if (!warehouse) {
      return sendError(res, 'NOT_FOUND', 'Warehouse not found', [], 404);
    }

    const [items, recentMovements] = await Promise.all([
      InventoryItemModel.find({ organizationId: orgObjId, warehouseId: (warehouse as any)._id })
        .populate('storeId', 'name slug currency')
        .sort({ updatedAt: -1 })
        .lean(),
      InventoryMovementModel.find({ organizationId: orgObjId, warehouseId: (warehouse as any)._id })
        .sort({ occurredAt: -1 })
        .limit(25)
        .populate('performedBy', 'name email')
        .lean()
    ]);

    const valuation = calculateInventoryValuation(
      items.map((it: any) => ({
        sku: it.sku,
        warehouseId: (warehouse as any)._id.toString(),
        warehouseName: (warehouse as any).name,
        availableQuantity: it.availableQuantity ?? it.sellableQuantity ?? 0,
        reservedQuantity: it.reservedQuantity ?? 0,
        damagedQuantity: it.damagedQuantity ?? 0,
        inTransitQuantity: it.inTransitQuantity ?? 0,
        incomingQuantity: it.incomingQuantity ?? 0,
        unitCost: it.unitCost ?? 0,
        currency: it.currency || 'USD'
      }))
    );

    return sendSuccess(res, {
      warehouse,
      items,
      recentMovements,
      valuation
    });
  } catch (err: any) {
    return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to fetch warehouse details', [], 500);
  }
});

/**
 * PATCH /api/v1/inventory/warehouses/:id
 * Updates warehouse attributes or active/inactive status
 */
inventoryRouter.patch(
  '/warehouses/:id',
  tenantMiddleware(APPROVER_ROLES),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { id } = req.params;
      if (!Types.ObjectId.isValid(id)) {
        return sendError(res, 'INVALID_ID', 'Malformed warehouse identifier', [], 400);
      }

      const parsed = updateWarehouseSchema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(
          res,
          'VALIDATION_ERROR',
          parsed.error.errors[0]?.message || 'Invalid warehouse update payload',
          parsed.error.errors,
          400
        );
      }

      const orgObjId = new Types.ObjectId(req.organizationId!);
      const warehouse = await WarehouseModel.findOne({
        _id: new Types.ObjectId(id),
        organizationId: orgObjId
      });
      if (!warehouse) {
        return sendError(res, 'NOT_FOUND', 'Warehouse not found', [], 404);
      }

      const data = parsed.data;
      if (data.storeIds) {
        const storeObjIds = data.storeIds.map((sid) => new Types.ObjectId(sid));
        const matchingStores = await StoreModel.countDocuments({
          _id: { $in: storeObjIds },
          organizationId: orgObjId
        });
        if (matchingStores !== storeObjIds.length) {
          return sendError(res, 'STORE_NOT_FOUND', 'One or more stores do not belong to this organization', [], 404);
        }
        warehouse.storeIds = storeObjIds;
      }

      if (data.name !== undefined) warehouse.name = data.name;
      if (data.country !== undefined) warehouse.country = data.country;
      if (data.city !== undefined) warehouse.city = data.city;
      if (data.address !== undefined) warehouse.address = data.address;
      if (data.warehouseType !== undefined) warehouse.warehouseType = data.warehouseType;
      if (data.status !== undefined) warehouse.status = data.status;
      if (data.capacity !== undefined) warehouse.capacity = data.capacity;
      if (data.managerId !== undefined) warehouse.managerId = data.managerId ? new Types.ObjectId(data.managerId) : null;
      if (data.managerName !== undefined) warehouse.managerName = data.managerName;
      if (data.contactEmail !== undefined) warehouse.contactEmail = data.contactEmail || undefined;
      if (data.contactPhone !== undefined) warehouse.contactPhone = data.contactPhone;
      if (data.notes !== undefined) warehouse.notes = data.notes;
      if (data.isDefault !== undefined) {
        if (data.isDefault) {
          await WarehouseModel.updateMany(
            { organizationId: orgObjId, _id: { $ne: warehouse._id }, isDefault: true },
            { $set: { isDefault: false } }
          );
        }
        warehouse.isDefault = data.isDefault;
      }

      await warehouse.save();

      await AuditEngine.record({
        organizationId: req.organizationId!,
        actorType: ActorType.USER,
        actorId: req.user!._id.toString(),
        action: 'WAREHOUSE_UPDATE',
        resourceType: 'Warehouse',
        resourceId: warehouse._id.toString(),
        result: AuditResult.SUCCESS,
        metadata: { status: warehouse.status, name: warehouse.name }
      });

      return sendSuccess(res, warehouse);
    } catch (err: any) {
      return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to update warehouse', [], 500);
    }
  }
);

// ============================================================================
// 3. INVENTORY STOCK LISTING & CONFIGURATION
// ============================================================================

/**
 * GET /api/v1/inventory/items
 * Lists inventory records filtered by store, warehouse, stockStatus, or SKU search
 */
inventoryRouter.get('/items', tenantMiddleware(), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgObjId = new Types.ObjectId(req.organizationId!);
    const { storeId, warehouseId, stockStatus, search } = req.query;

    const filter: Record<string, any> = { organizationId: orgObjId };
    if (storeId && Types.ObjectId.isValid(storeId as string)) {
      // Confirm store belongs to org (store isolation)
      const storeExists = await StoreModel.exists({ _id: new Types.ObjectId(storeId as string), organizationId: orgObjId });
      if (!storeExists) {
        return sendError(res, 'STORE_NOT_FOUND', 'Store not found in active organization', [], 404);
      }
      filter.storeId = new Types.ObjectId(storeId as string);
    }
    if (warehouseId && Types.ObjectId.isValid(warehouseId as string)) {
      const whExists = await WarehouseModel.exists({ _id: new Types.ObjectId(warehouseId as string), organizationId: orgObjId });
      if (!whExists) {
        return sendError(res, 'WAREHOUSE_NOT_FOUND', 'Warehouse not found in active organization', [], 404);
      }
      filter.warehouseId = new Types.ObjectId(warehouseId as string);
    }
    if (stockStatus && stockStatus !== 'ALL') {
      filter.stockStatus = stockStatus;
    }
    if (search && typeof search === 'string' && search.trim()) {
      const regex = new RegExp(search.trim(), 'i');
      filter.$or = [{ sku: regex }, { productVariantId: regex }];
    }

    const items = await InventoryItemModel.find(filter)
      .sort({ updatedAt: -1 })
      .populate('warehouseId', 'name code city country status')
      .populate('storeId', 'name slug country currency')
      .populate('productId', 'title category')
      .lean();

    return sendSuccess(res, items);
  } catch (err: any) {
    return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to list inventory items', [], 500);
  }
});

/**
 * POST /api/v1/inventory/items
 * Registers a SKU inside a store & warehouse (always initialized with 0 available stock until verified receipt)
 */
inventoryRouter.post(
  '/items',
  tenantMiddleware(OPERATOR_OR_HIGHER),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const parsed = createInventoryItemSchema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(
          res,
          'VALIDATION_ERROR',
          parsed.error.errors[0]?.message || 'Invalid inventory item payload',
          parsed.error.errors,
          400
        );
      }

      const orgObjId = new Types.ObjectId(req.organizationId!);
      const data = parsed.data;

      const [store, warehouse] = await Promise.all([
        StoreModel.findOne({ _id: new Types.ObjectId(data.storeId), organizationId: orgObjId }).lean(),
        WarehouseModel.findOne({ _id: new Types.ObjectId(data.warehouseId), organizationId: orgObjId }).lean()
      ]);

      if (!store) {
        return sendError(res, 'STORE_NOT_FOUND', 'Store not found in active organization', [], 404);
      }
      if (!warehouse) {
        return sendError(res, 'WAREHOUSE_NOT_FOUND', 'Warehouse not found in active organization', [], 404);
      }
      if ((warehouse as any).status !== WarehouseStatus.ACTIVE) {
        return sendError(res, 'WAREHOUSE_INACTIVE', 'Cannot register inventory in an inactive warehouse', [], 400);
      }
      if (
        Array.isArray((warehouse as any).storeIds) &&
        (warehouse as any).storeIds.length > 0 &&
        !(warehouse as any).storeIds.some((sId: Types.ObjectId) => sId.toString() === data.storeId)
      ) {
        return sendError(res, 'STORE_MISMATCH', 'Warehouse is not associated with the specified store', [], 403);
      }

      if (data.productId) {
        const prod = await ProductResearchModel.exists({ _id: new Types.ObjectId(data.productId), organizationId: orgObjId });
        if (!prod) return sendError(res, 'PRODUCT_NOT_FOUND', 'Product research not found in active organization', [], 404);
      }
      if (data.supplierProductId) {
        const sp = await SupplierProductModel.exists({ _id: new Types.ObjectId(data.supplierProductId), organizationId: orgObjId });
        if (!sp) return sendError(res, 'SUPPLIER_PRODUCT_NOT_FOUND', 'Supplier product not found in active organization', [], 404);
      }

      const item = await InventoryItemModel.create({
        organizationId: orgObjId,
        storeId: new Types.ObjectId(data.storeId),
        warehouseId: new Types.ObjectId(data.warehouseId),
        productId: data.productId ? new Types.ObjectId(data.productId) : null,
        productVariantId: data.productVariantId || null,
        supplierProductId: data.supplierProductId ? new Types.ObjectId(data.supplierProductId) : undefined,
        sku: data.sku,
        availableQuantity: 0,
        sellableQuantity: 0,
        reservedQuantity: 0,
        incomingQuantity: 0,
        damagedQuantity: 0,
        inTransitQuantity: 0,
        missingQuantity: 0,
        reorderThreshold: data.reorderThreshold,
        unitCost: data.unitCost,
        currency: data.currency,
        stockStatus: StockStatus.OUT_OF_STOCK,
        version: 0
      });

      await AuditEngine.record({
        organizationId: req.organizationId!,
        storeId: data.storeId,
        actorType: ActorType.USER,
        actorId: req.user!._id.toString(),
        action: 'INVENTORY_ITEM_REGISTER',
        resourceType: 'InventoryItem',
        resourceId: item._id.toString(),
        result: AuditResult.SUCCESS,
        metadata: { sku: item.sku, warehouseId: data.warehouseId, reorderThreshold: item.reorderThreshold }
      });

      return sendSuccess(res, item, undefined, 201);
    } catch (err: any) {
      if (err?.code === 11000) {
        return sendError(res, 'DUPLICATE_INVENTORY_ITEM', 'This SKU is already registered for this store and warehouse', [], 409);
      }
      return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to register inventory item', [], 500);
    }
  }
);

/**
 * PATCH /api/v1/inventory/items/:id
 * Updates non-quantity inventory metadata (reorder threshold, unit cost, verification timestamp)
 */
inventoryRouter.patch(
  '/items/:id',
  tenantMiddleware(OPERATOR_OR_HIGHER),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { id } = req.params;
      if (!Types.ObjectId.isValid(id)) {
        return sendError(res, 'INVALID_ID', 'Malformed inventory item identifier', [], 400);
      }

      const parsed = updateInventoryItemConfigSchema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(
          res,
          'VALIDATION_ERROR',
          parsed.error.errors[0]?.message || 'Invalid inventory update payload',
          parsed.error.errors,
          400
        );
      }

      const orgObjId = new Types.ObjectId(req.organizationId!);
      const item = await InventoryItemModel.findOne({ _id: new Types.ObjectId(id), organizationId: orgObjId });
      if (!item) {
        return sendError(res, 'NOT_FOUND', 'Inventory item not found', [], 404);
      }

      const data = parsed.data;
      if (data.reorderThreshold !== undefined) item.reorderThreshold = data.reorderThreshold;
      if (data.unitCost !== undefined) item.unitCost = data.unitCost;
      if (data.currency !== undefined) item.currency = data.currency;
      if (data.productVariantId !== undefined) item.productVariantId = data.productVariantId;
      if (data.markStockVerified) item.lastStockVerificationAt = new Date();

      item.stockStatus = computeStockStatus({
        availableQuantity: item.availableQuantity,
        reservedQuantity: item.reservedQuantity,
        damagedQuantity: item.damagedQuantity,
        inTransitQuantity: item.inTransitQuantity,
        incomingQuantity: item.incomingQuantity,
        reorderThreshold: item.reorderThreshold
      });

      await item.save();
      return sendSuccess(res, item);
    } catch (err: any) {
      return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to update inventory item', [], 500);
    }
  }
);

// ============================================================================
// 4. IMMUTABLE INVENTORY MOVEMENT LEDGER & ATOMIC STOCK OPERATIONS
// ============================================================================

/**
 * GET /api/v1/inventory/movements
 * Lists append-only inventory movement ledger with filters
 */
inventoryRouter.get('/movements', tenantMiddleware(), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgObjId = new Types.ObjectId(req.organizationId!);
    const { storeId, warehouseId, sku, movementType, page = '1', limit = '50' } = req.query;

    const filter: Record<string, any> = { organizationId: orgObjId };
    if (storeId && Types.ObjectId.isValid(storeId as string)) {
      filter.storeId = new Types.ObjectId(storeId as string);
    }
    if (warehouseId && Types.ObjectId.isValid(warehouseId as string)) {
      filter.warehouseId = new Types.ObjectId(warehouseId as string);
    }
    if (sku && typeof sku === 'string' && sku.trim()) {
      filter.sku = new RegExp(sku.trim(), 'i');
    }
    if (movementType && movementType !== 'ALL') {
      filter.movementType = movementType;
    }

    const pageNum = Math.max(1, parseInt(page as string, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit as string, 10) || 50));

    const [movements, total] = await Promise.all([
      InventoryMovementModel.find(filter)
        .sort({ occurredAt: -1, createdAt: -1 })
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum)
        .populate('warehouseId', 'name code city country')
        .populate('storeId', 'name slug')
        .populate('performedBy', 'name email')
        .lean(),
      InventoryMovementModel.countDocuments(filter)
    ]);

    return sendSuccess(res, movements, {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.ceil(total / limitNum)
    });
  } catch (err: any) {
    return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to retrieve movement ledger', [], 500);
  }
});

/**
 * POST /api/v1/inventory/adjust
 * Authorized manual stock adjustment (OWNER, ADMIN, MANAGER only).
 * Atomic conditional update prevents negative stock under concurrency and records immutable ledger + audit entry.
 */
inventoryRouter.post('/adjust', tenantMiddleware(), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userRole = req.membership?.role as MembershipRole;
    if (!APPROVER_ROLES.includes(userRole)) {
      await AuditEngine.record({
        organizationId: req.organizationId!,
        actorType: ActorType.USER,
        actorId: req.user!._id.toString(),
        action: 'INVENTORY_MANUAL_ADJUSTMENT_UNAUTHORIZED',
        resourceType: 'InventoryItem',
        resourceId: req.body?.inventoryItemId || 'unknown',
        result: AuditResult.BLOCKED,
        metadata: { role: userRole, reason: 'Only OWNER, ADMIN, or MANAGER can perform manual stock adjustments' }
      });
      return sendError(
        res,
        'FORBIDDEN',
        `Role '${userRole}' is not authorized to perform manual inventory adjustments. Requires OWNER, ADMIN, or MANAGER.`,
        [],
        403
      );
    }

    const parsed = manualInventoryAdjustmentSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(
        res,
        'VALIDATION_ERROR',
        parsed.error.errors[0]?.message || 'Invalid manual adjustment payload',
        parsed.error.errors,
        400
      );
    }

    const orgObjId = new Types.ObjectId(req.organizationId!);
    const data = parsed.data;

    // Duplicate movement check
    const existingMov = await InventoryMovementModel.findOne({
      organizationId: orgObjId,
      movementKey: data.movementKey
    }).lean();
    if (existingMov) {
      return sendError(
        res,
        'DUPLICATE_MOVEMENT',
        `Inventory movement with key '${data.movementKey}' was already recorded`,
        [{ existingMovementId: (existingMov as any)._id }],
        409
      );
    }

    const existingItem = await InventoryItemModel.findOne({
      _id: new Types.ObjectId(data.inventoryItemId),
      organizationId: orgObjId
    }).lean();
    if (!existingItem) {
      return sendError(res, 'NOT_FOUND', 'Inventory item not found', [], 404);
    }

    let updatedItem: any = null;
    let previousQuantity = 0;
    let newQuantity = 0;
    let affectedField: 'availableQuantity' | 'damagedQuantity' = 'availableQuantity';

    if (data.movementType === InventoryMovementType.DAMAGED) {
      // Moving units from available -> damaged (requires positive abs count deducted from available)
      const damagedCount = Math.abs(data.quantityDelta);
      updatedItem = await InventoryItemModel.findOneAndUpdate(
        {
          _id: new Types.ObjectId(data.inventoryItemId),
          organizationId: orgObjId,
          availableQuantity: { $gte: damagedCount }
        },
        {
          $inc: {
            availableQuantity: -damagedCount,
            sellableQuantity: -damagedCount,
            damagedQuantity: damagedCount,
            version: 1
          },
          $set: { lastStockVerificationAt: new Date() }
        },
        { new: true }
      );
      if (!updatedItem) {
        return sendError(
          res,
          'INSUFFICIENT_STOCK',
          `Cannot mark ${damagedCount} units damaged: insufficient available stock`,
          [],
          409
        );
      }
      newQuantity = updatedItem.availableQuantity;
      previousQuantity = newQuantity + damagedCount;
      affectedField = 'availableQuantity';
    } else {
      // MANUAL_ADJUSTMENT: positive or negative delta on availableQuantity with atomic non-negative guard
      const filter: Record<string, any> = {
        _id: new Types.ObjectId(data.inventoryItemId),
        organizationId: orgObjId
      };
      if (data.quantityDelta < 0) {
        filter.availableQuantity = { $gte: Math.abs(data.quantityDelta) };
      }

      updatedItem = await InventoryItemModel.findOneAndUpdate(
        filter,
        {
          $inc: {
            availableQuantity: data.quantityDelta,
            sellableQuantity: data.quantityDelta,
            version: 1
          },
          $set: { lastStockVerificationAt: new Date() }
        },
        { new: true }
      );
      if (!updatedItem) {
        return sendError(
          res,
          'INSUFFICIENT_STOCK',
          `Manual adjustment of ${data.quantityDelta} would result in negative available stock`,
          [],
          409
        );
      }
      newQuantity = updatedItem.availableQuantity;
      previousQuantity = newQuantity - data.quantityDelta;
    }

    updatedItem = await refreshItemStockStatus(updatedItem._id);

    const movement = await InventoryMovementModel.create({
      organizationId: orgObjId,
      storeId: updatedItem.storeId,
      warehouseId: updatedItem.warehouseId || null,
      inventoryItemId: updatedItem._id,
      productId: updatedItem.productId || null,
      productVariantId: updatedItem.productVariantId || null,
      sku: updatedItem.sku,
      movementKey: data.movementKey,
      movementType: data.movementType,
      affectedField,
      quantity: data.movementType === InventoryMovementType.DAMAGED ? -Math.abs(data.quantityDelta) : data.quantityDelta,
      previousQuantity,
      newQuantity,
      referenceType: 'ManualAdjustment',
      referenceId: data.referenceId || updatedItem._id.toString(),
      performedBy: req.user!._id,
      reason: data.reason,
      occurredAt: new Date()
    });

    await AuditEngine.record({
      organizationId: req.organizationId!,
      storeId: updatedItem.storeId.toString(),
      actorType: ActorType.USER,
      actorId: req.user!._id.toString(),
      action: 'INVENTORY_MANUAL_ADJUSTMENT',
      resourceType: 'InventoryItem',
      resourceId: updatedItem._id.toString(),
      result: AuditResult.SUCCESS,
      metadata: {
        sku: updatedItem.sku,
        movementType: data.movementType,
        movementKey: data.movementKey,
        quantityDelta: data.quantityDelta,
        previousQuantity,
        newQuantity,
        reason: data.reason
      }
    });

    return sendSuccess(res, { item: updatedItem, movement }, undefined, 201);
  } catch (err: any) {
    if (err?.code === 11000) {
      return sendError(res, 'DUPLICATE_MOVEMENT', 'Duplicate movementKey detected', [], 409);
    }
    return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to apply inventory adjustment', [], 500);
  }
});

/**
 * POST /api/v1/inventory/movements/order-event
 * Atomic concurrency-safe customer order inventory movements:
 * CUSTOMER_ORDER_RESERVED, ORDER_FULFILLED, ORDER_CANCELLED, RETURN_RECEIVED
 */
inventoryRouter.post(
  '/movements/order-event',
  tenantMiddleware(OPERATOR_OR_HIGHER),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const parsed = orderInventoryMovementSchema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(
          res,
          'VALIDATION_ERROR',
          parsed.error.errors[0]?.message || 'Invalid order movement payload',
          parsed.error.errors,
          400
        );
      }

      const orgObjId = new Types.ObjectId(req.organizationId!);
      const data = parsed.data;

      const dup = await InventoryMovementModel.findOne({
        organizationId: orgObjId,
        movementKey: data.movementKey
      }).lean();
      if (dup) {
        return sendError(
          res,
          'DUPLICATE_MOVEMENT',
          `Movement key '${data.movementKey}' has already been applied`,
          [{ existingMovementId: (dup as any)._id }],
          409
        );
      }

      const itemExists = await InventoryItemModel.findOne({
        _id: new Types.ObjectId(data.inventoryItemId),
        organizationId: orgObjId
      }).lean();
      if (!itemExists) {
        return sendError(res, 'NOT_FOUND', 'Inventory item not found', [], 404);
      }

      let updatedItem: any = null;
      let previousQuantity = 0;
      let newQuantity = 0;
      let signedQty = data.quantity;
      let affectedField: 'availableQuantity' | 'reservedQuantity' | 'damagedQuantity' = 'availableQuantity';

      switch (data.movementType) {
        case InventoryMovementType.CUSTOMER_ORDER_RESERVED: {
          // Atomic check: availableQuantity >= quantity -> move available -> reserved
          updatedItem = await InventoryItemModel.findOneAndUpdate(
            {
              _id: new Types.ObjectId(data.inventoryItemId),
              organizationId: orgObjId,
              availableQuantity: { $gte: data.quantity }
            },
            {
              $inc: {
                availableQuantity: -data.quantity,
                sellableQuantity: -data.quantity,
                reservedQuantity: data.quantity,
                version: 1
              }
            },
            { new: true }
          );
          if (!updatedItem) {
            return sendError(
              res,
              'INSUFFICIENT_STOCK',
              `Insufficient available stock to reserve ${data.quantity} unit(s)`,
              [],
              409
            );
          }
          newQuantity = updatedItem.availableQuantity;
          previousQuantity = newQuantity + data.quantity;
          signedQty = -data.quantity;
          affectedField = 'availableQuantity';
          break;
        }
        case InventoryMovementType.ORDER_FULFILLED: {
          // Deduct from reservedQuantity once shipped to customer
          updatedItem = await InventoryItemModel.findOneAndUpdate(
            {
              _id: new Types.ObjectId(data.inventoryItemId),
              organizationId: orgObjId,
              reservedQuantity: { $gte: data.quantity }
            },
            {
              $inc: {
                reservedQuantity: -data.quantity,
                version: 1
              }
            },
            { new: true }
          );
          if (!updatedItem) {
            return sendError(
              res,
              'INSUFFICIENT_RESERVED_STOCK',
              `Insufficient reserved stock to fulfill ${data.quantity} unit(s)`,
              [],
              409
            );
          }
          newQuantity = updatedItem.reservedQuantity;
          previousQuantity = newQuantity + data.quantity;
          signedQty = -data.quantity;
          affectedField = 'reservedQuantity';
          break;
        }
        case InventoryMovementType.ORDER_CANCELLED: {
          // Release reserved stock back to available
          updatedItem = await InventoryItemModel.findOneAndUpdate(
            {
              _id: new Types.ObjectId(data.inventoryItemId),
              organizationId: orgObjId,
              reservedQuantity: { $gte: data.quantity }
            },
            {
              $inc: {
                reservedQuantity: -data.quantity,
                availableQuantity: data.quantity,
                sellableQuantity: data.quantity,
                version: 1
              }
            },
            { new: true }
          );
          if (!updatedItem) {
            return sendError(
              res,
              'INSUFFICIENT_RESERVED_STOCK',
              `Insufficient reserved stock to release ${data.quantity} cancelled unit(s)`,
              [],
              409
            );
          }
          newQuantity = updatedItem.availableQuantity;
          previousQuantity = newQuantity - data.quantity;
          signedQty = data.quantity;
          affectedField = 'availableQuantity';
          break;
        }
        case InventoryMovementType.RETURN_RECEIVED: {
          if (data.isDamagedReturn) {
            updatedItem = await InventoryItemModel.findOneAndUpdate(
              { _id: new Types.ObjectId(data.inventoryItemId), organizationId: orgObjId },
              { $inc: { damagedQuantity: data.quantity, version: 1 } },
              { new: true }
            );
            newQuantity = updatedItem.damagedQuantity;
            previousQuantity = newQuantity - data.quantity;
            affectedField = 'damagedQuantity';
          } else {
            updatedItem = await InventoryItemModel.findOneAndUpdate(
              { _id: new Types.ObjectId(data.inventoryItemId), organizationId: orgObjId },
              {
                $inc: {
                  availableQuantity: data.quantity,
                  sellableQuantity: data.quantity,
                  version: 1
                }
              },
              { new: true }
            );
            newQuantity = updatedItem.availableQuantity;
            previousQuantity = newQuantity - data.quantity;
            affectedField = 'availableQuantity';
          }
          signedQty = data.quantity;
          break;
        }
      }

      updatedItem = await refreshItemStockStatus(updatedItem._id);

      const movement = await InventoryMovementModel.create({
        organizationId: orgObjId,
        storeId: updatedItem.storeId,
        warehouseId: updatedItem.warehouseId || null,
        inventoryItemId: updatedItem._id,
        productId: updatedItem.productId || null,
        productVariantId: updatedItem.productVariantId || null,
        sku: updatedItem.sku,
        movementKey: data.movementKey,
        movementType: data.movementType,
        affectedField,
        quantity: signedQty,
        previousQuantity,
        newQuantity,
        referenceType: 'CustomerOrder',
        referenceId: data.referenceId,
        performedBy: req.user!._id,
        reason: data.reason,
        metadata: { isDamagedReturn: data.isDamagedReturn },
        occurredAt: new Date()
      });

      await AuditEngine.record({
        organizationId: req.organizationId!,
        storeId: updatedItem.storeId.toString(),
        actorType: ActorType.USER,
        actorId: req.user!._id.toString(),
        action: `INVENTORY_${data.movementType}`,
        resourceType: 'InventoryItem',
        resourceId: updatedItem._id.toString(),
        result: AuditResult.SUCCESS,
        metadata: {
          sku: updatedItem.sku,
          movementKey: data.movementKey,
          quantity: signedQty,
          previousQuantity,
          newQuantity,
          referenceId: data.referenceId
        }
      });

      return sendSuccess(res, { item: updatedItem, movement }, undefined, 201);
    } catch (err: any) {
      if (err?.code === 11000) {
        return sendError(res, 'DUPLICATE_MOVEMENT', 'Duplicate movementKey detected', [], 409);
      }
      return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to record order inventory movement', [], 500);
    }
  }
);

// ============================================================================
// 5. DIRECT GOODS RECEIVING FROM PURCHASE ORDER (PHASE 2.8 INTEGRATION)
// ============================================================================

/**
 * POST /api/v1/inventory/receive-po
 * Receives verified physical goods from a submitted/confirmed PO into a specified warehouse
 */
inventoryRouter.post(
  '/receive-po',
  tenantMiddleware(OPERATOR_OR_HIGHER),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { purchaseOrderId, ...rest } = req.body || {};
      if (!purchaseOrderId || !Types.ObjectId.isValid(purchaseOrderId)) {
        return sendError(res, 'INVALID_ID', 'A valid purchaseOrderId is required', [], 400);
      }

      const parsed = recordInventoryReceiptSchema.safeParse(rest);
      if (!parsed.success) {
        return sendError(
          res,
          'VALIDATION_ERROR',
          parsed.error.errors[0]?.message || 'Invalid goods receipt payload',
          parsed.error.errors,
          400
        );
      }

      const result = await recordVerifiedPurchaseOrderReceipt({
        organizationId: req.organizationId!,
        purchaseOrderId,
        userId: req.user!._id.toString(),
        ...parsed.data
      });

      return sendSuccess(res, result, undefined, 201);
    } catch (err: any) {
      if (err instanceof InventoryDomainError) {
        return sendError(res, err.code, err.message, err.details || [], err.statusCode);
      }
      if (err?.code === 11000) {
        return sendError(res, 'DUPLICATE_RECEIPT', 'Duplicate receipt key detected', [], 409);
      }
      return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to receive purchase order goods', [], 500);
    }
  }
);

// ============================================================================
// 6. WAREHOUSE TRANSFERS (APPROVAL -> DISPATCH -> VERIFIED RECEIPT)
// ============================================================================

/**
 * GET /api/v1/inventory/transfers
 * Lists warehouse transfer history with filters
 */
inventoryRouter.get('/transfers', tenantMiddleware(), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgObjId = new Types.ObjectId(req.organizationId!);
    const { status, warehouseId, storeId } = req.query;

    const filter: Record<string, any> = { organizationId: orgObjId };
    if (status && status !== 'ALL') filter.status = status;
    if (storeId && Types.ObjectId.isValid(storeId as string)) {
      filter.storeId = new Types.ObjectId(storeId as string);
    }
    if (warehouseId && Types.ObjectId.isValid(warehouseId as string)) {
      const whObjId = new Types.ObjectId(warehouseId as string);
      filter.$or = [{ sourceWarehouseId: whObjId }, { destinationWarehouseId: whObjId }];
    }

    const transfers = await WarehouseTransferModel.find(filter)
      .sort({ createdAt: -1 })
      .populate('sourceWarehouseId', 'name code city country')
      .populate('destinationWarehouseId', 'name code city country')
      .populate('storeId', 'name slug')
      .populate('requestedBy', 'name email')
      .populate('approvedBy', 'name email')
      .populate('dispatchedBy', 'name email')
      .populate('receivedBy', 'name email')
      .lean();

    return sendSuccess(res, transfers);
  } catch (err: any) {
    return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to list warehouse transfers', [], 500);
  }
});

/**
 * POST /api/v1/inventory/transfers
 * Creates a warehouse transfer (DRAFT or PENDING_APPROVAL)
 */
inventoryRouter.post(
  '/transfers',
  tenantMiddleware(OPERATOR_OR_HIGHER),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const parsed = createWarehouseTransferSchema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(
          res,
          'VALIDATION_ERROR',
          parsed.error.errors[0]?.message || 'Invalid transfer payload',
          parsed.error.errors,
          400
        );
      }

      const orgObjId = new Types.ObjectId(req.organizationId!);
      const data = parsed.data;

      if (data.sourceWarehouseId === data.destinationWarehouseId) {
        return sendError(res, 'VALIDATION_ERROR', 'Source and destination warehouses must be different', [], 400);
      }

      if (data.idempotencyKey) {
        const dup = await WarehouseTransferModel.findOne({
          organizationId: orgObjId,
          idempotencyKey: data.idempotencyKey
        }).lean();
        if (dup) {
          return sendError(res, 'DUPLICATE_TRANSFER', 'Transfer with this idempotencyKey already exists', [{ existingTransferId: (dup as any)._id }], 409);
        }
      }

      const [store, srcWh, dstWh] = await Promise.all([
        StoreModel.findOne({ _id: new Types.ObjectId(data.storeId), organizationId: orgObjId }).lean(),
        WarehouseModel.findOne({ _id: new Types.ObjectId(data.sourceWarehouseId), organizationId: orgObjId }).lean(),
        WarehouseModel.findOne({ _id: new Types.ObjectId(data.destinationWarehouseId), organizationId: orgObjId }).lean()
      ]);

      if (!store) return sendError(res, 'STORE_NOT_FOUND', 'Store not found in active organization', [], 404);
      if (!srcWh) return sendError(res, 'SOURCE_WAREHOUSE_NOT_FOUND', 'Source warehouse not found in active organization', [], 404);
      if (!dstWh) return sendError(res, 'DESTINATION_WAREHOUSE_NOT_FOUND', 'Destination warehouse not found in active organization', [], 404);
      if ((srcWh as any).status !== WarehouseStatus.ACTIVE || (dstWh as any).status !== WarehouseStatus.ACTIVE) {
        return sendError(res, 'WAREHOUSE_INACTIVE', 'Both source and destination warehouses must be ACTIVE', [], 400);
      }

      // Check source item exists and has sufficient available quantity at creation time
      const sourceItem = await InventoryItemModel.findOne({
        organizationId: orgObjId,
        storeId: new Types.ObjectId(data.storeId),
        warehouseId: new Types.ObjectId(data.sourceWarehouseId),
        sku: data.sku
      }).lean();

      if (!sourceItem || (sourceItem as any).availableQuantity < data.quantity) {
        return sendError(
          res,
          'INSUFFICIENT_STOCK',
          `Source warehouse does not have ${data.quantity} available unit(s) of SKU '${data.sku}'`,
          [],
          409
        );
      }

      const transferNumber = await generateNextTransferNumber(req.organizationId!);
      const initialStatus = data.submitForApproval
        ? WarehouseTransferStatus.PENDING_APPROVAL
        : WarehouseTransferStatus.DRAFT;

      let approvalRequestId: Types.ObjectId | null = null;
      if (data.submitForApproval) {
        const approvalReq = await ApprovalEngine.createRequest({
          organizationId: req.organizationId!,
          storeId: data.storeId,
          requestedBy: req.user!._id.toString(),
          actionType: 'WAREHOUSE_TRANSFER_APPROVE',
          resourceType: 'WarehouseTransfer',
          payload: {
            transferNumber,
            sku: data.sku,
            quantity: data.quantity,
            sourceWarehouseId: data.sourceWarehouseId,
            destinationWarehouseId: data.destinationWarehouseId,
            reason: data.reason
          },
          riskLevel: RiskLevel.MEDIUM
        });
        approvalRequestId = approvalReq._id;
      }

      const now = new Date();
      const transfer = await WarehouseTransferModel.create({
        organizationId: orgObjId,
        storeId: new Types.ObjectId(data.storeId),
        transferNumber,
        idempotencyKey: data.idempotencyKey,
        sourceWarehouseId: new Types.ObjectId(data.sourceWarehouseId),
        destinationWarehouseId: new Types.ObjectId(data.destinationWarehouseId),
        sku: data.sku,
        productId: data.productId ? new Types.ObjectId(data.productId) : (sourceItem as any).productId || null,
        productVariantId: data.productVariantId || (sourceItem as any).productVariantId || null,
        quantity: data.quantity,
        status: initialStatus,
        reason: data.reason,
        notes: data.notes,
        requestedBy: req.user!._id,
        approvalRequestId,
        statusHistory: [
          {
            fromStatus: null,
            toStatus: initialStatus,
            changedBy: req.user!._id,
            reason: data.reason,
            changedAt: now
          }
        ]
      });

      await AuditEngine.record({
        organizationId: req.organizationId!,
        storeId: data.storeId,
        actorType: ActorType.USER,
        actorId: req.user!._id.toString(),
        action: 'WAREHOUSE_TRANSFER_CREATE',
        resourceType: 'WarehouseTransfer',
        resourceId: transfer._id.toString(),
        result: AuditResult.SUCCESS,
        metadata: {
          transferNumber,
          sku: data.sku,
          quantity: data.quantity,
          sourceWarehouseId: data.sourceWarehouseId,
          destinationWarehouseId: data.destinationWarehouseId,
          status: initialStatus
        }
      });

      return sendSuccess(res, transfer, undefined, 201);
    } catch (err: any) {
      if (err?.code === 11000) {
        return sendError(res, 'DUPLICATE_TRANSFER', 'Duplicate transfer identifier detected', [], 409);
      }
      return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to create warehouse transfer', [], 500);
    }
  }
);

/**
 * POST /api/v1/inventory/transfers/:id/review
 * Approves or rejects a pending warehouse transfer (OWNER, ADMIN, MANAGER only)
 */
inventoryRouter.post('/transfers/:id/review', tenantMiddleware(), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    if (!Types.ObjectId.isValid(id)) {
      return sendError(res, 'INVALID_ID', 'Malformed transfer identifier', [], 400);
    }

    const userRole = req.membership?.role as MembershipRole;
    if (!APPROVER_ROLES.includes(userRole)) {
      await AuditEngine.record({
        organizationId: req.organizationId!,
        actorType: ActorType.USER,
        actorId: req.user!._id.toString(),
        action: 'WAREHOUSE_TRANSFER_REVIEW_UNAUTHORIZED',
        resourceType: 'WarehouseTransfer',
        resourceId: id,
        result: AuditResult.BLOCKED,
        metadata: { role: userRole }
      });
      return sendError(res, 'FORBIDDEN', `Role '${userRole}' is not authorized to approve or reject transfers`, [], 403);
    }

    const parsed = reviewWarehouseTransferSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 'VALIDATION_ERROR', parsed.error.errors[0]?.message || 'Invalid review payload', parsed.error.errors, 400);
    }

    const orgObjId = new Types.ObjectId(req.organizationId!);
    const transfer = await WarehouseTransferModel.findOne({ _id: new Types.ObjectId(id), organizationId: orgObjId });
    if (!transfer) {
      return sendError(res, 'NOT_FOUND', 'Warehouse transfer not found', [], 404);
    }

    const targetStatus =
      parsed.data.action === 'APPROVE' ? WarehouseTransferStatus.APPROVED : WarehouseTransferStatus.REJECTED;
    if (!canTransitionWarehouseTransferStatus(transfer.status, targetStatus)) {
      return sendError(
        res,
        'INVALID_STATE_TRANSITION',
        `Cannot ${parsed.data.action.toLowerCase()} transfer in '${transfer.status}' status`,
        [],
        400
      );
    }

    if (transfer.approvalRequestId) {
      try {
        if (parsed.data.action === 'APPROVE') {
          await ApprovalEngine.approve(transfer.approvalRequestId.toString(), req.user!._id.toString(), userRole);
        } else {
          await ApprovalEngine.reject(transfer.approvalRequestId.toString(), req.user!._id.toString(), userRole);
        }
      } catch {
        // Non-fatal if approval request was already resolved
      }
    }

    const prevStatus = transfer.status;
    const now = new Date();
    transfer.status = targetStatus;
    transfer.approvedBy = req.user!._id;
    transfer.approvedAt = now;
    transfer.approvalReason = parsed.data.reason;
    transfer.statusHistory.push({
      fromStatus: prevStatus,
      toStatus: targetStatus,
      changedBy: req.user!._id,
      reason: parsed.data.reason,
      changedAt: now
    });
    await transfer.save();

    await AuditEngine.record({
      organizationId: req.organizationId!,
      storeId: transfer.storeId.toString(),
      actorType: ActorType.USER,
      actorId: req.user!._id.toString(),
      action: parsed.data.action === 'APPROVE' ? 'WAREHOUSE_TRANSFER_APPROVED' : 'WAREHOUSE_TRANSFER_REJECTED',
      resourceType: 'WarehouseTransfer',
      resourceId: transfer._id.toString(),
      result: AuditResult.SUCCESS,
      metadata: { transferNumber: transfer.transferNumber, reason: parsed.data.reason }
    });

    return sendSuccess(res, transfer);
  } catch (err: any) {
    return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to review warehouse transfer', [], 500);
  }
});

/**
 * POST /api/v1/inventory/transfers/:id/dispatch
 * Dispatches an APPROVED transfer:
 * - Atomically deducts quantity from source warehouse availableQuantity.
 * - Increments destination warehouse inTransitQuantity ONLY (NEVER destination availableQuantity!).
 */
inventoryRouter.post(
  '/transfers/:id/dispatch',
  tenantMiddleware(OPERATOR_OR_HIGHER),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { id } = req.params;
      if (!Types.ObjectId.isValid(id)) {
        return sendError(res, 'INVALID_ID', 'Malformed transfer identifier', [], 400);
      }

      const parsed = dispatchWarehouseTransferSchema.safeParse(req.body || {});
      if (!parsed.success) {
        return sendError(res, 'VALIDATION_ERROR', parsed.error.errors[0]?.message || 'Invalid dispatch payload', parsed.error.errors, 400);
      }

      const orgObjId = new Types.ObjectId(req.organizationId!);
      const transfer = await WarehouseTransferModel.findOne({ _id: new Types.ObjectId(id), organizationId: orgObjId });
      if (!transfer) {
        return sendError(res, 'NOT_FOUND', 'Warehouse transfer not found', [], 404);
      }

      if (transfer.status !== WarehouseTransferStatus.APPROVED) {
        return sendError(
          res,
          'APPROVAL_REQUIRED',
          `Transfer must be APPROVED before dispatch (current status: '${transfer.status}')`,
          [],
          403
        );
      }

      // Atomic conditional deduction from source warehouse
      const updatedSource = await InventoryItemModel.findOneAndUpdate(
        {
          organizationId: orgObjId,
          storeId: transfer.storeId,
          warehouseId: transfer.sourceWarehouseId,
          sku: transfer.sku,
          availableQuantity: { $gte: transfer.quantity }
        },
        {
          $inc: {
            availableQuantity: -transfer.quantity,
            sellableQuantity: -transfer.quantity,
            version: 1
          }
        },
        { new: true }
      );

      if (!updatedSource) {
        return sendError(
          res,
          'INSUFFICIENT_STOCK',
          `Source warehouse has insufficient available stock to dispatch ${transfer.quantity} units of '${transfer.sku}'`,
          [],
          409
        );
      }

      const refreshedSource = await refreshItemStockStatus(updatedSource._id);
      const sourcePrevQty = updatedSource.availableQuantity + transfer.quantity;

      // Ensure destination warehouse item exists & increment ONLY inTransitQuantity (available remains unchanged!)
      let destItem = await InventoryItemModel.findOne({
        organizationId: orgObjId,
        storeId: transfer.storeId,
        warehouseId: transfer.destinationWarehouseId,
        sku: transfer.sku
      });

      if (!destItem) {
        destItem = await InventoryItemModel.create({
          organizationId: orgObjId,
          storeId: transfer.storeId,
          warehouseId: transfer.destinationWarehouseId,
          productId: updatedSource.productId || null,
          productVariantId: updatedSource.productVariantId || null,
          supplierProductId: updatedSource.supplierProductId,
          sku: transfer.sku,
          availableQuantity: 0,
          sellableQuantity: 0,
          reservedQuantity: 0,
          incomingQuantity: 0,
          damagedQuantity: 0,
          inTransitQuantity: transfer.quantity,
          missingQuantity: 0,
          reorderThreshold: updatedSource.reorderThreshold,
          unitCost: updatedSource.unitCost,
          currency: updatedSource.currency,
          stockStatus: StockStatus.IN_TRANSIT,
          version: 1
        });
      } else {
        destItem = await InventoryItemModel.findOneAndUpdate(
          { _id: destItem._id, organizationId: orgObjId },
          { $inc: { inTransitQuantity: transfer.quantity, version: 1 } },
          { new: true }
        );
        if (destItem) destItem = await refreshItemStockStatus(destItem._id);
      }

      const now = new Date();
      // Record immutable outbound transfer movement on source warehouse
      await InventoryMovementModel.create({
        organizationId: orgObjId,
        storeId: transfer.storeId,
        warehouseId: transfer.sourceWarehouseId,
        inventoryItemId: updatedSource._id,
        productId: updatedSource.productId || null,
        productVariantId: updatedSource.productVariantId || null,
        sku: transfer.sku,
        movementKey: `TRF_OUT:${transfer._id.toString()}`,
        movementType: InventoryMovementType.WAREHOUSE_TRANSFER,
        affectedField: 'availableQuantity',
        quantity: -transfer.quantity,
        previousQuantity: sourcePrevQty,
        newQuantity: updatedSource.availableQuantity,
        referenceType: 'WarehouseTransfer',
        referenceId: transfer._id.toString(),
        performedBy: req.user!._id,
        approvalRequestId: transfer.approvalRequestId || undefined,
        reason: `Dispatched ${transfer.quantity} units via ${transfer.transferNumber} to destination warehouse`,
        metadata: {
          transferNumber: transfer.transferNumber,
          destinationWarehouseId: transfer.destinationWarehouseId.toString(),
          trackingNumber: parsed.data.trackingNumber,
          carrier: parsed.data.carrier
        },
        occurredAt: now
      });

      transfer.status = WarehouseTransferStatus.DISPATCHED;
      transfer.dispatchedBy = req.user!._id;
      transfer.dispatchedAt = now;
      transfer.trackingNumber = parsed.data.trackingNumber;
      transfer.carrier = parsed.data.carrier;
      transfer.statusHistory.push({
        fromStatus: WarehouseTransferStatus.APPROVED,
        toStatus: WarehouseTransferStatus.DISPATCHED,
        changedBy: req.user!._id,
        reason: parsed.data.notes || 'Transfer dispatched from source warehouse',
        changedAt: now
      });
      await transfer.save();

      await AuditEngine.record({
        organizationId: req.organizationId!,
        storeId: transfer.storeId.toString(),
        actorType: ActorType.USER,
        actorId: req.user!._id.toString(),
        action: 'WAREHOUSE_TRANSFER_DISPATCHED',
        resourceType: 'WarehouseTransfer',
        resourceId: transfer._id.toString(),
        result: AuditResult.SUCCESS,
        metadata: {
          transferNumber: transfer.transferNumber,
          sku: transfer.sku,
          quantity: transfer.quantity,
          trackingNumber: parsed.data.trackingNumber
        }
      });

      return sendSuccess(res, {
        transfer,
        sourceInventory: refreshedSource,
        destinationInventory: destItem
      });
    } catch (err: any) {
      return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to dispatch warehouse transfer', [], 500);
    }
  }
);

/**
 * POST /api/v1/inventory/transfers/:id/receive
 * Confirms physical receipt at destination warehouse:
 * - Only NOW increases destination availableQuantity (strictly by acceptedQuantity!).
 * - Clears inTransitQuantity and records damaged/missing separately.
 */
inventoryRouter.post(
  '/transfers/:id/receive',
  tenantMiddleware(OPERATOR_OR_HIGHER),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { id } = req.params;
      if (!Types.ObjectId.isValid(id)) {
        return sendError(res, 'INVALID_ID', 'Malformed transfer identifier', [], 400);
      }

      const parsed = receiveWarehouseTransferSchema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(res, 'VALIDATION_ERROR', parsed.error.errors[0]?.message || 'Invalid transfer receipt payload', parsed.error.errors, 400);
      }

      const orgObjId = new Types.ObjectId(req.organizationId!);
      const transfer = await WarehouseTransferModel.findOne({ _id: new Types.ObjectId(id), organizationId: orgObjId });
      if (!transfer) {
        return sendError(res, 'NOT_FOUND', 'Warehouse transfer not found', [], 404);
      }

      if (transfer.status !== WarehouseTransferStatus.DISPATCHED) {
        return sendError(
          res,
          'INVALID_STATE_TRANSITION',
          `Transfer must be DISPATCHED before confirming receipt (current status: '${transfer.status}')`,
          [],
          400
        );
      }

      const data = parsed.data;
      const totalAccounted = data.acceptedQuantity + data.damagedQuantity + data.missingQuantity;
      if (totalAccounted !== transfer.quantity) {
        return sendError(
          res,
          'VALIDATION_ERROR',
          `Accepted (${data.acceptedQuantity}) + Damaged (${data.damagedQuantity}) + Missing (${data.missingQuantity}) must equal transferred quantity (${transfer.quantity})`,
          [],
          400
        );
      }

      // Guard duplicate movement key
      const dupMov = await InventoryMovementModel.findOne({
        organizationId: orgObjId,
        movementKey: `TRF_IN:${transfer._id.toString()}:${data.receiptKey}`
      }).lean();
      if (dupMov) {
        return sendError(res, 'DUPLICATE_RECEIPT', 'Transfer receipt already recorded', [], 409);
      }

      const destItemBefore = await InventoryItemModel.findOne({
        organizationId: orgObjId,
        storeId: transfer.storeId,
        warehouseId: transfer.destinationWarehouseId,
        sku: transfer.sku
      });
      if (!destItemBefore) {
        return sendError(res, 'NOT_FOUND', 'Destination inventory record missing for transfer', [], 404);
      }

      const prevAvailable = destItemBefore.availableQuantity;
      const prevDamaged = destItemBefore.damagedQuantity;
      const nextInTransit = Math.max(0, destItemBefore.inTransitQuantity - transfer.quantity);
      const now = new Date();

      const updatedDest = await InventoryItemModel.findOneAndUpdate(
        { _id: destItemBefore._id, organizationId: orgObjId },
        {
          $inc: {
            availableQuantity: data.acceptedQuantity,
            sellableQuantity: data.acceptedQuantity,
            damagedQuantity: data.damagedQuantity,
            missingQuantity: data.missingQuantity,
            version: 1
          },
          $set: {
            inTransitQuantity: nextInTransit,
            lastStockVerificationAt: now
          }
        },
        { new: true }
      );

      const refreshedDest = await refreshItemStockStatus(updatedDest!._id);

      // Immutable inbound transfer ledger movement
      if (data.acceptedQuantity > 0) {
        await InventoryMovementModel.create({
          organizationId: orgObjId,
          storeId: transfer.storeId,
          warehouseId: transfer.destinationWarehouseId,
          inventoryItemId: updatedDest!._id,
          productId: updatedDest!.productId || null,
          productVariantId: updatedDest!.productVariantId || null,
          sku: transfer.sku,
          movementKey: `TRF_IN:${transfer._id.toString()}:${data.receiptKey}`,
          movementType: InventoryMovementType.WAREHOUSE_TRANSFER,
          affectedField: 'availableQuantity',
          quantity: data.acceptedQuantity,
          previousQuantity: prevAvailable,
          newQuantity: prevAvailable + data.acceptedQuantity,
          referenceType: 'WarehouseTransfer',
          referenceId: transfer._id.toString(),
          performedBy: req.user!._id,
          reason: data.notes || `Verified receipt of ${transfer.transferNumber} (${data.acceptedQuantity} accepted)`,
          metadata: {
            transferNumber: transfer.transferNumber,
            sourceWarehouseId: transfer.sourceWarehouseId.toString(),
            damagedQuantity: data.damagedQuantity,
            missingQuantity: data.missingQuantity
          },
          occurredAt: now
        });
      }

      if (data.damagedQuantity > 0) {
        await InventoryMovementModel.create({
          organizationId: orgObjId,
          storeId: transfer.storeId,
          warehouseId: transfer.destinationWarehouseId,
          inventoryItemId: updatedDest!._id,
          productId: updatedDest!.productId || null,
          productVariantId: updatedDest!.productVariantId || null,
          sku: transfer.sku,
          movementKey: `TRF_DMG:${transfer._id.toString()}:${data.receiptKey}`,
          movementType: InventoryMovementType.DAMAGED,
          affectedField: 'damagedQuantity',
          quantity: data.damagedQuantity,
          previousQuantity: prevDamaged,
          newQuantity: prevDamaged + data.damagedQuantity,
          referenceType: 'WarehouseTransfer',
          referenceId: transfer._id.toString(),
          performedBy: req.user!._id,
          reason: data.notes || `Damaged units recorded upon receipt of ${transfer.transferNumber}`,
          occurredAt: now
        });
      }

      transfer.status = WarehouseTransferStatus.RECEIVED;
      transfer.receivedBy = req.user!._id;
      transfer.receivedAt = now;
      transfer.receiptKey = data.receiptKey;
      transfer.acceptedQuantity = data.acceptedQuantity;
      transfer.damagedQuantity = data.damagedQuantity;
      transfer.missingQuantity = data.missingQuantity;
      transfer.statusHistory.push({
        fromStatus: WarehouseTransferStatus.DISPATCHED,
        toStatus: WarehouseTransferStatus.RECEIVED,
        changedBy: req.user!._id,
        reason: data.notes || `Received: ${data.acceptedQuantity} accepted, ${data.damagedQuantity} damaged, ${data.missingQuantity} missing`,
        changedAt: now
      });
      await transfer.save();

      await AuditEngine.record({
        organizationId: req.organizationId!,
        storeId: transfer.storeId.toString(),
        actorType: ActorType.USER,
        actorId: req.user!._id.toString(),
        action: 'WAREHOUSE_TRANSFER_RECEIVED',
        resourceType: 'WarehouseTransfer',
        resourceId: transfer._id.toString(),
        result: AuditResult.SUCCESS,
        metadata: {
          transferNumber: transfer.transferNumber,
          sku: transfer.sku,
          acceptedQuantity: data.acceptedQuantity,
          damagedQuantity: data.damagedQuantity,
          missingQuantity: data.missingQuantity
        }
      });

      return sendSuccess(res, { transfer, destinationInventory: refreshedDest });
    } catch (err: any) {
      return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to receive warehouse transfer', [], 500);
    }
  }
);

// ============================================================================
// 7. STOCK CONTROL: LOW-STOCK ALERTS, REORDER SUGGESTIONS & REPORTS
// ============================================================================

/**
 * GET /api/v1/inventory/alerts/low-stock
 * Returns low-stock/out-of-stock alerts & non-automated reorder suggestions
 */
inventoryRouter.get('/alerts/low-stock', tenantMiddleware(), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgObjId = new Types.ObjectId(req.organizationId!);
    const { storeId, warehouseId } = req.query;

    const filter: Record<string, any> = { organizationId: orgObjId };
    if (storeId && Types.ObjectId.isValid(storeId as string)) filter.storeId = new Types.ObjectId(storeId as string);
    if (warehouseId && Types.ObjectId.isValid(warehouseId as string)) filter.warehouseId = new Types.ObjectId(warehouseId as string);

    const items = await InventoryItemModel.find(filter)
      .populate('warehouseId', 'name code')
      .lean();

    const suggestionsResult = generateReorderSuggestions(
      items.map((it: any) => ({
        inventoryItemId: it._id.toString(),
        sku: it.sku,
        warehouseId: it.warehouseId?._id?.toString() || null,
        warehouseName: it.warehouseId?.name || 'Store Default Ledger',
        storeId: it.storeId.toString(),
        availableQuantity: it.availableQuantity ?? it.sellableQuantity ?? 0,
        reservedQuantity: it.reservedQuantity ?? 0,
        incomingQuantity: it.incomingQuantity ?? 0,
        inTransitQuantity: it.inTransitQuantity ?? 0,
        reorderThreshold: it.reorderThreshold ?? 10,
        unitCost: it.unitCost ?? 0,
        currency: it.currency || 'USD'
      }))
    );

    return sendSuccess(res, suggestionsResult);
  } catch (err: any) {
    return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to compute low-stock alerts', [], 500);
  }
});

/**
 * GET /api/v1/inventory/reports
 * Comprehensive stock control reports: Valuation, Stock Aging, Warehouse Summary, Discrepancy Report
 */
inventoryRouter.get('/reports', tenantMiddleware(), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgObjId = new Types.ObjectId(req.organizationId!);
    const { storeId, warehouseId } = req.query;

    const filter: Record<string, any> = { organizationId: orgObjId };
    if (storeId && Types.ObjectId.isValid(storeId as string)) filter.storeId = new Types.ObjectId(storeId as string);
    if (warehouseId && Types.ObjectId.isValid(warehouseId as string)) filter.warehouseId = new Types.ObjectId(warehouseId as string);

    const [items, damagedOrMissingReceipts, manualAdjustments] = await Promise.all([
      InventoryItemModel.find(filter).populate('warehouseId', 'name code city country').lean(),
      InventoryReceiptModel.find({
        ...filter,
        $or: [{ damagedQuantity: { $gt: 0 } }, { missingQuantity: { $gt: 0 } }]
      })
        .sort({ receivedAt: -1 })
        .limit(50)
        .populate('purchaseOrderId', 'poNumber')
        .populate('warehouseId', 'name code')
        .lean(),
      InventoryMovementModel.find({
        ...filter,
        movementType: { $in: [InventoryMovementType.MANUAL_ADJUSTMENT, InventoryMovementType.DAMAGED] }
      })
        .sort({ occurredAt: -1 })
        .limit(50)
        .populate('warehouseId', 'name code')
        .populate('performedBy', 'name email')
        .lean()
    ]);

    const valuation = calculateInventoryValuation(
      items.map((it: any) => ({
        sku: it.sku,
        warehouseId: it.warehouseId?._id?.toString() || null,
        warehouseName: it.warehouseId?.name || 'Store Default Ledger',
        availableQuantity: it.availableQuantity ?? it.sellableQuantity ?? 0,
        reservedQuantity: it.reservedQuantity ?? 0,
        damagedQuantity: it.damagedQuantity ?? 0,
        inTransitQuantity: it.inTransitQuantity ?? 0,
        incomingQuantity: it.incomingQuantity ?? 0,
        unitCost: it.unitCost ?? 0,
        currency: it.currency || 'USD'
      }))
    );

    const aging = calculateStockAging(
      items.map((it: any) => ({
        sku: it.sku,
        warehouseId: it.warehouseId?._id?.toString() || null,
        warehouseName: it.warehouseId?.name || 'Store Default Ledger',
        availableQuantity: it.availableQuantity ?? it.sellableQuantity ?? 0,
        lastStockVerificationAt: it.lastStockVerificationAt,
        lastVerifiedReceiptAt: it.lastVerifiedReceiptAt
      }))
    );

    const totalDamagedOnReceipts = damagedOrMissingReceipts.reduce((s: number, r: any) => s + (r.damagedQuantity || 0), 0);
    const totalMissingOnReceipts = damagedOrMissingReceipts.reduce((s: number, r: any) => s + (r.missingQuantity || 0), 0);
    const netManualAdjustmentDelta = manualAdjustments.reduce((s: number, m: any) => s + (m.quantity || 0), 0);

    return sendSuccess(res, {
      generatedAt: new Date().toISOString(),
      valuation,
      aging,
      discrepancies: {
        totalDamagedOnReceipts,
        totalMissingOnReceipts,
        netManualAdjustmentDelta,
        receiptDiscrepancies: damagedOrMissingReceipts,
        adjustmentEvents: manualAdjustments
      }
    });
  } catch (err: any) {
    return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to generate inventory reports', [], 500);
  }
});

// ============================================================================
// 8. PHASE 2.10: STOCK AVAILABILITY ENGINE
// ============================================================================

/**
 * GET /api/v1/inventory/availability
 * Returns tenant- and warehouse-specific Stock Availability breakdown:
 * Available Stock = Physical Stock - Reserved Stock - Damaged Stock
 * (Incoming and in-transit stock are never included in available stock)
 */
inventoryRouter.get('/availability', tenantMiddleware(), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgObjId = new Types.ObjectId(req.organizationId!);
    const { storeId, warehouseId, sku } = req.query;

    const filter: Record<string, any> = { organizationId: orgObjId };
    if (storeId && Types.ObjectId.isValid(storeId as string)) {
      const storeExists = await StoreModel.exists({ _id: new Types.ObjectId(storeId as string), organizationId: orgObjId });
      if (!storeExists) return sendError(res, 'STORE_NOT_FOUND', 'Store not found in active organization', [], 404);
      filter.storeId = new Types.ObjectId(storeId as string);
    }
    if (warehouseId && Types.ObjectId.isValid(warehouseId as string)) {
      const whExists = await WarehouseModel.exists({ _id: new Types.ObjectId(warehouseId as string), organizationId: orgObjId });
      if (!whExists) return sendError(res, 'WAREHOUSE_NOT_FOUND', 'Warehouse not found in active organization', [], 404);
      filter.warehouseId = new Types.ObjectId(warehouseId as string);
    }
    if (sku && typeof sku === 'string' && sku.trim()) {
      filter.sku = new RegExp(sku.trim(), 'i');
    }

    const items = await InventoryItemModel.find(filter)
      .populate('warehouseId', 'name code city country')
      .populate('storeId', 'name slug currency')
      .lean();

    const breakdown = items.map((it: any) => {
      const avail = it.availableQuantity ?? it.sellableQuantity ?? 0;
      const resv = it.reservedQuantity ?? 0;
      const dmg = it.damagedQuantity ?? 0;
      const physicalStock = avail + resv + dmg;

      const calc = calculateStockAvailability({
        physicalStock,
        reservedStock: resv,
        damagedStock: dmg,
        incomingStock: it.incomingQuantity ?? 0,
        inTransitStock: it.inTransitQuantity ?? 0
      });

      return {
        inventoryItemId: it._id,
        sku: it.sku,
        storeId: it.storeId,
        warehouseId: it.warehouseId,
        stockStatus: it.stockStatus,
        reorderThreshold: it.reorderThreshold ?? 10,
        ...calc
      };
    });

    return sendSuccess(res, breakdown);
  } catch (err: any) {
    return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to compute stock availability', [], 500);
  }
});

// ============================================================================
// 9. PHASE 2.10: STOCK RESERVATION WORKFLOWS
// ============================================================================

/**
 * GET /api/v1/inventory/reservations
 * Lists stock reservations for the active organization
 */
inventoryRouter.get('/reservations', tenantMiddleware(), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgObjId = new Types.ObjectId(req.organizationId!);
    const { status, storeId, warehouseId } = req.query;

    const filter: Record<string, any> = { organizationId: orgObjId };
    if (status && status !== 'ALL') filter.status = status;
    if (storeId && Types.ObjectId.isValid(storeId as string)) filter.storeId = new Types.ObjectId(storeId as string);
    if (warehouseId && Types.ObjectId.isValid(warehouseId as string)) filter.warehouseId = new Types.ObjectId(warehouseId as string);

    const reservations = await StockReservationModel.find(filter)
      .sort({ createdAt: -1 })
      .populate('warehouseId', 'name code')
      .populate('storeId', 'name slug')
      .populate('reservedBy', 'name email')
      .lean();

    return sendSuccess(res, reservations);
  } catch (err: any) {
    return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to list stock reservations', [], 500);
  }
});

class TxHttpError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly details: any[] = []
  ) {
    super(message);
  }
}

/**
 * POST /api/v1/inventory/reservations
 * Atomically reserves available stock for a future customer order (prevents overselling)
 */
inventoryRouter.post(
  '/reservations',
  tenantMiddleware(OPERATOR_OR_HIGHER),
  async (req: AuthenticatedRequest, res: Response) => {
    const parsed = createStockReservationSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(
        res,
        'VALIDATION_ERROR',
        parsed.error.errors[0]?.message || 'Invalid reservation payload',
        parsed.error.errors,
        400
      );
    }

    const orgObjId = new Types.ObjectId(req.organizationId!);
    const data = parsed.data;
    const session = await InventoryItemModel.startSession();

    try {
      let resultPayload: { reservation: any; item: any; movement: any } | null = null;

      await session.withTransaction(async () => {
        const dupResv = await StockReservationModel.findOne({
          organizationId: orgObjId,
          reservationKey: data.reservationKey
        })
          .session(session)
          .lean();
        if (dupResv) {
          throw new TxHttpError(
            409,
            'DUPLICATE_RESERVATION',
            `Reservation with key '${data.reservationKey}' already exists`,
            [{ existingReservationId: (dupResv as any)._id }]
          );
        }

        // Atomic conditional deduction from availableQuantity -> reservedQuantity
        const updatedItem = await InventoryItemModel.findOneAndUpdate(
          {
            _id: new Types.ObjectId(data.inventoryItemId),
            organizationId: orgObjId,
            availableQuantity: { $gte: data.quantity }
          },
          {
            $inc: {
              availableQuantity: -data.quantity,
              sellableQuantity: -data.quantity,
              reservedQuantity: data.quantity,
              version: 1
            }
          },
          { new: true, session }
        );

        if (!updatedItem) {
          const exists = await InventoryItemModel.exists({
            _id: new Types.ObjectId(data.inventoryItemId),
            organizationId: orgObjId
          }).session(session);
          if (!exists) {
            throw new TxHttpError(404, 'NOT_FOUND', 'Inventory item not found');
          }
          throw new TxHttpError(
            409,
            'INSUFFICIENT_STOCK',
            `Insufficient available stock to reserve ${data.quantity} unit(s)`
          );
        }

        const refreshedItem = await refreshItemStockStatus(updatedItem._id, session);
        const prevAvailable = updatedItem.availableQuantity + data.quantity;

        const [reservation] = await StockReservationModel.create(
          [
            {
              organizationId: orgObjId,
              storeId: updatedItem.storeId,
              warehouseId: updatedItem.warehouseId || null,
              inventoryItemId: updatedItem._id,
              sku: updatedItem.sku,
              orderReference: data.orderReference,
              reservationKey: data.reservationKey,
              quantity: data.quantity,
              status: 'ACTIVE',
              reservedBy: req.user!._id,
              notes: data.notes,
              expiresAt: data.expiresAt ? new Date(data.expiresAt) : null
            }
          ],
          { session }
        );

        const [movement] = await InventoryMovementModel.create(
          [
            {
              organizationId: orgObjId,
              storeId: updatedItem.storeId,
              warehouseId: updatedItem.warehouseId || null,
              inventoryItemId: updatedItem._id,
              productId: updatedItem.productId || null,
              productVariantId: updatedItem.productVariantId || null,
              sku: updatedItem.sku,
              movementKey: `RESV:${data.reservationKey}`,
              movementType: InventoryMovementType.CUSTOMER_ORDER_RESERVED,
              affectedField: 'availableQuantity',
              quantity: -data.quantity,
              previousQuantity: prevAvailable,
              newQuantity: updatedItem.availableQuantity,
              referenceType: 'StockReservation',
              referenceId: reservation._id.toString(),
              performedBy: req.user!._id,
              reason: data.notes || `Reserved ${data.quantity} units for order ${data.orderReference}`,
              occurredAt: new Date()
            }
          ],
          { session }
        );

        resultPayload = { reservation, item: refreshedItem, movement };
      });

      await AuditEngine.record({
        organizationId: req.organizationId!,
        storeId: resultPayload!.item.storeId.toString(),
        actorType: ActorType.USER,
        actorId: req.user!._id.toString(),
        action: 'INVENTORY_RESERVATION_CREATE',
        resourceType: 'StockReservation',
        resourceId: resultPayload!.reservation._id.toString(),
        result: AuditResult.SUCCESS,
        metadata: {
          sku: resultPayload!.item.sku,
          orderReference: data.orderReference,
          quantity: data.quantity,
          reservationKey: data.reservationKey
        }
      });

      return sendSuccess(res, resultPayload, undefined, 201);
    } catch (err: any) {
      if (err instanceof TxHttpError) {
        return sendError(res, err.code, err.message, err.details, err.statusCode);
      }
      if (err?.code === 11000) {
        return sendError(res, 'DUPLICATE_RESERVATION', 'Duplicate reservationKey detected', [], 409);
      }
      return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to reserve stock', [], 500);
    } finally {
      await session.endSession();
    }
  }
);

/**
 * POST /api/v1/inventory/reservations/:id/fulfill
 * Confirms full or partial fulfillment of a stock reservation
 */
inventoryRouter.post(
  '/reservations/:id/fulfill',
  tenantMiddleware(OPERATOR_OR_HIGHER),
  async (req: AuthenticatedRequest, res: Response) => {
    const { id } = req.params;
    if (!Types.ObjectId.isValid(id)) return sendError(res, 'INVALID_ID', 'Malformed reservation identifier', [], 400);

    const parsed = fulfillStockReservationSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 'VALIDATION_ERROR', parsed.error.errors[0]?.message || 'Invalid fulfillment payload', parsed.error.errors, 400);
    }

    const orgObjId = new Types.ObjectId(req.organizationId!);
    const data = parsed.data;
    const session = await InventoryItemModel.startSession();

    try {
      let resultPayload: { reservation: any; item: any; movement: any; fulfillQty: number } | null = null;

      await session.withTransaction(async () => {
        const dupMov = await InventoryMovementModel.findOne({
          organizationId: orgObjId,
          movementKey: `RESV_FULFILL:${data.fulfillmentKey}`
        })
          .session(session)
          .lean();
        if (dupMov) {
          throw new TxHttpError(409, 'DUPLICATE_MOVEMENT', 'Fulfillment key already processed');
        }

        const reservation = await StockReservationModel.findOne({ _id: new Types.ObjectId(id), organizationId: orgObjId }).session(session);
        if (!reservation) {
          throw new TxHttpError(404, 'NOT_FOUND', 'Stock reservation not found');
        }

        if (!['ACTIVE', 'PARTIALLY_FULFILLED'].includes(reservation.status)) {
          throw new TxHttpError(400, 'INVALID_STATE', `Cannot fulfill reservation in '${reservation.status}' status`);
        }

        const remainingToFulfill = reservation.quantity - reservation.fulfilledQuantity - reservation.releasedQuantity;
        const fulfillQty = data.quantity ?? remainingToFulfill;
        if (fulfillQty <= 0 || fulfillQty > remainingToFulfill) {
          throw new TxHttpError(
            400,
            'VALIDATION_ERROR',
            `Fulfillment quantity (${fulfillQty}) exceeds remaining reserved quantity (${remainingToFulfill})`
          );
        }

        const updatedItem = await InventoryItemModel.findOneAndUpdate(
          {
            _id: reservation.inventoryItemId,
            organizationId: orgObjId,
            reservedQuantity: { $gte: fulfillQty }
          },
          { $inc: { reservedQuantity: -fulfillQty, version: 1 } },
          { new: true, session }
        );
        if (!updatedItem) {
          throw new TxHttpError(409, 'INSUFFICIENT_RESERVED_STOCK', 'Insufficient reserved stock for fulfillment');
        }

        const refreshedItem = await refreshItemStockStatus(updatedItem._id, session);
        const prevReserved = updatedItem.reservedQuantity + fulfillQty;

        const newRemaining = reservation.quantity - (reservation.fulfilledQuantity + fulfillQty) - reservation.releasedQuantity;
        const nextStatus = newRemaining === 0 ? 'FULFILLED' : 'PARTIALLY_FULFILLED';

        const updatedReservation = await StockReservationModel.findOneAndUpdate(
          {
            _id: reservation._id,
            organizationId: orgObjId,
            status: { $in: ['ACTIVE', 'PARTIALLY_FULFILLED'] }
          },
          {
            $inc: { fulfilledQuantity: fulfillQty },
            $set: { fulfilledBy: req.user!._id, status: nextStatus }
          },
          { new: true, session }
        );
        if (!updatedReservation) {
          throw new TxHttpError(409, 'INVALID_STATE', 'Reservation state changed concurrently');
        }

        const [movement] = await InventoryMovementModel.create(
          [
            {
              organizationId: orgObjId,
              storeId: updatedItem.storeId,
              warehouseId: updatedItem.warehouseId || null,
              inventoryItemId: updatedItem._id,
              sku: updatedItem.sku,
              movementKey: `RESV_FULFILL:${data.fulfillmentKey}`,
              movementType: InventoryMovementType.ORDER_FULFILLED,
              affectedField: 'reservedQuantity',
              quantity: -fulfillQty,
              previousQuantity: prevReserved,
              newQuantity: updatedItem.reservedQuantity,
              referenceType: 'StockReservation',
              referenceId: updatedReservation._id.toString(),
              performedBy: req.user!._id,
              reason: data.notes || `Fulfilled ${fulfillQty} unit(s) for order ${updatedReservation.orderReference}`,
              occurredAt: new Date()
            }
          ],
          { session }
        );

        resultPayload = { reservation: updatedReservation, item: refreshedItem, movement, fulfillQty };
      });

      await AuditEngine.record({
        organizationId: req.organizationId!,
        storeId: resultPayload!.item.storeId.toString(),
        actorType: ActorType.USER,
        actorId: req.user!._id.toString(),
        action: 'INVENTORY_RESERVATION_FULFILL',
        resourceType: 'StockReservation',
        resourceId: resultPayload!.reservation._id.toString(),
        result: AuditResult.SUCCESS,
        metadata: { sku: resultPayload!.item.sku, fulfillQty: resultPayload!.fulfillQty, status: resultPayload!.reservation.status }
      });

      return sendSuccess(res, {
        reservation: resultPayload!.reservation,
        item: resultPayload!.item,
        movement: resultPayload!.movement
      });
    } catch (err: any) {
      if (err instanceof TxHttpError) {
        return sendError(res, err.code, err.message, err.details, err.statusCode);
      }
      if (err?.code === 11000) {
        return sendError(res, 'DUPLICATE_MOVEMENT', 'Fulfillment key already processed', [], 409);
      }
      return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to fulfill reservation', [], 500);
    } finally {
      await session.endSession();
    }
  }
);

/**
 * POST /api/v1/inventory/reservations/:id/release
 * POST /api/v1/inventory/reservations/:id/cancel
 * Releases remaining reserved stock back to available stock
 */
async function handleReleaseOrCancelReservation(req: AuthenticatedRequest, res: Response, mode: 'RELEASED' | 'CANCELLED') {
  const { id } = req.params;
  if (!Types.ObjectId.isValid(id)) return sendError(res, 'INVALID_ID', 'Malformed reservation identifier', [], 400);

  const parsed = releaseOrCancelReservationSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 'VALIDATION_ERROR', parsed.error.errors[0]?.message || 'Invalid payload', parsed.error.errors, 400);
  }

  const orgObjId = new Types.ObjectId(req.organizationId!);
  const data = parsed.data;
  const session = await mongoose.startSession();

  try {
    let resultPayload: { reservation: any; item: any; movement: any; remainingToRelease: number } | null = null;

    await session.withTransaction(async () => {
      const dupMov = await InventoryMovementModel.findOne({
        organizationId: orgObjId,
        movementKey: `RESV_REL:${data.actionKey}`
      })
        .session(session)
        .lean();
      if (dupMov) {
        throw new TxHttpError(409, 'DUPLICATE_MOVEMENT', 'Action key already processed');
      }

      const reservation = await StockReservationModel.findOne({ _id: new Types.ObjectId(id), organizationId: orgObjId }).session(session);
      if (!reservation) {
        throw new TxHttpError(404, 'NOT_FOUND', 'Stock reservation not found');
      }

      if (!['ACTIVE', 'PARTIALLY_FULFILLED'].includes(reservation.status)) {
        throw new TxHttpError(400, 'INVALID_STATE', `Cannot ${mode.toLowerCase()} reservation in '${reservation.status}' status`);
      }

      const remainingToRelease = reservation.quantity - reservation.fulfilledQuantity - reservation.releasedQuantity;
      if (remainingToRelease <= 0) {
        throw new TxHttpError(400, 'INVALID_STATE', 'No remaining reserved quantity to release');
      }

      const updatedItem = await InventoryItemModel.findOneAndUpdate(
        {
          _id: reservation.inventoryItemId,
          organizationId: orgObjId,
          reservedQuantity: { $gte: remainingToRelease }
        },
        {
          $inc: {
            reservedQuantity: -remainingToRelease,
            availableQuantity: remainingToRelease,
            sellableQuantity: remainingToRelease,
            version: 1
          }
        },
        { new: true, session }
      );
      if (!updatedItem) {
        throw new TxHttpError(409, 'INSUFFICIENT_RESERVED_STOCK', 'Insufficient reserved stock to release');
      }

      const refreshedItem = await refreshItemStockStatus(updatedItem._id, session);
      const prevAvailable = updatedItem.availableQuantity - remainingToRelease;

      const updatedReservation = await StockReservationModel.findOneAndUpdate(
        {
          _id: reservation._id,
          organizationId: orgObjId,
          status: { $in: ['ACTIVE', 'PARTIALLY_FULFILLED'] }
        },
        {
          $inc: { releasedQuantity: remainingToRelease },
          $set: { releasedBy: req.user!._id, status: mode }
        },
        { new: true, session }
      );
      if (!updatedReservation) {
        throw new TxHttpError(409, 'INVALID_STATE', 'Reservation state changed concurrently');
      }

      const [movement] = await InventoryMovementModel.create(
        [
          {
            organizationId: orgObjId,
            storeId: updatedItem.storeId,
            warehouseId: updatedItem.warehouseId || null,
            inventoryItemId: updatedItem._id,
            sku: updatedItem.sku,
            movementKey: `RESV_REL:${data.actionKey}`,
            movementType: InventoryMovementType.ORDER_CANCELLED,
            affectedField: 'availableQuantity',
            quantity: remainingToRelease,
            previousQuantity: prevAvailable,
            newQuantity: updatedItem.availableQuantity,
            referenceType: 'StockReservation',
            referenceId: updatedReservation._id.toString(),
            performedBy: req.user!._id,
            reason: data.reason,
            occurredAt: new Date()
          }
        ],
        { session }
      );

      resultPayload = { reservation: updatedReservation, item: refreshedItem, movement, remainingToRelease };
    });

    await AuditEngine.record({
      organizationId: req.organizationId!,
      storeId: resultPayload!.item.storeId.toString(),
      actorType: ActorType.USER,
      actorId: req.user!._id.toString(),
      action: mode === 'CANCELLED' ? 'INVENTORY_RESERVATION_CANCEL' : 'INVENTORY_RESERVATION_RELEASE',
      resourceType: 'StockReservation',
      resourceId: resultPayload!.reservation._id.toString(),
      result: AuditResult.SUCCESS,
      metadata: { sku: resultPayload!.item.sku, releasedQuantity: resultPayload!.remainingToRelease, reason: data.reason }
    });

    return sendSuccess(res, {
      reservation: resultPayload!.reservation,
      item: resultPayload!.item,
      movement: resultPayload!.movement
    });
  } catch (err: any) {
    if (err instanceof TxHttpError) {
      return sendError(res, err.code, err.message, err.details, err.statusCode);
    }
    if (err?.code === 11000) {
      return sendError(res, 'DUPLICATE_MOVEMENT', 'Action key already processed', [], 409);
    }
    return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to update reservation', [], 500);
  } finally {
    await session.endSession();
  }
}

inventoryRouter.post('/reservations/:id/release', tenantMiddleware(OPERATOR_OR_HIGHER), (req, res) =>
  handleReleaseOrCancelReservation(req, res, 'RELEASED')
);
inventoryRouter.post('/reservations/:id/cancel', tenantMiddleware(OPERATOR_OR_HIGHER), (req, res) =>
  handleReleaseOrCancelReservation(req, res, 'CANCELLED')
);

// ============================================================================
// 10. PHASE 2.10: VALUATION, STOCK INTELLIGENCE & REORDER RECOMMENDATIONS
// ============================================================================

/**
 * GET /api/v1/inventory/valuation
 * Warehouse-level and Store-level valuation; never mixes currencies without explicit exchangeRates
 */
inventoryRouter.get('/valuation', tenantMiddleware(), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgObjId = new Types.ObjectId(req.organizationId!);
    const { storeId, warehouseId, targetCurrency, exchangeRates } = req.query;

    const filter: Record<string, any> = { organizationId: orgObjId };
    if (storeId && Types.ObjectId.isValid(storeId as string)) filter.storeId = new Types.ObjectId(storeId as string);
    if (warehouseId && Types.ObjectId.isValid(warehouseId as string)) filter.warehouseId = new Types.ObjectId(warehouseId as string);

    const items = await InventoryItemModel.find(filter)
      .populate('warehouseId', 'name code')
      .populate('storeId', 'name slug')
      .lean();

    let parsedRates: Record<string, number> | undefined;
    if (exchangeRates && typeof exchangeRates === 'string') {
      try {
        parsedRates = JSON.parse(exchangeRates);
      } catch {
        return sendError(res, 'VALIDATION_ERROR', 'exchangeRates must be valid JSON', [], 400);
      }
    }

    try {
      const valuation = calculateDetailedInventoryValuation(
        items.map((it: any) => {
          const avail = it.availableQuantity ?? it.sellableQuantity ?? 0;
          const resv = it.reservedQuantity ?? 0;
          const dmg = it.damagedQuantity ?? 0;
          return {
            sku: it.sku,
            storeId: it.storeId?._id?.toString() || it.storeId?.toString() || 'UNKNOWN',
            storeName: it.storeId?.name || 'Store',
            warehouseId: it.warehouseId?._id?.toString() || null,
            warehouseName: it.warehouseId?.name || 'Store Default Ledger',
            physicalStock: avail + resv + dmg,
            availableStock: avail,
            reservedStock: resv,
            damagedStock: dmg,
            unitAcquisitionCost: it.unitCost ?? 0,
            currency: it.currency || 'USD'
          };
        }),
        typeof targetCurrency === 'string' && targetCurrency.trim() ? targetCurrency.trim() : undefined,
        parsedRates
      );
      return sendSuccess(res, valuation);
    } catch (calcErr: any) {
      return sendError(res, 'CURRENCY_MISMATCH', calcErr.message, [], 400);
    }
  } catch (err: any) {
    return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to compute inventory valuation', [], 500);
  }
});

/**
 * GET /api/v1/inventory/intelligence
 * Slow-moving, dead stock, safety stock, reorder point, and sales-backed inventory turnover
 */
inventoryRouter.get('/intelligence', tenantMiddleware(), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgObjId = new Types.ObjectId(req.organizationId!);
    const { storeId, warehouseId } = req.query;

    const filter: Record<string, any> = { organizationId: orgObjId };
    if (storeId && Types.ObjectId.isValid(storeId as string)) filter.storeId = new Types.ObjectId(storeId as string);
    if (warehouseId && Types.ObjectId.isValid(warehouseId as string)) filter.warehouseId = new Types.ObjectId(warehouseId as string);

    const ninetyDaysAgo = new Date(Date.now() - 90 * 86400000);
    const thirtyDaysAgo = new Date(Date.now() - 30 * 86400000);

    const [items, fulfilledMovements] = await Promise.all([
      InventoryItemModel.find(filter).populate('warehouseId', 'name code').lean(),
      InventoryMovementModel.find({
        organizationId: orgObjId,
        movementType: InventoryMovementType.ORDER_FULFILLED,
        occurredAt: { $gte: ninetyDaysAgo }
      }).lean()
    ]);

    const salesMap = new Map<string, { d30: number; d90: number; hasSales: boolean }>();
    for (const m of fulfilledMovements as any[]) {
      const key = m.inventoryItemId.toString();
      const entry = salesMap.get(key) || { d30: 0, d90: 0, hasSales: false };
      const units = Math.abs(m.quantity || 0);
      entry.d90 += units;
      if (new Date(m.occurredAt) >= thirtyDaysAgo) entry.d30 += units;
      entry.hasSales = true;
      salesMap.set(key, entry);
    }

    const report = analyzeStockIntelligence(
      items.map((it: any) => {
        const sales = salesMap.get(it._id.toString()) || { d30: 0, d90: 0, hasSales: false };
        return {
          inventoryItemId: it._id.toString(),
          sku: it.sku,
          warehouseId: it.warehouseId?._id?.toString() || null,
          warehouseName: it.warehouseId?.name || 'Store Default Ledger',
          storeId: it.storeId.toString(),
          availableStock: it.availableQuantity ?? it.sellableQuantity ?? 0,
          reservedStock: it.reservedQuantity ?? 0,
          damagedStock: it.damagedQuantity ?? 0,
          incomingStock: it.incomingQuantity ?? 0,
          inTransitStock: it.inTransitQuantity ?? 0,
          reorderPoint: it.reorderThreshold ?? 10,
          unitCost: it.unitCost ?? 0,
          currency: it.currency || 'USD',
          lastStockVerificationAt: it.lastStockVerificationAt,
          lastVerifiedReceiptAt: it.lastVerifiedReceiptAt,
          unitsFulfilledLast30Days: sales.d30,
          unitsFulfilledLast90Days: sales.d90,
          hasSalesHistory: sales.hasSales
        };
      })
    );

    return sendSuccess(res, report);
  } catch (err: any) {
    return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to compute stock intelligence', [], 500);
  }
});

/**
 * GET /api/v1/inventory/reorder-recommendations
 * Draft-only reorder recommendations with supplier options, expected landed cost & confidence
 */
inventoryRouter.get('/reorder-recommendations', tenantMiddleware(), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const orgObjId = new Types.ObjectId(req.organizationId!);
    const { storeId, warehouseId } = req.query;

    const filter: Record<string, any> = { organizationId: orgObjId };
    if (storeId && Types.ObjectId.isValid(storeId as string)) filter.storeId = new Types.ObjectId(storeId as string);
    if (warehouseId && Types.ObjectId.isValid(warehouseId as string)) filter.warehouseId = new Types.ObjectId(warehouseId as string);

    const [items, supplierProducts, fulfilledMovements] = await Promise.all([
      InventoryItemModel.find(filter)
        .populate('warehouseId', 'name code')
        .populate('productId', 'title')
        .lean(),
      SupplierProductModel.find({ organizationId: orgObjId })
        .populate('supplierId', 'name verificationStatus performanceMetrics')
        .lean(),
      InventoryMovementModel.find({
        organizationId: orgObjId,
        movementType: InventoryMovementType.ORDER_FULFILLED
      })
        .select('inventoryItemId')
        .lean()
    ]);

    const hasSalesSet = new Set(fulfilledMovements.map((m: any) => m.inventoryItemId.toString()));
    const supplierOptionsBySku: Record<string, any[]> = {};

    for (const sp of supplierProducts as any[]) {
      const skuKey = sp.supplierSku;
      if (!skuKey) continue;
      if (!supplierOptionsBySku[skuKey]) supplierOptionsBySku[skuKey] = [];
      const sup = sp.supplierId;
      const rel = sup?.performanceMetrics
        ? calculateSupplierOperationalReliability(sup.performanceMetrics)
        : null;
      const unitCost = sp.productCost ?? null;
      const shippingCost = sp.shippingCost ?? null;
      const expectedLandedCost =
        unitCost !== null && shippingCost !== null ? Number((unitCost + shippingCost).toFixed(2)) : unitCost;

      supplierOptionsBySku[skuKey].push({
        supplierId: sup?._id?.toString() || '',
        supplierName: sup?.name || 'Supplier',
        supplierProductId: sp._id.toString(),
        unitCost,
        shippingCost,
        expectedLandedCost,
        currency: sp.currency || 'USD',
        verificationStatus: sup?.verificationStatus || 'UNVERIFIED',
        reliabilityScore: rel?.operationalReliabilityScore ?? null
      });
    }

    const result = generateDetailedReorderRecommendations(
      items.map((it: any) => ({
        inventoryItemId: it._id.toString(),
        productTitle: it.productId?.title || it.sku,
        sku: it.sku,
        warehouseId: it.warehouseId?._id?.toString() || null,
        warehouseName: it.warehouseId?.name || 'Store Default Ledger',
        availableStock: it.availableQuantity ?? it.sellableQuantity ?? 0,
        reservedStock: it.reservedQuantity ?? 0,
        incomingStock: it.incomingQuantity ?? 0,
        inTransitStock: it.inTransitQuantity ?? 0,
        reorderPoint: it.reorderThreshold ?? 10,
        unitCost: it.unitCost ?? 0,
        currency: it.currency || 'USD',
        hasSalesHistory: hasSalesSet.has(it._id.toString())
      })),
      supplierOptionsBySku
    );

    return sendSuccess(res, result);
  } catch (err: any) {
    return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to generate reorder recommendations', [], 500);
  }
});
