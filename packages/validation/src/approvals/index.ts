import { z } from 'zod';
import { RiskLevel } from '@elvora/shared';

export const createApprovalRequestSchema = z.object({
  storeId: z.string().optional(),
  actionType: z.string().min(1),
  resourceType: z.string().min(1),
  resourceId: z.string().optional(),
  payload: z.record(z.unknown()),
  riskLevel: z.nativeEnum(RiskLevel).default(RiskLevel.MEDIUM),
  expiresAt: z.string().datetime().optional()
});

export const reviewApprovalSchema = z.object({
  reason: z.string().optional()
});

export type CreateApprovalRequestInput = z.infer<typeof createApprovalRequestSchema>;
export type ReviewApprovalInput = z.infer<typeof reviewApprovalSchema>;
