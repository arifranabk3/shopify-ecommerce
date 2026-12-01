import { z } from 'zod';
import { FulfillmentEventType, validateCurrencyCode } from '@elvora/shared';

const currencySchema = z
  .string()
  .trim()
  .toUpperCase()
  .refine((val) => validateCurrencyCode(val), {
    message: 'Invalid or unsupported ISO 4217 currency code (e.g. USD, EUR, GBP)'
  });

const additionalCostsSchema = z
  .object({
    packaging: z.number().min(0).optional(),
    dutyTariff: z.number().min(0).optional(),
    insurance: z.number().min(0).optional(),
    inspection: z.number().min(0).optional(),
    other: z.number().min(0).optional()
  })
  .optional();

const selectedVariantSchema = z
  .object({
    color: z.string().trim().max(100).optional(),
    size: z.string().trim().max(100).optional(),
    material: z.string().trim().max(100).optional(),
    label: z.string().trim().max(200).optional(),
    specifications: z.record(z.any()).optional()
  })
  .optional();

export const createPurchaseOrderSchema = z.object({
  storeId: z.string().min(1, 'Store ID is required'),
  supplierId: z.string().min(1, 'Supplier ID is required'),
  supplierProductId: z.string().min(1, 'Supplier Product ID is required'),
  sourcingDecisionId: z.string().optional(),
  sku: z.string().trim().min(1, 'SKU is required').max(120),
  selectedVariant: selectedVariantSchema,
  quantity: z.number().int('Quantity must be an integer').min(1, 'Quantity must be at least 1'),
  unitCost: z.number().min(0, 'Unit cost cannot be negative'),
  shippingCost: z.number().min(0, 'Shipping cost cannot be negative').default(0),
  additionalCosts: additionalCostsSchema,
  currency: currencySchema.default('USD'),
  expectedDeliveryDate: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).optional(),
  supplierReferenceNumber: z.string().trim().max(120).optional(),
  idempotencyKey: z.string().trim().min(3).max(160).optional(),
  notes: z.string().trim().max(2000).optional()
});

export const updatePurchaseOrderSchema = z.object({
  sku: z.string().trim().min(1).max(120).optional(),
  selectedVariant: selectedVariantSchema,
  quantity: z.number().int().min(1).optional(),
  unitCost: z.number().min(0).optional(),
  shippingCost: z.number().min(0).optional(),
  additionalCosts: additionalCostsSchema,
  currency: currencySchema.optional(),
  expectedDeliveryDate: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).nullable().optional(),
  supplierReferenceNumber: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(2000).optional(),
  editReason: z.string().trim().min(3).max(500).optional()
});

export const requestPurchaseOrderApprovalSchema = z.object({
  reason: z.string().trim().min(3, 'Approval request reason must be at least 3 characters').max(1000).optional()
});

export const reviewPurchaseOrderSchema = z.object({
  action: z.enum(['APPROVE', 'REJECT']),
  reason: z.string().trim().min(3, 'Approval/rejection reason must be at least 3 characters').max(1000)
});

export const submitPurchaseOrderSchema = z.object({
  supplierReferenceNumber: z.string().trim().min(1, 'Supplier reference number is required for external submission').max(120),
  submissionChannel: z.enum(['EMAIL', 'SUPPLIER_PORTAL', 'EDI', 'MANUAL_OFFLINE']).default('MANUAL_OFFLINE'),
  confirmationNote: z.string().trim().max(1000).optional(),
  idempotencyKey: z.string().trim().min(3).max(160).optional()
});

export const cancelPurchaseOrderSchema = z.object({
  reason: z.string().trim().min(3, 'Cancellation reason is required').max(1000),
  isRefunded: z.boolean().default(false)
});

export const recordFulfillmentEventSchema = z.object({
  eventKey: z.string().trim().min(3, 'Unique eventKey is required to prevent duplicate tracking events').max(160),
  eventType: z.nativeEnum(FulfillmentEventType),
  trackingNumber: z.string().trim().max(160).optional(),
  shippingCarrier: z.string().trim().max(120).optional(),
  quantityFulfilled: z.number().int().min(0).optional(),
  actualDeliveryDate: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).optional(),
  estimatedDeliveryDate: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).optional(),
  notes: z.string().trim().max(2000).optional(),
  occurredAt: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).optional()
});

export const recordInventoryReceiptSchema = z.object({
  receiptKey: z.string().trim().min(3, 'Unique receiptKey is required to prevent duplicate inventory receipts').max(160),
  fulfillmentEventId: z.string().optional(),
  acceptedQuantity: z.number().int().min(0, 'Accepted quantity cannot be negative'),
  damagedQuantity: z.number().int().min(0, 'Damaged quantity cannot be negative').default(0),
  missingQuantity: z.number().int().min(0, 'Missing quantity cannot be negative').default(0),
  warehouseId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid warehouseId').optional(),
  warehouseLocation: z.string().trim().max(200).optional(),
  inspectionNotes: z.string().trim().max(2000).optional(),
  receivedAt: z.string().datetime().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).optional()
});
