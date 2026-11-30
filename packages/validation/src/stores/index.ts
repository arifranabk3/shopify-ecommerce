import { z } from 'zod';
import { StorePlatform, StoreStatus } from '@elvora/shared';

export const createStoreSchema = z.object({
  name: z.string().min(2, 'Store name must be at least 2 characters').trim(),
  slug: z.string().min(2).max(50).regex(/^[a-z0-9-]+$/).optional(),
  platform: z.nativeEnum(StorePlatform).default(StorePlatform.SHOPIFY),
  externalStoreId: z.string().optional(),
  domain: z.string().optional(),
  market: z.object({
    countryCode: z.string().length(2).default('US'),
    currency: z.string().length(3).default('USD'),
    language: z.string().length(2).default('en'),
    timezone: z.string().default('UTC')
  }).default({
    countryCode: 'US',
    currency: 'USD',
    language: 'en',
    timezone: 'UTC'
  }),
  settings: z.object({
    approvalRequiredForPublishing: z.boolean().default(true),
    approvalRequiredForFinancialActions: z.boolean().default(true),
    automationMode: z.literal('HYBRID').default('HYBRID'),
    defaultProfitCurrency: z.string().length(3).default('USD')
  }).default({
    approvalRequiredForPublishing: true,
    approvalRequiredForFinancialActions: true,
    automationMode: 'HYBRID',
    defaultProfitCurrency: 'USD'
  })
});

export const updateStoreSchema = z.object({
  name: z.string().min(2).trim().optional(),
  domain: z.string().optional(),
  market: z.object({
    countryCode: z.string().length(2).optional(),
    currency: z.string().length(3).optional(),
    language: z.string().length(2).optional(),
    timezone: z.string().optional()
  }).optional()
});

export const updateStoreStatusSchema = z.object({
  status: z.nativeEnum(StoreStatus)
});

export const updateStoreSettingsSchema = z.object({
  approvalRequiredForPublishing: z.boolean().optional(),
  approvalRequiredForFinancialActions: z.boolean().optional(),
  automationMode: z.literal('HYBRID').optional(),
  defaultProfitCurrency: z.string().length(3).optional()
});

export type CreateStoreInput = z.infer<typeof createStoreSchema>;
export type UpdateStoreInput = z.infer<typeof updateStoreSchema>;
export type UpdateStoreStatusInput = z.infer<typeof updateStoreStatusSchema>;
export type UpdateStoreSettingsInput = z.infer<typeof updateStoreSettingsSchema>;
