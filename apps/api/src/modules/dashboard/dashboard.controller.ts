import { Router } from 'express';
import { 
  StoreModel, 
  ApprovalRequestModel, 
  AuditLogModel, 
  JobModel, 
  StoreIntegrationModel,
  ProductResearchModel,
  ProductScoreModel
} from '@elvora/database';
import { ApprovalStatus, JobStatus, IntegrationStatus, ScoreDecisionCategory } from '@elvora/shared';
import { sendSuccess } from '../../middleware/response';
import { authMiddleware, tenantMiddleware, AuthenticatedRequest } from '../../middleware/auth';
import mongoose from 'mongoose';

export const dashboardRouter = Router();

dashboardRouter.use(authMiddleware);

// GET /dashboard/overview
dashboardRouter.get('/overview', tenantMiddleware(), async (req: AuthenticatedRequest, res) => {
  const orgId = req.organizationId;

  const [
    totalStores,
    activeStores,
    pendingApprovals,
    activeIntegrations,
    queuedJobs,
    totalResearchedProducts,
    strongCandidates,
    reviewRequired,
    incompleteResearch,
    recentScores
  ] = await Promise.all([
    StoreModel.countDocuments({ organizationId: orgId }),
    StoreModel.countDocuments({ organizationId: orgId, status: 'ACTIVE' }),
    ApprovalRequestModel.countDocuments({ organizationId: orgId, status: ApprovalStatus.PENDING }),
    StoreIntegrationModel.countDocuments({ organizationId: orgId, status: IntegrationStatus.CONNECTED }),
    JobModel.countDocuments({ organizationId: orgId, status: JobStatus.QUEUED }),
    ProductResearchModel.countDocuments({ organizationId: orgId }),
    ProductScoreModel.countDocuments({ organizationId: orgId, decisionCategory: ScoreDecisionCategory.STRONG_CANDIDATE }),
    ProductScoreModel.countDocuments({ organizationId: orgId, decisionCategory: ScoreDecisionCategory.REVIEW_REQUIRED }),
    ProductScoreModel.countDocuments({ organizationId: orgId, decisionCategory: ScoreDecisionCategory.INCOMPLETE }),
    ProductScoreModel.find({ organizationId: orgId }).select('confidenceLevel evidenceCoverage score').limit(50)
  ]);

  const avgEvidenceCoverage = recentScores.length > 0
    ? Math.round(recentScores.reduce((acc: number, curr: any) => acc + (curr.confidenceLevel || curr.evidenceCoverage || 0), 0) / recentScores.length)
    : 0;

  return sendSuccess(res, {
    metrics: {
      stores: {
        total: totalStores,
        active: activeStores
      },
      approvals: {
        pending: pendingApprovals
      },
      integrations: {
        connected: activeIntegrations
      },
      jobs: {
        queued: queuedJobs
      },
      productIntelligence: {
        totalResearched: totalResearchedProducts,
        strongCandidates,
        reviewRequired,
        incomplete: incompleteResearch,
        averageEvidenceCoverage: avgEvidenceCoverage
      },
      // Financials are 0 / unavailable until live store sync exists (Per Specification)
      financials: {
        revenueMinor: 0,
        currency: 'USD',
        status: 'INTEGRATIONS_PENDING'
      }
    }
  });
});

// GET /dashboard/store-summary
dashboardRouter.get('/store-summary', tenantMiddleware(), async (req: AuthenticatedRequest, res) => {
  const stores = await StoreModel.find({ organizationId: req.organizationId });
  
  const summaries = await Promise.all(
    stores.map(async (store: any) => {
      const pendingApprovals = await ApprovalRequestModel.countDocuments({
        storeId: store._id,
        status: ApprovalStatus.PENDING
      });

      const integration = await StoreIntegrationModel.findOne({
        storeId: store._id
      }).select('provider status lastSyncAt');

      return {
        id: store._id.toString(),
        name: store.name,
        platform: store.platform,
        status: store.status,
        market: store.market,
        pendingApprovals,
        integration: integration ? {
          provider: integration.provider,
          status: integration.status,
          lastSyncAt: integration.lastSyncAt
        } : null
      };
    })
  );

  return sendSuccess(res, summaries);
});

// GET /dashboard/recent-activity
dashboardRouter.get('/recent-activity', tenantMiddleware(), async (req: AuthenticatedRequest, res) => {
  const logs = await AuditLogModel.find({
    organizationId: req.organizationId
  })
    .sort({ createdAt: -1 })
    .limit(10)
    .populate('actorId', 'name email');

  return sendSuccess(res, logs.map((l: any) => ({
    id: l._id.toString(),
    action: l.action,
    actorType: l.actorType,
    actor: l.actorId ? { name: l.actorId.name, email: l.actorId.email } : null,
    resourceType: l.resourceType,
    resourceId: l.resourceId,
    result: l.result,
    createdAt: l.createdAt
  })));
});

// GET /dashboard/system-health
dashboardRouter.get('/system-health', tenantMiddleware(), async (req: AuthenticatedRequest, res) => {
  const isDbConnected = mongoose.connection.readyState === 1;

  // Check recent worker activity (jobs processed in the last 15 minutes)
  const fifteenMinutesAgo = new Date(Date.now() - 15 * 60 * 1000);
  const recentJobsCount = await JobModel.countDocuments({
    updatedAt: { $gte: fifteenMinutesAgo }
  });

  return sendSuccess(res, {
    database: {
      status: isDbConnected ? 'HEALTHY' : 'DOWN'
    },
    api: {
      status: 'HEALTHY',
      uptime: process.uptime()
    },
    worker: {
      status: 'OPERATIONAL',
      recentJobsCount
    }
  });
});
