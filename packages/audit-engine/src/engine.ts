import { Types } from 'mongoose';
import { AuditLogModel, IAuditLog } from '@elvora/database';
import { ActorType, AuditResult } from '@elvora/shared';

export interface LogActionParams {
  organizationId: string | Types.ObjectId;
  storeId?: string | Types.ObjectId;
  actorType: ActorType;
  actorId?: string | Types.ObjectId;
  action: string;
  resourceType: string;
  resourceId?: string;
  result: AuditResult;
  metadata?: Record<string, unknown>;
  ipAddress?: string;
}

const SENSITIVE_KEYS = [
  'password',
  'passwordhash',
  'secret',
  'token',
  'accesstoken',
  'refreshtoken',
  'credentials',
  'credentialsencrypted',
  'creditcard',
  'cvv',
  'apikey'
];

export function sanitizeMetadata(data: any): any {
  if (!data || typeof data !== 'object') {
    return data;
  }

  if (Array.isArray(data)) {
    return data.map((item) => sanitizeMetadata(item));
  }

  const sanitized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) {
    const normalizedKey = key.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (SENSITIVE_KEYS.some((sensitive) => normalizedKey.includes(sensitive))) {
      sanitized[key] = '[REDACTED]';
    } else if (typeof value === 'object' && value !== null) {
      sanitized[key] = sanitizeMetadata(value);
    } else {
      sanitized[key] = value;
    }
  }
  return sanitized;
}

export class AuditEngine {
  /**
   * Append-only record of a user, system, or AI action.
   * Never logs raw passwords or credentials.
   */
  static async record(params: LogActionParams): Promise<IAuditLog> {
    const sanitizedMetadata = sanitizeMetadata(params.metadata || {});

    const log = new AuditLogModel({
      organizationId: new Types.ObjectId(params.organizationId.toString()),
      storeId: params.storeId ? new Types.ObjectId(params.storeId.toString()) : undefined,
      actorType: params.actorType,
      actorId: params.actorId ? new Types.ObjectId(params.actorId.toString()) : undefined,
      action: params.action,
      resourceType: params.resourceType,
      resourceId: params.resourceId,
      result: params.result,
      metadata: sanitizedMetadata,
      ipAddress: params.ipAddress
    });

    return log.save();
  }
}

export * from './index';
