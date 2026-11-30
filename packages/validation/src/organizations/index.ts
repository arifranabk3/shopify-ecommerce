import { z } from 'zod';

export const createOrganizationSchema = z.object({
  name: z.string().min(2, 'Organization name must be at least 2 characters').trim(),
  slug: z.string().min(2).max(50).regex(/^[a-z0-9-]+$/, 'Slug must only contain lowercase letters, numbers, and hyphens').optional(),
  settings: z.object({
    timezone: z.string().default('UTC'),
    defaultCurrency: z.string().length(3).default('USD'),
    defaultLanguage: z.string().length(2).default('en')
  }).optional()
});

export const updateOrganizationSchema = z.object({
  name: z.string().min(2).trim().optional(),
  settings: z.object({
    timezone: z.string().optional(),
    defaultCurrency: z.string().length(3).optional(),
    defaultLanguage: z.string().length(2).optional()
  }).optional()
});

export type CreateOrganizationInput = z.infer<typeof createOrganizationSchema>;
export type UpdateOrganizationInput = z.infer<typeof updateOrganizationSchema>;
