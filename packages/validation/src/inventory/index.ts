import { z } from 'zod';
import {
  WarehouseType,
  WarehouseStatus,
  InventoryMovementType,
  validateCurrencyCode
} from '@elvora/shared';

const objectIdRegex = /^[a-f\d]{24}$/i;
const objectIdField = z.string().regex(objectIdRegex, 'Invalid ObjectId format');

const currencySchema = z
  .string()
  .trim()
  .toUpperCase()
  .refine((val) => validateCurrencyCode(val), {
    message: 'Unsupported or invalid ISO 4217 currency code'
  });

export const createWarehouseSchema = z.object({
  code: z.string().trim().min(2).max(40).transform((v) => v.toUpperCase()),
  name: z.string().trim().min(2).max(160),
  country: z.string().trim().min(2).max(3).transform((v) => v.toUpperCase()),
  city: z.string().trim().min(1).max(100),
  address: z.string().trim().max(300).optional(),
  warehouseType: z.nativeEnum(WarehouseType).default(WarehouseType.OWN_WAREHOUSE),
  status: z.nativeEnum(WarehouseStatus).default(WarehouseStatus.ACTIVE),
  capacity: z.number().int().min(0).optional().nullable(),
  managerId: objectIdField.optional().nullable(),
  managerName: z.string().trim().max(120).optional(),
  contactEmail: z.string().trim().email().optional().or(z.literal('')),
  contactPhone: z.string().trim().max(40).optional(),
  storeIds: z.array(objectIdField).optional().default([]),
  isDefault: z.boolean().optional().default(false),
  notes: z.string().trim().max(1000).optional()
});

export const updateWarehouseSchema = z.object({
  name: z.string().trim().min(2).max(160).optional(),
  country: z.string().trim().min(2).max(3).transform((v) => v.toUpperCase()).optional(),
  city: z.string().trim().min(1).max(100).optional(),
  address: z.string().trim().max(300).optional(),
  warehouseType: z.nativeEnum(WarehouseType).optional(),
  status: z.nativeEnum(WarehouseStatus).optional(),
  capacity: z.number().int().min(0).optional().nullable(),
  managerId: objectIdField.optional().nullable(),
  managerName: z.string().trim().max(120).optional(),
  contactEmail: z.string().trim().email().optional().or(z.literal('')),
  contactPhone: z.string().trim().max(40).optional(),
  storeIds: z.array(objectIdField).optional(),
  isDefault: z.boolean().optional(),
  notes: z.string().trim().max(1000).optional()
});

export const createInventoryItemSchema = z.object({
  storeId: objectIdField,
  warehouseId: objectIdField,
  sku: z.string().trim().min(1).max(120),
  productId: objectIdField.optional(),
  productVariantId: z.string().trim().max(120).optional(),
  supplierProductId: objectIdField.optional(),
  reorderThreshold: z.number().int().min(0).default(10),
  unitCost: z.number().min(0).default(0),
  currency: currencySchema.default('USD')
});

export const updateInventoryItemConfigSchema = z.object({
  reorderThreshold: z.number().int().min(0).optional(),
  unitCost: z.number().min(0).optional(),
  currency: currencySchema.optional(),
  markStockVerified: z.boolean().optional(),
  productVariantId: z.string().trim().max(120).optional()
});

export const manualInventoryAdjustmentSchema = z.object({
  inventoryItemId: objectIdField,
  movementKey: z.string().trim().min(3).max(160),
  movementType: z
    .enum([InventoryMovementType.MANUAL_ADJUSTMENT, InventoryMovementType.DAMAGED])
    .default(InventoryMovementType.MANUAL_ADJUSTMENT),
  quantityDelta: z.number().int().refine((v) => v !== 0, {
    message: 'quantityDelta must be non-zero'
  }),
  reason: z.string().trim().min(3).max(1000),
  referenceId: z.string().trim().max(120).optional()
});

export const orderInventoryMovementSchema = z.object({
  inventoryItemId: objectIdField,
  movementKey: z.string().trim().min(3).max(160),
  movementType: z.enum([
    InventoryMovementType.CUSTOMER_ORDER_RESERVED,
    InventoryMovementType.ORDER_FULFILLED,
    InventoryMovementType.ORDER_CANCELLED,
    InventoryMovementType.RETURN_RECEIVED
  ]),
  quantity: z.number().int().min(1),
  referenceId: z.string().trim().min(1).max(120),
  reason: z.string().trim().min(3).max(1000),
  isDamagedReturn: z.boolean().optional().default(false)
});

export const createWarehouseTransferSchema = z.object({
  storeId: objectIdField,
  sourceWarehouseId: objectIdField,
  destinationWarehouseId: objectIdField,
  sku: z.string().trim().min(1).max(120),
  productId: objectIdField.optional(),
  productVariantId: z.string().trim().max(120).optional(),
  quantity: z.number().int().min(1),
  reason: z.string().trim().min(3).max(1000),
  notes: z.string().trim().max(1000).optional(),
  idempotencyKey: z.string().trim().min(3).max(160).optional(),
  submitForApproval: z.boolean().optional().default(true)
});

export const reviewWarehouseTransferSchema = z.object({
  action: z.enum(['APPROVE', 'REJECT']),
  reason: z.string().trim().min(3).max(1000)
});

export const dispatchWarehouseTransferSchema = z.object({
  trackingNumber: z.string().trim().max(160).optional(),
  carrier: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(1000).optional()
});

export const receiveWarehouseTransferSchema = z.object({
  receiptKey: z.string().trim().min(3).max(160),
  acceptedQuantity: z.number().int().min(0),
  damagedQuantity: z.number().int().min(0).default(0),
  missingQuantity: z.number().int().min(0).default(0),
  notes: z.string().trim().max(1000).optional()
});

export const createStockReservationSchema = z.object({
  inventoryItemId: objectIdField,
  orderReference: z.string().trim().min(1).max(120),
  reservationKey: z.string().trim().min(3).max(160),
  quantity: z.number().int().min(1),
  notes: z.string().trim().max(1000).optional(),
  expiresAt: z.string().datetime().optional()
});

export const fulfillStockReservationSchema = z.object({
  fulfillmentKey: z.string().trim().min(3).max(160),
  quantity: z.number().int().min(1).optional(),
  notes: z.string().trim().max(1000).optional()
});

export const releaseOrCancelReservationSchema = z.object({
  actionKey: z.string().trim().min(3).max(160),
  reason: z.string().trim().min(3).max(1000)
});
