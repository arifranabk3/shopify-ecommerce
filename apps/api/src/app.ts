import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { requestIdMiddleware, sendSuccess } from './middleware/response';
import { authRateLimiter, apiRateLimiter } from './middleware/rate-limiter';
import { csrfProtection } from './middleware/csrf';
import { authRouter } from './modules/auth/auth.controller';
import { organizationRouter } from './modules/organizations/organization.controller';
import { storeRouter } from './modules/stores/store.controller';
import { dashboardRouter } from './modules/dashboard/dashboard.controller';
import { approvalRouter } from './modules/approvals/approval.controller';
import { activityRouter } from './modules/activity/activity.controller';
import { healthRouter } from './modules/health/health.controller';
import { productIntelligenceRouter } from './modules/products/product-intelligence.controller';
import { purchaseOrderRouter } from './modules/purchase-orders/purchase-order.controller';
import { inventoryRouter } from './modules/inventory/inventory.controller';
import { openApiSpec } from '@elvora/api-contracts';
import { config } from './config/env';

export function createApp() {
  const app = express();

  if (config.trustProxy) {
    app.set('trust proxy', config.trustProxy);
  }

  // Dynamic CORS configuration supporting local development and Vercel domains
  app.use(cors({
    origin: (origin, callback) => {
      // Allow non-browser requests (tools, curl, mobile, tests)
      if (!origin) return callback(null, true);

      const isAllowed = config.allowedOrigins.some(allowed => {
        if (typeof allowed === 'string') {
          return allowed === origin;
        }
        if (allowed instanceof RegExp) {
          return allowed.test(origin);
        }
        return false;
      });

      if (isAllowed) {
        callback(null, true);
      } else {
        callback(new Error(`Origin ${origin} blocked by strict CORS policy.`));
      }
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-request-id', 'x-organization-id']
  }));

  app.use(express.json());
  app.use(cookieParser());
  app.use(requestIdMiddleware);
  app.use(csrfProtection);

  // Global API rate limit
  app.use('/api', apiRateLimiter);

  // OpenAPI spec endpoint
  app.get('/api/v1/docs', (req, res) => {
    return sendSuccess(res, openApiSpec);
  });

  // Mount API v1 routes with sensitive rate limits
  const apiV1 = express.Router();
  apiV1.use('/auth', authRateLimiter, authRouter);
  apiV1.use('/organizations', organizationRouter);
  apiV1.use('/stores', storeRouter);
  apiV1.use('/dashboard', dashboardRouter);
  apiV1.use('/approvals', approvalRouter);
  apiV1.use('/activity', activityRouter);
  apiV1.use('/health', healthRouter);
  apiV1.use('/product-intelligence', productIntelligenceRouter);
  apiV1.use('/purchase-orders', purchaseOrderRouter);
  apiV1.use('/inventory', inventoryRouter);

  app.use('/api/v1', apiV1);
  // Also support root /api/product-intelligence, /api/purchase-orders, and /api/inventory paths per API contract specifications
  app.use('/api/product-intelligence', productIntelligenceRouter);
  app.use('/api/purchase-orders', purchaseOrderRouter);
  app.use('/api/inventory', inventoryRouter);

  // Error handling middleware for CORS, CSRF, and uncaught exceptions
  app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (err && err.message && err.message.includes('CORS policy')) {
      return res.status(403).json({
        success: false,
        error: {
          code: 'CORS_BLOCKED',
          message: err.message
        },
        meta: {
          timestamp: new Date().toISOString()
        }
      });
    }

    console.error('[API Error]', err);
    return res.status(500).json({
      success: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: err?.message || 'Internal server error'
      },
      meta: {
        timestamp: new Date().toISOString()
      }
    });
  });

  return app;
}
