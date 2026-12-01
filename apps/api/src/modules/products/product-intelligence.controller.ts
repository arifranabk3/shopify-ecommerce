import { Router, Response } from 'express';
import { Types } from 'mongoose';
import { 
  ProductResearchModel, 
  SupplierModel, 
  SupplierProductModel, 
  ProductCostAnalysisModel, 
  ProductScoreModel, 
  ProductDecisionModel,
  SourcingDecisionModel,
  StoreModel,
  ScoringConfigurationModel
} from '@elvora/database';
import { 
  createProductResearchSchema,
  updateProductResearchSchema,
  createSupplierSchema,
  updateSupplierSchema,
  verifySupplierSchema,
  updateSupplierPerformanceSchema,
  createSupplierProductSchema,
  updateSupplierProductSchema,
  createCostAnalysisSchema,
  calculateScoreSchema,
  updateScoringConfigSchema,
  createProductDecisionSchema
} from '@elvora/validation';
import { 
  ActorType, 
  AuditResult, 
  ResearchStatus,
  calculateProductCostAnalysis,
  calculateProductScore,
  calculateSupplierOperationalReliability,
  generateSourcingRecommendations,
  evaluateSupplierRisk,
  SupplierRiskLevel,
  SourcingDecisionStatus,
  validateScoringWeights,
  DEFAULT_SCORING_CONFIG,
  ScoringConfig,
  RiskLevel
} from '@elvora/shared';
import { AuditEngine } from '@elvora/audit-engine';
import { ApprovalEngine } from '@elvora/approval-engine';
import { sendSuccess, sendError } from '../../middleware/response';
import { authMiddleware, tenantMiddleware, AuthenticatedRequest } from '../../middleware/auth';

export const productIntelligenceRouter = Router();

// Enforce authentication on all product intelligence routes
productIntelligenceRouter.use(authMiddleware);

// ============================================================================
// 1. PRODUCT RESEARCH ROUTES
// ============================================================================

/**
 * POST /api/product-intelligence/research
 * Creates a new product research entry
 */
productIntelligenceRouter.post('/research', tenantMiddleware(), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parseResult = createProductResearchSchema.safeParse(req.body);
    if (!parseResult.success) {
      return sendError(res, 'VALIDATION_ERROR', 'Invalid product research data', parseResult.error.errors, 400);
    }

    const { storeId, ...data } = parseResult.data;

    // Verify storeId if provided
    let storeObjectId: Types.ObjectId | undefined = undefined;
    if (storeId) {
      if (!Types.ObjectId.isValid(storeId)) {
        return sendError(res, 'INVALID_STORE_ID', 'Malformed store identifier', [], 400);
      }
      const store = await StoreModel.findOne({
        _id: new Types.ObjectId(storeId),
        organizationId: new Types.ObjectId(req.organizationId!)
      });
      if (!store) {
        return sendError(res, 'NOT_FOUND', 'Target store not found in organization', [], 404);
      }
      storeObjectId = store._id;
    }

    const research = await ProductResearchModel.create({
      ...data,
      organizationId: new Types.ObjectId(req.organizationId!),
      storeId: storeObjectId,
      createdBy: req.user!._id
    });

    await AuditEngine.record({
      organizationId: req.organizationId!,
      storeId: storeObjectId?.toString(),
      actorType: ActorType.USER,
      actorId: req.user!._id.toString(),
      action: 'PRODUCT_RESEARCH_CREATE',
      resourceType: 'ProductResearch',
      resourceId: research._id.toString(),
      result: AuditResult.SUCCESS,
      metadata: { title: research.title, category: research.category }
    });

    return sendSuccess(res, research, undefined, 201);
  } catch (err: any) {
    return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to create product research', [], 500);
  }
});

/**
 * GET /api/product-intelligence/research
 * Lists product research entries with pagination and filters
 */
productIntelligenceRouter.get('/research', tenantMiddleware(), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { 
      storeId, 
      category, 
      status, 
      search, 
      page = '1', 
      limit = '20' 
    } = req.query as Record<string, string>;

    const filter: Record<string, any> = {
      organizationId: new Types.ObjectId(req.organizationId!)
    };

    if (storeId) {
      if (!Types.ObjectId.isValid(storeId)) {
        return sendError(res, 'INVALID_STORE_ID', 'Malformed store identifier', [], 400);
      }
      filter.storeId = new Types.ObjectId(storeId);
    }

    if (category && category !== 'ALL') {
      filter.category = category;
    }

    if (status && status !== 'ALL') {
      filter.researchStatus = status;
    }

    if (search && search.trim()) {
      const searchRegex = new RegExp(search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [
        { title: searchRegex },
        { description: searchRegex },
        { category: searchRegex }
      ];
    }

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
    const skip = (pageNum - 1) * limitNum;

    const [items, total] = await Promise.all([
      ProductResearchModel.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum)
        .populate('storeId', 'name slug market')
        .lean(),
      ProductResearchModel.countDocuments(filter)
    ]);

    return sendSuccess(res, items, {
      total,
      page: pageNum,
      limit: limitNum,
      totalPages: Math.ceil(total / limitNum)
    });
  } catch (err: any) {
    return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to fetch product research', [], 500);
  }
});

/**
 * GET /api/product-intelligence/research/:id
 * Retrieves single product research entry
 */
productIntelligenceRouter.get('/research/:id', tenantMiddleware(), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    if (!Types.ObjectId.isValid(id)) {
      return sendError(res, 'INVALID_ID', 'Malformed research identifier', [], 400);
    }

    const research = await ProductResearchModel.findOne({
      _id: new Types.ObjectId(id),
      organizationId: new Types.ObjectId(req.organizationId!)
    }).populate('storeId', 'name slug market');

    if (!research) {
      return sendError(res, 'NOT_FOUND', 'Product research not found', [], 404);
    }

    return sendSuccess(res, research);
  } catch (err: any) {
    return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to retrieve product research', [], 500);
  }
});

/**
 * PATCH /api/product-intelligence/research/:id
 * Updates product research entry
 */
productIntelligenceRouter.patch('/research/:id', tenantMiddleware(), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    if (!Types.ObjectId.isValid(id)) {
      return sendError(res, 'INVALID_ID', 'Malformed research identifier', [], 400);
    }

    const parseResult = updateProductResearchSchema.safeParse(req.body);
    if (!parseResult.success) {
      return sendError(res, 'VALIDATION_ERROR', 'Invalid update data', parseResult.error.errors, 400);
    }

    const research = await ProductResearchModel.findOne({
      _id: new Types.ObjectId(id),
      organizationId: new Types.ObjectId(req.organizationId!)
    });

    if (!research) {
      return sendError(res, 'NOT_FOUND', 'Product research not found', [], 404);
    }

    Object.assign(research, parseResult.data);
    research.updatedBy = req.user!._id;
    await research.save();

    await AuditEngine.record({
      organizationId: req.organizationId!,
      storeId: research.storeId?.toString(),
      actorType: ActorType.USER,
      actorId: req.user!._id.toString(),
      action: 'PRODUCT_RESEARCH_UPDATE',
      resourceType: 'ProductResearch',
      resourceId: research._id.toString(),
      result: AuditResult.SUCCESS,
      metadata: { updatedFields: Object.keys(parseResult.data) }
    });

    return sendSuccess(res, research);
  } catch (err: any) {
    return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to update product research', [], 500);
  }
});

/**
 * DELETE /api/product-intelligence/research/:id
 * Deletes a product research record (if allowed role)
 */
productIntelligenceRouter.delete('/research/:id', tenantMiddleware(['OWNER', 'ADMIN', 'MANAGER']), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    if (!Types.ObjectId.isValid(id)) {
      return sendError(res, 'INVALID_ID', 'Malformed research identifier', [], 400);
    }

    const research = await ProductResearchModel.findOne({
      _id: new Types.ObjectId(id),
      organizationId: new Types.ObjectId(req.organizationId!)
    });

    if (!research) {
      return sendError(res, 'NOT_FOUND', 'Product research not found', [], 404);
    }

    await ProductResearchModel.deleteOne({ _id: research._id });

    await AuditEngine.record({
      organizationId: req.organizationId!,
      storeId: research.storeId?.toString(),
      actorType: ActorType.USER,
      actorId: req.user!._id.toString(),
      action: 'PRODUCT_RESEARCH_DELETE',
      resourceType: 'ProductResearch',
      resourceId: research._id.toString(),
      result: AuditResult.SUCCESS,
      metadata: { title: research.title }
    });

    return sendSuccess(res, { deleted: true, id: research._id });
  } catch (err: any) {
    return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to delete product research', [], 500);
  }
});

// ============================================================================
// 2. SUPPLIERS ROUTES
// ============================================================================

/**
 * POST /api/product-intelligence/suppliers
 * Adds a new supplier
 */
productIntelligenceRouter.post('/suppliers', tenantMiddleware(), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parseResult = createSupplierSchema.safeParse(req.body);
    if (!parseResult.success) {
      return sendError(res, 'VALIDATION_ERROR', 'Invalid supplier data', parseResult.error.errors, 400);
    }

    const supplier = await SupplierModel.create({
      ...parseResult.data,
      organizationId: new Types.ObjectId(req.organizationId!)
    });

    await AuditEngine.record({
      organizationId: req.organizationId!,
      actorType: ActorType.USER,
      actorId: req.user!._id.toString(),
      action: 'SUPPLIER_CREATE',
      resourceType: 'Supplier',
      resourceId: supplier._id.toString(),
      result: AuditResult.SUCCESS,
      metadata: { name: supplier.name, country: supplier.country }
    });

    return sendSuccess(res, supplier, undefined, 201);
  } catch (err: any) {
    return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to create supplier', [], 500);
  }
});

/**
 * GET /api/product-intelligence/suppliers
 * Lists suppliers with search and verification filters
 */
productIntelligenceRouter.get('/suppliers', tenantMiddleware(), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { 
      country, 
      verificationStatus, 
      search, 
      page = '1', 
      limit = '20' 
    } = req.query as Record<string, string>;

    const filter: Record<string, any> = {
      organizationId: new Types.ObjectId(req.organizationId!)
    };

    if (country && country !== 'ALL') {
      filter.country = country.toUpperCase();
    }

    if (verificationStatus && verificationStatus !== 'ALL') {
      filter.verificationStatus = verificationStatus;
    }

    if (search && search.trim()) {
      const searchRegex = new RegExp(search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [
        { name: searchRegex },
        { 'contactInformation.contactPerson': searchRegex },
        { 'contactInformation.email': searchRegex }
      ];
    }

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
    const skip = (pageNum - 1) * limitNum;

    const [items, total] = await Promise.all([
      SupplierModel.find(filter)
        .sort({ name: 1 })
        .skip(skip)
        .limit(limitNum)
        .lean(),
      SupplierModel.countDocuments(filter)
    ]);

    return sendSuccess(res, items, {
      total,
      page: pageNum,
      limit: limitNum,
      totalPages: Math.ceil(total / limitNum)
    });
  } catch (err: any) {
    return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to fetch suppliers', [], 500);
  }
});

/**
 * GET /api/product-intelligence/suppliers/:id
 * Retrieves single supplier
 */
productIntelligenceRouter.get('/suppliers/:id', tenantMiddleware(), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    if (!Types.ObjectId.isValid(id)) {
      return sendError(res, 'INVALID_ID', 'Malformed supplier identifier', [], 400);
    }

    const supplier = await SupplierModel.findOne({
      _id: new Types.ObjectId(id),
      organizationId: new Types.ObjectId(req.organizationId!)
    });

    if (!supplier) {
      return sendError(res, 'NOT_FOUND', 'Supplier not found', [], 404);
    }

    return sendSuccess(res, supplier);
  } catch (err: any) {
    return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to retrieve supplier', [], 500);
  }
});

/**
 * PATCH /api/product-intelligence/suppliers/:id
 * Updates supplier details
 */
productIntelligenceRouter.patch('/suppliers/:id', tenantMiddleware(), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    if (!Types.ObjectId.isValid(id)) {
      return sendError(res, 'INVALID_ID', 'Malformed supplier identifier', [], 400);
    }

    const parseResult = updateSupplierSchema.safeParse(req.body);
    if (!parseResult.success) {
      return sendError(res, 'VALIDATION_ERROR', 'Invalid supplier update', parseResult.error.errors, 400);
    }

    const supplier = await SupplierModel.findOne({
      _id: new Types.ObjectId(id),
      organizationId: new Types.ObjectId(req.organizationId!)
    });

    if (!supplier) {
      return sendError(res, 'NOT_FOUND', 'Supplier not found', [], 404);
    }

    Object.assign(supplier, parseResult.data);
    await supplier.save();

    await AuditEngine.record({
      organizationId: req.organizationId!,
      actorType: ActorType.USER,
      actorId: req.user!._id.toString(),
      action: 'SUPPLIER_UPDATE',
      resourceType: 'Supplier',
      resourceId: supplier._id.toString(),
      result: AuditResult.SUCCESS,
      metadata: { updatedFields: Object.keys(parseResult.data) }
    });

    return sendSuccess(res, supplier);
  } catch (err: any) {
    return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to update supplier', [], 500);
  }
});

/**
 * POST /api/product-intelligence/suppliers/:id/verify
 * Formally verify or change verification status of a supplier with audited checklist & evidence
 * Only OWNER, ADMIN, MANAGER roles can verify suppliers
 */
productIntelligenceRouter.post('/suppliers/:id/verify', tenantMiddleware(['OWNER', 'ADMIN', 'MANAGER']), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    if (!Types.ObjectId.isValid(id)) {
      return sendError(res, 'INVALID_ID', 'Malformed supplier identifier', [], 400);
    }

    const parseResult = verifySupplierSchema.safeParse(req.body);
    if (!parseResult.success) {
      return sendError(res, 'VALIDATION_ERROR', 'Invalid verification payload', parseResult.error.errors, 400);
    }

    const supplier = await SupplierModel.findOne({
      _id: new Types.ObjectId(id),
      organizationId: new Types.ObjectId(req.organizationId!)
    });

    if (!supplier) {
      return sendError(res, 'NOT_FOUND', 'Supplier not found', [], 404);
    }

    const { status, evidenceSource, verificationNotes, expirationDate, checklist } = parseResult.data;

    // Build checklist with timestamps & verifier attribution
    const structuredChecklist: any = {};
    if (checklist) {
      for (const [key, item] of Object.entries(checklist)) {
        if (item) {
          structuredChecklist[key] = {
            verified: item.verified,
            notes: item.notes,
            verifiedAt: item.verifiedAt ? new Date(item.verifiedAt) : new Date(),
            verifiedBy: req.user!._id
          };
        }
      }
    }

    supplier.verificationStatus = status;
    supplier.verificationEvidence = {
      evidenceSource,
      verificationDate: new Date(),
      verifiedBy: req.user!._id,
      expirationDate: expirationDate ? new Date(expirationDate) : undefined,
      verificationNotes,
      checklist: structuredChecklist
    };

    await supplier.save();

    await AuditEngine.record({
      organizationId: req.organizationId!,
      actorType: ActorType.USER,
      actorId: req.user!._id.toString(),
      action: 'SUPPLIER_VERIFICATION_UPDATE',
      resourceType: 'Supplier',
      resourceId: supplier._id.toString(),
      result: AuditResult.SUCCESS,
      metadata: {
        newStatus: status,
        evidenceSource,
        verifiedBy: req.user!.email
      }
    });

    return sendSuccess(res, supplier);
  } catch (err: any) {
    return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to verify supplier', [], 500);
  }
});

/**
 * POST /api/product-intelligence/suppliers/:id/performance
 * Records actual operational fulfillment metrics for a supplier
 */
productIntelligenceRouter.post('/suppliers/:id/performance', tenantMiddleware(['OWNER', 'ADMIN', 'MANAGER']), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    if (!Types.ObjectId.isValid(id)) {
      return sendError(res, 'INVALID_ID', 'Malformed supplier identifier', [], 400);
    }

    const parseResult = updateSupplierPerformanceSchema.safeParse(req.body);
    if (!parseResult.success) {
      return sendError(res, 'VALIDATION_ERROR', 'Invalid performance payload', parseResult.error.errors, 400);
    }

    const supplier = await SupplierModel.findOne({
      _id: new Types.ObjectId(id),
      organizationId: new Types.ObjectId(req.organizationId!)
    });

    if (!supplier) {
      return sendError(res, 'NOT_FOUND', 'Supplier not found', [], 404);
    }

    const current = supplier.performanceMetrics || {
      ordersPlaced: 0,
      ordersFulfilled: 0,
      onTimeDeliveryRate: null,
      cancellationRate: null,
      refundRate: null,
      qualityComplaints: 0,
      averageFulfillmentTimeDays: null
    };

    supplier.performanceMetrics = {
      ...current,
      ...parseResult.data,
      lastCalculatedAt: new Date()
    };

    await supplier.save();

    await AuditEngine.record({
      organizationId: req.organizationId!,
      actorType: ActorType.USER,
      actorId: req.user!._id.toString(),
      action: 'SUPPLIER_PERFORMANCE_UPDATE',
      resourceType: 'Supplier',
      resourceId: supplier._id.toString(),
      result: AuditResult.SUCCESS,
      metadata: { metrics: parseResult.data }
    });

    return sendSuccess(res, supplier);
  } catch (err: any) {
    return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to update supplier performance', [], 500);
  }
});

/**
 * GET /api/product-intelligence/research/:id/compare-suppliers
 * Compares multiple supplier quotes for a given research product
 */
productIntelligenceRouter.get('/research/:id/compare-suppliers', tenantMiddleware(), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    if (!Types.ObjectId.isValid(id)) {
      return sendError(res, 'INVALID_ID', 'Malformed research identifier', [], 400);
    }

    const research = await ProductResearchModel.findOne({
      _id: new Types.ObjectId(id),
      organizationId: new Types.ObjectId(req.organizationId!)
    });
    if (!research) {
      return sendError(res, 'NOT_FOUND', 'Product research not found', [], 404);
    }

    const supplierProducts = await SupplierProductModel.find({
      researchId: research._id,
      organizationId: new Types.ObjectId(req.organizationId!)
    })
      .populate('supplierId')
      .lean();

    // Latest cost analysis for selling price baseline
    const latestCost = await ProductCostAnalysisModel.findOne({
      researchId: research._id,
      organizationId: new Types.ObjectId(req.organizationId!)
    }).sort({ calculatedAt: -1 });

    const sellingPrice = latestCost?.sellingPrice ?? null;

    // Compare matrix
    const comparison = supplierProducts.map((sp: any) => {
      const sup = sp.supplierId;
      const productCost = sp.productCost;
      const shippingCost = sp.shippingCost;
      const hasCosts = productCost !== null && productCost !== undefined && shippingCost !== null && shippingCost !== undefined;
      const landedCost = hasCosts ? Number((productCost + shippingCost).toFixed(2)) : null;
      const margin = hasCosts && sellingPrice && sellingPrice > 0
        ? Number((((sellingPrice - landedCost!) / sellingPrice) * 100).toFixed(2))
        : null;

      // Check stock staleness (30 days default)
      const stockVerified = sp.stockVerifiedAt ? new Date(sp.stockVerifiedAt) : null;
      const daysSinceStock = stockVerified
        ? Math.floor((Date.now() - stockVerified.getTime()) / (1000 * 60 * 60 * 24))
        : null;
      const isStockStale = daysSinceStock !== null ? daysSinceStock > 30 : true;

      // Phase 2.6: Pure Operational Reliability Evaluation
      const reliabilityEval = calculateSupplierOperationalReliability(sup?.performanceMetrics);

      return {
        supplierProductId: sp._id.toString(),
        supplierId: sup?._id?.toString(),
        supplierName: sup?.name || 'Unknown Supplier',
        country: sup?.country || 'UNKNOWN',
        supplierType: sup?.supplierType || 'DIRECT_FACTORY',
        warehouseLocations: sup?.warehouseLocations || [],
        verificationStatus: sup?.verificationStatus || 'UNVERIFIED',
        verificationEvidence: sup?.verificationEvidence || null,
        operationalReliability: reliabilityEval,
        performanceMetrics: sup?.performanceMetrics || null,
        hasPerformanceData: reliabilityEval.hasEnoughData,
        orderSampleSize: reliabilityEval.sampleSize,
        confidenceLevel: reliabilityEval.confidenceLevel,
        riskFlags: reliabilityEval.riskFlags,
        productCost,
        shippingCost,
        currency: sp.currency,
        landedCost,
        estimatedMarginPercentage: margin,
        stockQuantity: sp.stockQuantity,
        stockVerifiedAt: sp.stockVerifiedAt,
        isStockStale,
        deliveryEstimate: sp.deliveryEstimate,
        missingFields: [
          ...(productCost === null || productCost === undefined ? ['productCost'] : []),
          ...(shippingCost === null || shippingCost === undefined ? ['shippingCost'] : []),
          ...(sp.stockQuantity === null || sp.stockQuantity === undefined ? ['stockQuantity'] : []),
          ...(sp.deliveryEstimate?.maxDays === null || sp.deliveryEstimate?.maxDays === undefined ? ['deliveryEstimate'] : [])
        ]
      };
    });

    // Phase 2.6: Sourcing Recommendation Engine
    const candidateOptions = comparison.map((c: any) => ({
      supplierId: c.supplierId,
      supplierName: c.supplierName,
      verificationStatus: c.verificationStatus,
      warehouseCountry: c.country,
      landedCost: c.landedCost,
      stockQuantity: c.stockQuantity,
      isStockStale: c.isStockStale,
      maxDeliveryDays: c.deliveryEstimate?.maxDays ?? null,
      operationalReliabilityScore: c.operationalReliability?.operationalReliabilityScore ?? null,
      orderSampleSize: c.orderSampleSize,
      confidenceLevel: c.confidenceLevel
    }));

    const sourcingRecommendations = generateSourcingRecommendations(candidateOptions);

    return sendSuccess(res, {
      researchId: research._id.toString(),
      productTitle: research.title,
      sellingPriceBaseline: sellingPrice,
      supplierCount: comparison.length,
      comparison,
      sourcingRecommendations
    });
  } catch (err: any) {
    return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to compare suppliers', [], 500);
  }
});

// ============================================================================
// 3. SUPPLIER PRODUCTS ROUTES
// ============================================================================

/**
 * POST /api/product-intelligence/research/:id/suppliers
 * Links a supplier product to a research record
 */
productIntelligenceRouter.post('/research/:id/suppliers', tenantMiddleware(), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    if (!Types.ObjectId.isValid(id)) {
      return sendError(res, 'INVALID_ID', 'Malformed research identifier', [], 400);
    }

    const parseResult = createSupplierProductSchema.safeParse(req.body);
    if (!parseResult.success) {
      return sendError(res, 'VALIDATION_ERROR', 'Invalid supplier product data', parseResult.error.errors, 400);
    }

    // Verify research exists in organization
    const research = await ProductResearchModel.findOne({
      _id: new Types.ObjectId(id),
      organizationId: new Types.ObjectId(req.organizationId!)
    });
    if (!research) {
      return sendError(res, 'NOT_FOUND', 'Product research not found', [], 404);
    }

    // Verify supplier exists in organization
    const { supplierId, ...data } = parseResult.data;
    if (!Types.ObjectId.isValid(supplierId)) {
      return sendError(res, 'INVALID_SUPPLIER_ID', 'Malformed supplier identifier', [], 400);
    }
    const supplier = await SupplierModel.findOne({
      _id: new Types.ObjectId(supplierId),
      organizationId: new Types.ObjectId(req.organizationId!)
    });
    if (!supplier) {
      return sendError(res, 'NOT_FOUND', 'Supplier not found in organization', [], 404);
    }

    const supplierProduct = await SupplierProductModel.create({
      ...data,
      organizationId: new Types.ObjectId(req.organizationId!),
      storeId: research.storeId,
      researchId: research._id,
      supplierId: supplier._id,
      costVerifiedAt: data.productCost !== null && data.productCost !== undefined ? new Date() : null,
      stockVerifiedAt: data.stockQuantity !== null && data.stockQuantity !== undefined ? new Date() : null
    });

    await AuditEngine.record({
      organizationId: req.organizationId!,
      storeId: research.storeId?.toString(),
      actorType: ActorType.USER,
      actorId: req.user!._id.toString(),
      action: 'SUPPLIER_PRODUCT_LINK',
      resourceType: 'SupplierProduct',
      resourceId: supplierProduct._id.toString(),
      result: AuditResult.SUCCESS,
      metadata: { 
        researchId: research._id.toString(), 
        supplierId: supplier._id.toString(),
        currency: supplierProduct.currency
      }
    });

    return sendSuccess(res, supplierProduct, undefined, 201);
  } catch (err: any) {
    return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to link supplier product', [], 500);
  }
});

/**
 * GET /api/product-intelligence/research/:id/suppliers
 * Lists all supplier products linked to a research record
 */
productIntelligenceRouter.get('/research/:id/suppliers', tenantMiddleware(), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    if (!Types.ObjectId.isValid(id)) {
      return sendError(res, 'INVALID_ID', 'Malformed research identifier', [], 400);
    }

    const research = await ProductResearchModel.findOne({
      _id: new Types.ObjectId(id),
      organizationId: new Types.ObjectId(req.organizationId!)
    });
    if (!research) {
      return sendError(res, 'NOT_FOUND', 'Product research not found', [], 404);
    }

    const items = await SupplierProductModel.find({
      researchId: research._id,
      organizationId: new Types.ObjectId(req.organizationId!)
    })
      .populate('supplierId', 'name country website verificationStatus contactInformation')
      .sort({ createdAt: -1 })
      .lean();

    return sendSuccess(res, items);
  } catch (err: any) {
    return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to fetch supplier products', [], 500);
  }
});

/**
 * PATCH /api/product-intelligence/supplier-products/:id
 * Updates a supplier product record
 */
productIntelligenceRouter.patch('/supplier-products/:id', tenantMiddleware(), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    if (!Types.ObjectId.isValid(id)) {
      return sendError(res, 'INVALID_ID', 'Malformed supplier product identifier', [], 400);
    }

    const parseResult = updateSupplierProductSchema.safeParse(req.body);
    if (!parseResult.success) {
      return sendError(res, 'VALIDATION_ERROR', 'Invalid update data', parseResult.error.errors, 400);
    }

    const supplierProduct = await SupplierProductModel.findOne({
      _id: new Types.ObjectId(id),
      organizationId: new Types.ObjectId(req.organizationId!)
    });

    if (!supplierProduct) {
      return sendError(res, 'NOT_FOUND', 'Supplier product not found', [], 404);
    }

    if (parseResult.data.productCost !== undefined) {
      supplierProduct.costVerifiedAt = parseResult.data.productCost !== null ? new Date() : null;
    }
    if (parseResult.data.stockQuantity !== undefined) {
      supplierProduct.stockVerifiedAt = parseResult.data.stockQuantity !== null ? new Date() : null;
    }

    Object.assign(supplierProduct, parseResult.data);
    await supplierProduct.save();

    await AuditEngine.record({
      organizationId: req.organizationId!,
      storeId: supplierProduct.storeId?.toString(),
      actorType: ActorType.USER,
      actorId: req.user!._id.toString(),
      action: 'SUPPLIER_PRODUCT_UPDATE',
      resourceType: 'SupplierProduct',
      resourceId: supplierProduct._id.toString(),
      result: AuditResult.SUCCESS,
      metadata: { updatedFields: Object.keys(parseResult.data) }
    });

    return sendSuccess(res, supplierProduct);
  } catch (err: any) {
    return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to update supplier product', [], 500);
  }
});

// ============================================================================
// 4. COST ANALYSIS ROUTES
// ============================================================================

/**
 * POST /api/product-intelligence/research/:id/cost-analysis
 * Calculates and persists landed cost and margin analysis
 */
productIntelligenceRouter.post('/research/:id/cost-analysis', tenantMiddleware(), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    if (!Types.ObjectId.isValid(id)) {
      return sendError(res, 'INVALID_ID', 'Malformed research identifier', [], 400);
    }

    const parseResult = createCostAnalysisSchema.safeParse(req.body);
    if (!parseResult.success) {
      return sendError(res, 'VALIDATION_ERROR', 'Invalid cost analysis inputs', parseResult.error.errors, 400);
    }

    const research = await ProductResearchModel.findOne({
      _id: new Types.ObjectId(id),
      organizationId: new Types.ObjectId(req.organizationId!)
    });
    if (!research) {
      return sendError(res, 'NOT_FOUND', 'Product research not found', [], 404);
    }

    const data = parseResult.data;
    let productCost = data.productCost;
    let shippingCost = data.shippingCost;
    let supplierCurrency = data.currency;
    let shippingCurrency = data.currency;
    let supplierProductObjectId: Types.ObjectId | undefined = undefined;

    // If supplierProductId was provided, fetch and populate missing inputs
    if (data.supplierProductId) {
      if (!Types.ObjectId.isValid(data.supplierProductId)) {
        return sendError(res, 'INVALID_SUPPLIER_PRODUCT_ID', 'Malformed supplier product identifier', [], 400);
      }
      const sp = await SupplierProductModel.findOne({
        _id: new Types.ObjectId(data.supplierProductId),
        researchId: research._id,
        organizationId: new Types.ObjectId(req.organizationId!)
      });
      if (!sp) {
        return sendError(res, 'NOT_FOUND', 'Referenced supplier product not found for this research', [], 404);
      }
      supplierProductObjectId = sp._id;
      if (productCost === undefined || productCost === null) {
        productCost = sp.productCost;
      }
      if (shippingCost === undefined || shippingCost === null) {
        shippingCost = sp.shippingCost;
      }
      supplierCurrency = sp.currency || data.currency;
      shippingCurrency = sp.shippingCurrency || sp.currency || data.currency;
    }

    let calculation;
    try {
      calculation = calculateProductCostAnalysis({
        sellingPrice: data.sellingPrice,
        productCost,
        shippingCost,
        currency: data.currency,
        supplierCurrency,
        shippingCurrency,
        exchangeRates: data.exchangeRates,
        additionalCosts: data.additionalCosts
      });
    } catch (calcError: any) {
      return sendError(res, 'CURRENCY_MISMATCH', calcError.message, [], 400);
    }

    if (!calculation.canCalculate) {
      return sendError(res, 'INSUFFICIENT_COST_DATA', 'Cannot calculate landed cost: Missing required costs', calculation.missingFields, 400);
    }

    const record = await ProductCostAnalysisModel.create({
      organizationId: new Types.ObjectId(req.organizationId!),
      storeId: research.storeId,
      researchId: research._id,
      supplierProductId: supplierProductObjectId,
      sellingPrice: data.sellingPrice,
      productCost: calculation.convertedCosts?.productCostBase ?? productCost!,
      shippingCost: calculation.convertedCosts?.shippingCostBase ?? shippingCost!,
      additionalCosts: data.additionalCosts,
      totalLandedCost: calculation.totalLandedCost,
      grossProfit: calculation.grossProfit,
      grossMarginPercentage: calculation.grossMarginPercentage,
      currency: data.currency,
      calculatedAt: new Date()
    });

    await AuditEngine.record({
      organizationId: req.organizationId!,
      storeId: research.storeId?.toString(),
      actorType: ActorType.USER,
      actorId: req.user!._id.toString(),
      action: 'PRODUCT_COST_ANALYSIS_CALCULATE',
      resourceType: 'ProductCostAnalysis',
      resourceId: record._id.toString(),
      result: AuditResult.SUCCESS,
      metadata: { 
        totalLandedCost: record.totalLandedCost, 
        grossProfit: record.grossProfit,
        grossMarginPercentage: record.grossMarginPercentage 
      }
    });

    return sendSuccess(res, {
      ...record.toObject(),
      breakEvenRoas: calculation.breakEvenRoas
    }, undefined, 201);
  } catch (err: any) {
    return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to compute cost analysis', [], 500);
  }
});

/**
 * GET /api/product-intelligence/research/:id/cost-analysis
 * Retrieves historical cost analyses for a research item
 */
productIntelligenceRouter.get('/research/:id/cost-analysis', tenantMiddleware(), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    if (!Types.ObjectId.isValid(id)) {
      return sendError(res, 'INVALID_ID', 'Malformed research identifier', [], 400);
    }

    const research = await ProductResearchModel.findOne({
      _id: new Types.ObjectId(id),
      organizationId: new Types.ObjectId(req.organizationId!)
    });
    if (!research) {
      return sendError(res, 'NOT_FOUND', 'Product research not found', [], 404);
    }

    const items = await ProductCostAnalysisModel.find({
      researchId: research._id,
      organizationId: new Types.ObjectId(req.organizationId!)
    })
      .sort({ calculatedAt: -1 })
      .populate('supplierProductId')
      .lean();

    return sendSuccess(res, items);
  } catch (err: any) {
    return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to retrieve cost analysis history', [], 500);
  }
});

// ============================================================================
// 5. PRODUCT SCORES & CONFIGURATION ROUTES
// ============================================================================

/**
 * Helper to fetch persistent scoring configuration for an organization
 */
async function getOrganizationScoringConfig(organizationId: string): Promise<ScoringConfig> {
  const doc = await ScoringConfigurationModel.findOne({
    organizationId: new Types.ObjectId(organizationId)
  }).sort({ createdAt: -1 });

  if (!doc) {
    return DEFAULT_SCORING_CONFIG;
  }

  return {
    version: doc.version,
    weights: doc.weights,
    thresholds: doc.thresholds,
    stockStalenessDaysThreshold: doc.stockStalenessDaysThreshold
  };
}

/**
 * GET /api/product-intelligence/scoring-config
 * Retrieves the organization's active scoring configuration
 */
productIntelligenceRouter.get('/scoring-config', tenantMiddleware(), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const config = await getOrganizationScoringConfig(req.organizationId!);
    return sendSuccess(res, config);
  } catch (err: any) {
    return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to fetch scoring configuration', [], 500);
  }
});

/**
 * PUT /api/product-intelligence/scoring-config
 * Updates the organization's scoring configuration (Weights and Thresholds)
 */
productIntelligenceRouter.put('/scoring-config', tenantMiddleware(['OWNER', 'ADMIN', 'MANAGER']), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parseResult = updateScoringConfigSchema.safeParse(req.body);
    if (!parseResult.success) {
      return sendError(res, 'VALIDATION_ERROR', 'Invalid scoring configuration', parseResult.error.errors, 400);
    }

    const currentConfig = await getOrganizationScoringConfig(req.organizationId!);
    const newWeights = parseResult.data.weights 
      ? { ...currentConfig.weights, ...parseResult.data.weights }
      : currentConfig.weights;

    try {
      validateScoringWeights(newWeights);
    } catch (weightErr: any) {
      return sendError(res, 'INVALID_SCORING_CONFIG', weightErr.message, [], 400);
    }

    const updatedConfig: ScoringConfig = {
      version: `v2.${Date.now()}`,
      weights: newWeights,
      thresholds: parseResult.data.thresholds 
        ? { ...currentConfig.thresholds, ...parseResult.data.thresholds }
        : currentConfig.thresholds,
      stockStalenessDaysThreshold: parseResult.data.stockStalenessDaysThreshold ?? currentConfig.stockStalenessDaysThreshold
    };

    // Persist configuration in database for complete persistence across server restarts
    await ScoringConfigurationModel.create({
      organizationId: new Types.ObjectId(req.organizationId!),
      version: updatedConfig.version,
      weights: updatedConfig.weights,
      thresholds: updatedConfig.thresholds,
      stockStalenessDaysThreshold: updatedConfig.stockStalenessDaysThreshold,
      createdBy: req.user!._id
    });

    await AuditEngine.record({
      organizationId: req.organizationId!,
      actorType: ActorType.USER,
      actorId: req.user!._id.toString(),
      action: 'SCORING_CONFIG_UPDATE',
      resourceType: 'ScoringConfig',
      resourceId: updatedConfig.version,
      result: AuditResult.SUCCESS,
      metadata: { newWeights: updatedConfig.weights, newThresholds: updatedConfig.thresholds }
    });

    return sendSuccess(res, updatedConfig);
  } catch (err: any) {
    return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to update scoring configuration', [], 500);
  }
});

/**
 * POST /api/product-intelligence/research/:id/score
 * Evaluates and records deterministic multi-factor product score
 */
productIntelligenceRouter.post('/research/:id/score', tenantMiddleware(), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    if (!Types.ObjectId.isValid(id)) {
      return sendError(res, 'INVALID_ID', 'Malformed research identifier', [], 400);
    }

    const parseResult = calculateScoreSchema.safeParse(req.body);
    if (!parseResult.success) {
      return sendError(res, 'VALIDATION_ERROR', 'Invalid scoring parameters', parseResult.error.errors, 400);
    }

    const research = await ProductResearchModel.findOne({
      _id: new Types.ObjectId(id),
      organizationId: new Types.ObjectId(req.organizationId!)
    });
    if (!research) {
      return sendError(res, 'NOT_FOUND', 'Product research not found', [], 404);
    }

    // 1. Fetch latest cost analysis for margin percentage
    const latestCost = await ProductCostAnalysisModel.findOne({
      researchId: research._id,
      organizationId: new Types.ObjectId(req.organizationId!)
    }).sort({ calculatedAt: -1 });

    // 2. Fetch linked supplier product if specified or latest available
    let supplierProduct;
    if (parseResult.data.supplierProductId) {
      if (!Types.ObjectId.isValid(parseResult.data.supplierProductId)) {
        return sendError(res, 'INVALID_SUPPLIER_PRODUCT_ID', 'Malformed supplier product identifier', [], 400);
      }
      supplierProduct = await SupplierProductModel.findOne({
        _id: new Types.ObjectId(parseResult.data.supplierProductId),
        researchId: research._id,
        organizationId: new Types.ObjectId(req.organizationId!)
      }).populate('supplierId');

      if (!supplierProduct) {
        return sendError(res, 'NOT_FOUND', 'Referenced supplier product not found in this organization or research record', [], 404);
      }
    } else {
      supplierProduct = await SupplierProductModel.findOne({
        researchId: research._id,
        organizationId: new Types.ObjectId(req.organizationId!)
      }).sort({ createdAt: -1 }).populate('supplierId');
    }

    const supplier = supplierProduct?.supplierId as any;

    // Resolve active scoring config or per-request override
    let scoringConfig = await getOrganizationScoringConfig(req.organizationId!);
    if (parseResult.data.customWeights || parseResult.data.customThresholds) {
      const weights = parseResult.data.customWeights 
        ? { ...scoringConfig.weights, ...parseResult.data.customWeights }
        : scoringConfig.weights;
      validateScoringWeights(weights);

      scoringConfig = {
        version: `${scoringConfig.version}-custom`,
        weights,
        thresholds: parseResult.data.customThresholds 
          ? { ...scoringConfig.thresholds, ...parseResult.data.customThresholds }
          : scoringConfig.thresholds,
        stockStalenessDaysThreshold: scoringConfig.stockStalenessDaysThreshold
      };
    }

    // Phase 2.6: Evaluate operational reliability of linked supplier
    const supplierReliabilityEval = calculateSupplierOperationalReliability(supplier?.performanceMetrics);

    const scoringResult = calculateProductScore({
      marginPercentage: latestCost?.grossMarginPercentage,
      supplierVerificationStatus: supplier?.verificationStatus,
      hasDirectContact: Boolean(supplier?.contactInformation?.email || supplier?.contactInformation?.phone),
      supplierHistoryOrderCount: supplierReliabilityEval.sampleSize,
      supplierOperationalReliabilityScore: supplierReliabilityEval.operationalReliabilityScore,
      supplierReliabilityEvidence: supplierReliabilityEval.hasEnoughData ? supplierReliabilityEval.explanation : undefined,
      deliveryMaxDays: supplierProduct?.deliveryEstimate?.maxDays,
      stockQuantity: supplierProduct?.stockQuantity,
      stockVerifiedAt: supplierProduct?.stockVerifiedAt,
      productDifferentiation: typeof parseResult.data.productDifferentiation === 'object' 
        ? parseResult.data.productDifferentiation 
        : { score: parseResult.data.productDifferentiation ?? parseResult.data.differentiation },
      marketDemand: typeof parseResult.data.marketDemand === 'object'
        ? parseResult.data.marketDemand
        : { score: parseResult.data.marketDemand },
      competition: typeof parseResult.data.competition === 'object'
        ? parseResult.data.competition
        : { score: parseResult.data.competition ?? parseResult.data.competitionLevel },
      // Backward compatibility fields
      differentiation: parseResult.data.differentiation,
      competitionLevel: parseResult.data.competitionLevel
    }, scoringConfig);

    const scoreDoc = await ProductScoreModel.create({
      organizationId: new Types.ObjectId(req.organizationId!),
      storeId: research.storeId,
      researchId: research._id,
      scoringVersion: scoringResult.scoringVersion,
      score: scoringResult.score,
      totalPossibleScore: scoringResult.totalPossibleScore,
      evidenceCoverage: scoringResult.evidenceCoverage,
      decisionCategory: scoringResult.decisionCategory,
      factorScores: scoringResult.factorScores,
      factorDetails: scoringResult.factorDetails,
      evidence: scoringResult.evidence,
      confidenceLevel: scoringResult.confidenceLevel,
      missingInformation: scoringResult.missingInformation,
      scoringConfiguration: scoringConfig,
      calculatedAt: new Date()
    });

    await AuditEngine.record({
      organizationId: req.organizationId!,
      storeId: research.storeId?.toString(),
      actorType: ActorType.USER,
      actorId: req.user!._id.toString(),
      action: 'PRODUCT_SCORE_EVALUATE',
      resourceType: 'ProductScore',
      resourceId: scoreDoc._id.toString(),
      result: AuditResult.SUCCESS,
      metadata: { 
        score: scoreDoc.score, 
        decisionCategory: scoreDoc.decisionCategory,
        evidenceCoverage: scoreDoc.evidenceCoverage,
        missingCount: scoreDoc.missingInformation.length 
      }
    });

    return sendSuccess(res, scoreDoc, undefined, 201);
  } catch (err: any) {
    return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to score product', [], 500);
  }
});

/**
 * GET /api/product-intelligence/research/:id/score
 * Retrieves the latest score and score history for a research item
 */
productIntelligenceRouter.get('/research/:id/score', tenantMiddleware(), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    if (!Types.ObjectId.isValid(id)) {
      return sendError(res, 'INVALID_ID', 'Malformed research identifier', [], 400);
    }

    const research = await ProductResearchModel.findOne({
      _id: new Types.ObjectId(id),
      organizationId: new Types.ObjectId(req.organizationId!)
    });
    if (!research) {
      return sendError(res, 'NOT_FOUND', 'Product research not found', [], 404);
    }

    const scores = await ProductScoreModel.find({
      researchId: research._id,
      organizationId: new Types.ObjectId(req.organizationId!)
    })
      .sort({ calculatedAt: -1 })
      .lean();

    const latest = scores.length > 0 ? scores[0] : null;

    return sendSuccess(res, {
      latest,
      history: scores
    });
  } catch (err: any) {
    return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to retrieve product score', [], 500);
  }
});

/**
 * GET /api/product-intelligence/research/:id/score/explain
 * Retrieves an in-depth breakdown and explanation of all individual factor scores
 */
productIntelligenceRouter.get('/research/:id/score/explain', tenantMiddleware(), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    if (!Types.ObjectId.isValid(id)) {
      return sendError(res, 'INVALID_ID', 'Malformed research identifier', [], 400);
    }

    const scoreDoc = await ProductScoreModel.findOne({
      researchId: new Types.ObjectId(id),
      organizationId: new Types.ObjectId(req.organizationId!)
    }).sort({ calculatedAt: -1 }).lean() as any;

    if (!scoreDoc) {
      return sendError(res, 'NOT_FOUND', 'No score record found for this product research', [], 404);
    }

    return sendSuccess(res, {
      scoreId: scoreDoc._id,
      researchId: scoreDoc.researchId,
      scoringVersion: scoreDoc.scoringVersion,
      availableEvidenceScore: scoreDoc.score,
      evidenceCoverage: scoreDoc.evidenceCoverage,
      decisionCategory: scoreDoc.decisionCategory,
      calculatedAt: scoreDoc.calculatedAt,
      missingFactors: scoreDoc.missingInformation,
      factorDetails: scoreDoc.factorDetails || {},
      explanation: {
        methodology: 'Configurable evidence-weighted 7-factor evaluation model.',
        disclaimer: 'Scores and decision categories are decision-support heuristics and do not guarantee commercial success or profitability.',
        evidenceCoverageMeaning: `${scoreDoc.evidenceCoverage}% of the 100-point evaluation criteria is backed by verified data.`,
        recommendationThresholdMet: scoreDoc.decisionCategory !== 'INCOMPLETE'
      }
    });
  } catch (err: any) {
    return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to explain score', [], 500);
  }
});

// ============================================================================
// 6. PRODUCT DECISIONS ROUTES
// ============================================================================

/**
 * POST /api/product-intelligence/research/:id/decision
 * Records a decision (Approve for catalog, Reject, Sourcing needed)
 */
productIntelligenceRouter.post('/research/:id/decision', tenantMiddleware(), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    if (!Types.ObjectId.isValid(id)) {
      return sendError(res, 'INVALID_ID', 'Malformed research identifier', [], 400);
    }

    const parseResult = createProductDecisionSchema.safeParse(req.body);
    if (!parseResult.success) {
      return sendError(res, 'VALIDATION_ERROR', 'Invalid decision data', parseResult.error.errors, 400);
    }

    const research = await ProductResearchModel.findOne({
      _id: new Types.ObjectId(id),
      organizationId: new Types.ObjectId(req.organizationId!)
    });
    if (!research) {
      return sendError(res, 'NOT_FOUND', 'Product research not found', [], 404);
    }

    const { decision, reason, requestApproval } = parseResult.data;

    let approvalRequestId: Types.ObjectId | undefined = undefined;

    // If decision requires formal human approval or user requested approval
    if (requestApproval || decision === 'APPROVED_FOR_CATALOG') {
      const approvalReq = await ApprovalEngine.createRequest({
        organizationId: req.organizationId!,
        storeId: research.storeId?.toString(),
        requestedBy: req.user!._id.toString(),
        actionType: 'PRODUCT_PUBLISH',
        resourceType: 'ProductResearch',
        resourceId: research._id.toString(),
        riskLevel: RiskLevel.MEDIUM,
        payload: {
          researchId: research._id.toString(),
          title: research.title,
          category: research.category,
          decision,
          reason
        }
      });
      approvalRequestId = approvalReq._id;

      // Update research status to PENDING_APPROVAL
      research.researchStatus = ResearchStatus.PENDING_APPROVAL;
      await research.save();
    } else if (decision === 'REJECTED') {
      research.researchStatus = ResearchStatus.REJECTED;
      await research.save();
    }

    const decisionRecord = await ProductDecisionModel.create({
      organizationId: new Types.ObjectId(req.organizationId!),
      storeId: research.storeId,
      researchId: research._id,
      decision,
      reason,
      decidedBy: req.user!._id,
      approvalRequestId
    });

    await AuditEngine.record({
      organizationId: req.organizationId!,
      storeId: research.storeId?.toString(),
      actorType: ActorType.USER,
      actorId: req.user!._id.toString(),
      action: 'PRODUCT_DECISION_RECORD',
      resourceType: 'ProductDecision',
      resourceId: decisionRecord._id.toString(),
      result: AuditResult.SUCCESS,
      metadata: { 
        decision, 
        reason,
        hasApprovalRequest: Boolean(approvalRequestId) 
      }
    });

    return sendSuccess(res, decisionRecord, undefined, 201);
  } catch (err: any) {
    return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to record decision', [], 500);
  }
});

/**
 * GET /api/product-intelligence/research/:id/decision
 * Retrieves decision history for a product research item
 */
productIntelligenceRouter.get('/research/:id/decision', tenantMiddleware(), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    if (!Types.ObjectId.isValid(id)) {
      return sendError(res, 'INVALID_ID', 'Malformed research identifier', [], 400);
    }

    const research = await ProductResearchModel.findOne({
      _id: new Types.ObjectId(id),
      organizationId: new Types.ObjectId(req.organizationId!)
    });
    if (!research) {
      return sendError(res, 'NOT_FOUND', 'Product research not found', [], 404);
    }

    const decisions = await ProductDecisionModel.find({
      researchId: research._id,
      organizationId: new Types.ObjectId(req.organizationId!)
    })
      .sort({ createdAt: -1 })
      .populate('decidedBy', 'name email')
      .populate('approvalRequestId', 'status riskLevel approvedBy approvedAt')
      .lean();

    return sendSuccess(res, decisions);
  } catch (err: any) {
    return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to retrieve decision history', [], 500);
  }
});

// ============================================================================
// 9. PHASE 2.7: SOURCING DECISIONS & SUPPLIER RISK APIS
// ============================================================================

/**
 * GET /api/product-intelligence/suppliers/:id/risk-profile
 * Evaluates the 10-category risk profile for a supplier
 */
productIntelligenceRouter.get('/suppliers/:id/risk-profile', tenantMiddleware(), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    if (!Types.ObjectId.isValid(id)) {
      return sendError(res, 'INVALID_ID', 'Malformed supplier identifier', [], 400);
    }

    const supplier = await SupplierModel.findOne({
      _id: new Types.ObjectId(id),
      organizationId: new Types.ObjectId(req.organizationId!)
    });
    if (!supplier) {
      return sendError(res, 'NOT_FOUND', 'Supplier not found', [], 404);
    }

    // Find linked supplier products to extract inventory, cost, and lead times
    const linkedProducts = await SupplierProductModel.find({
      supplierId: supplier._id,
      organizationId: new Types.ObjectId(req.organizationId!)
    }).lean();

    const primaryProduct = linkedProducts[0];
    const reliability = calculateSupplierOperationalReliability(supplier.performanceMetrics);

    const riskProfile = evaluateSupplierRisk({
      supplierId: supplier._id.toString(),
      supplierName: supplier.name,
      verificationStatus: supplier.verificationStatus,
      verificationDate: supplier.verificationEvidence?.verificationDate ? new Date(supplier.verificationEvidence.verificationDate).toISOString() : null,
      stockQuantity: primaryProduct?.stockQuantity ?? null,
      stockVerifiedAt: primaryProduct?.stockVerifiedAt ? new Date(primaryProduct.stockVerifiedAt).toISOString() : null,
      isStockStale: primaryProduct?.stockVerifiedAt 
        ? Math.floor((Date.now() - new Date(primaryProduct.stockVerifiedAt).getTime()) / (24 * 60 * 60 * 1000)) > 30 
        : false,
      deliveryEstimateDays: primaryProduct?.deliveryEstimate?.maxDays ?? null,
      productCost: primaryProduct?.productCost ?? null,
      shippingCost: primaryProduct?.shippingCost ?? null,
      landedCost: primaryProduct?.productCost && primaryProduct?.shippingCost 
        ? primaryProduct.productCost + primaryProduct.shippingCost 
        : null,
      currency: primaryProduct?.currency ?? 'USD',
      targetMarketCurrency: 'USD',
      operationalMetrics: supplier.performanceMetrics,
      reliabilityEvaluation: reliability
    });

    return sendSuccess(res, riskProfile);
  } catch (err: any) {
    return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to evaluate supplier risk profile', [], 500);
  }
});

/**
 * POST /api/product-intelligence/research/:id/sourcing-decision
 * Creates a formal Sourcing Decision draft or submits for human review
 */
productIntelligenceRouter.post('/research/:id/sourcing-decision', tenantMiddleware(), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    if (!Types.ObjectId.isValid(id)) {
      return sendError(res, 'INVALID_ID', 'Malformed research identifier', [], 400);
    }

    const { 
      supplierProductId, 
      decisionReason, 
      submitForApproval 
    } = req.body;

    if (!supplierProductId || !Types.ObjectId.isValid(supplierProductId)) {
      return sendError(res, 'VALIDATION_ERROR', 'A valid supplierProductId is required', [], 400);
    }
    if (!decisionReason || typeof decisionReason !== 'string' || decisionReason.trim().length < 3) {
      return sendError(res, 'VALIDATION_ERROR', 'A clear decisionReason (min 3 chars) is required', [], 400);
    }

    const research = await ProductResearchModel.findOne({
      _id: new Types.ObjectId(id),
      organizationId: new Types.ObjectId(req.organizationId!)
    });
    if (!research) {
      return sendError(res, 'NOT_FOUND', 'Product research not found', [], 404);
    }

    // Verify supplier product belongs to this organization and matches research
    const supplierProduct = await SupplierProductModel.findOne({
      _id: new Types.ObjectId(supplierProductId),
      organizationId: new Types.ObjectId(req.organizationId!),
      researchId: research._id
    });
    if (!supplierProduct) {
      return sendError(res, 'NOT_FOUND', 'Supplier quote does not exist or is not linked to this product research', [], 404);
    }

    // Fetch supplier entity
    const supplier = await SupplierModel.findOne({
      _id: supplierProduct.supplierId,
      organizationId: new Types.ObjectId(req.organizationId!)
    });
    if (!supplier) {
      return sendError(res, 'NOT_FOUND', 'Supplier not found', [], 404);
    }

    // Compute economics snapshot
    const sellingPrice = research.targetSellingPrice || (supplierProduct.productCost ? supplierProduct.productCost * 2.5 : 50);
    const productCost = supplierProduct.productCost ?? 0;
    const shippingCost = supplierProduct.shippingCost ?? 0;
    const landedCost = productCost + shippingCost;
    const expectedGrossMargin = sellingPrice > 0 
      ? Number((((sellingPrice - landedCost) / sellingPrice) * 100).toFixed(2))
      : 0;

    // Operational reliability snapshot
    const reliability = calculateSupplierOperationalReliability(supplier.performanceMetrics);

    // 10-category risk assessment snapshot
    const isStockStale = supplierProduct.stockVerifiedAt 
      ? Math.floor((Date.now() - new Date(supplierProduct.stockVerifiedAt).getTime()) / (24 * 60 * 60 * 1000)) > 30 
      : false;

    const riskProfile = evaluateSupplierRisk({
      supplierId: supplier._id.toString(),
      supplierName: supplier.name,
      verificationStatus: supplier.verificationStatus,
      verificationDate: supplier.verificationEvidence?.verificationDate ? new Date(supplier.verificationEvidence.verificationDate).toISOString() : null,
      stockQuantity: supplierProduct.stockQuantity ?? null,
      stockVerifiedAt: supplierProduct.stockVerifiedAt ? new Date(supplierProduct.stockVerifiedAt).toISOString() : null,
      isStockStale,
      deliveryEstimateDays: supplierProduct.deliveryEstimate?.maxDays ?? null,
      productCost: supplierProduct.productCost ?? null,
      shippingCost: supplierProduct.shippingCost ?? null,
      landedCost: landedCost > 0 ? landedCost : null,
      currency: supplierProduct.currency ?? 'USD',
      targetMarketCurrency: 'USD',
      operationalMetrics: supplier.performanceMetrics,
      reliabilityEvaluation: reliability
    });

    let status = SourcingDecisionStatus.DRAFT;
    let approvalRequestId: Types.ObjectId | undefined = undefined;

    // STEP 4: If submitting for review, trigger human Approval Request
    if (submitForApproval) {
      status = SourcingDecisionStatus.UNDER_REVIEW;
      const approvalRisk = riskProfile.overallRiskLevel === SupplierRiskLevel.HIGH 
        ? RiskLevel.HIGH 
        : riskProfile.overallRiskLevel === SupplierRiskLevel.MEDIUM 
          ? RiskLevel.MEDIUM 
          : RiskLevel.LOW;

      const approval = await ApprovalEngine.createRequest({
        organizationId: req.organizationId!,
        storeId: research.storeId?.toString(),
        actionType: 'SOURCING_DECISION_APPROVE',
        resourceType: 'SourcingDecision',
        resourceId: research._id.toString(),
        riskLevel: approvalRisk,
        payload: {
          researchId: research._id.toString(),
          productTitle: research.title,
          supplierId: supplier._id.toString(),
          supplierName: supplier.name,
          landedCost,
          sellingPrice,
          expectedGrossMargin,
          overallRiskLevel: riskProfile.overallRiskLevel,
          decisionReason: decisionReason.trim()
        },
        requestedBy: req.user!._id.toString()
      });

      approvalRequestId = new Types.ObjectId(approval._id);
    }

    const sourcingDecision = await SourcingDecisionModel.create({
      organizationId: new Types.ObjectId(req.organizationId!),
      storeId: research.storeId,
      researchId: research._id,
      selectedSupplierId: supplier._id,
      selectedSupplierProductId: supplierProduct._id,
      supplierName: supplier.name,
      status,
      sellingPrice,
      productCost,
      shippingCost,
      landedCost,
      currency: supplierProduct.currency || 'USD',
      expectedGrossMargin,
      supplierReliabilityScore: reliability.operationalReliabilityScore,
      supplierReliabilityConfidence: reliability.confidenceLevel,
      supplierSampleSize: reliability.sampleSize,
      riskAssessmentSnapshot: riskProfile,
      overallRiskLevel: riskProfile.overallRiskLevel,
      decisionReason: decisionReason.trim(),
      decidedBy: req.user!._id,
      approvalRequestId,
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) // 30 day decision validity
    });

    await AuditEngine.record({
      organizationId: req.organizationId!,
      storeId: research.storeId?.toString(),
      actorType: ActorType.USER,
      actorId: req.user!._id.toString(),
      action: submitForApproval ? 'SOURCING_DECISION_SUBMIT' : 'SOURCING_DECISION_CREATE',
      resourceType: 'SourcingDecision',
      resourceId: sourcingDecision._id.toString(),
      result: AuditResult.SUCCESS,
      metadata: {
        researchId: research._id.toString(),
        supplierId: supplier._id.toString(),
        supplierName: supplier.name,
        status,
        overallRiskLevel: riskProfile.overallRiskLevel,
        hasApprovalRequest: Boolean(approvalRequestId)
      }
    });

    return sendSuccess(res, sourcingDecision, undefined, 201);
  } catch (err: any) {
    return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to create sourcing decision', [], 500);
  }
});

/**
 * GET /api/product-intelligence/research/:id/sourcing-decision
 * Retrieves historical sourcing decisions for a research candidate
 */
productIntelligenceRouter.get('/research/:id/sourcing-decision', tenantMiddleware(), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    if (!Types.ObjectId.isValid(id)) {
      return sendError(res, 'INVALID_ID', 'Malformed research identifier', [], 400);
    }

    const research = await ProductResearchModel.findOne({
      _id: new Types.ObjectId(id),
      organizationId: new Types.ObjectId(req.organizationId!)
    });
    if (!research) {
      return sendError(res, 'NOT_FOUND', 'Product research not found', [], 404);
    }

    const decisions = await SourcingDecisionModel.find({
      researchId: research._id,
      organizationId: new Types.ObjectId(req.organizationId!)
    })
      .sort({ createdAt: -1 })
      .populate('decidedBy', 'name email')
      .populate('reviewedBy', 'name email')
      .populate('approvalRequestId', 'status riskLevel approvedBy approvedAt')
      .lean();

    return sendSuccess(res, decisions);
  } catch (err: any) {
    return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to list sourcing decisions', [], 500);
  }
});

/**
 * POST /api/product-intelligence/sourcing-decisions/:decisionId/review
 * Approves or Rejects a sourcing decision under human governance
 */
productIntelligenceRouter.post('/sourcing-decisions/:decisionId/review', tenantMiddleware(), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { decisionId } = req.params;
    if (!Types.ObjectId.isValid(decisionId)) {
      return sendError(res, 'INVALID_ID', 'Malformed sourcing decision identifier', [], 400);
    }

    const { action, notes } = req.body;
    if (!action || !['APPROVE', 'REJECT'].includes(action)) {
      return sendError(res, 'VALIDATION_ERROR', 'Action must be either APPROVE or REJECT', [], 400);
    }

    const decision = await SourcingDecisionModel.findOne({
      _id: new Types.ObjectId(decisionId),
      organizationId: new Types.ObjectId(req.organizationId!)
    });
    if (!decision) {
      return sendError(res, 'NOT_FOUND', 'Sourcing decision not found', [], 404);
    }

    // Role check: Only OWNER or ADMIN can review sourcing decisions
    const userRole = req.membership?.role;
    if (userRole !== 'OWNER' && userRole !== 'ADMIN') {
      return sendError(res, 'FORBIDDEN', 'Only Organization Owners and Admins can approve or reject sourcing decisions', [], 403);
    }

    if (decision.status === SourcingDecisionStatus.APPROVED || decision.status === SourcingDecisionStatus.REJECTED) {
      return sendError(res, 'INVALID_STATE', `Sourcing decision is already ${decision.status}`, [], 400);
    }

    const newStatus = action === 'APPROVE' ? SourcingDecisionStatus.APPROVED : SourcingDecisionStatus.REJECTED;
    decision.status = newStatus;
    decision.reviewedBy = req.user!._id;
    decision.reviewedAt = new Date();
    decision.reviewNotes = notes || (action === 'APPROVE' ? 'Approved by procurement management' : 'Rejected by procurement management');

    // If an approval request is linked, advance it
    if (decision.approvalRequestId) {
      try {
        if (action === 'APPROVE') {
          await ApprovalEngine.approve(decision.approvalRequestId.toString(), req.user!._id.toString(), userRole);
        } else {
          await ApprovalEngine.reject(decision.approvalRequestId.toString(), req.user!._id.toString(), userRole);
        }
      } catch (err: any) {
        // Log non-fatal error if approval engine already resolved
        console.warn('Approval request sync note:', err.message);
      }
    }

    await decision.save();

    await AuditEngine.record({
      organizationId: req.organizationId!,
      storeId: decision.storeId?.toString(),
      actorType: ActorType.USER,
      actorId: req.user!._id.toString(),
      action: action === 'APPROVE' ? 'SOURCING_DECISION_APPROVE' : 'SOURCING_DECISION_REJECT',
      resourceType: 'SourcingDecision',
      resourceId: decision._id.toString(),
      result: AuditResult.SUCCESS,
      metadata: {
        decisionId: decision._id.toString(),
        newStatus,
        notes: decision.reviewNotes
      }
    });

    return sendSuccess(res, decision);
  } catch (err: any) {
    return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to review sourcing decision', [], 500);
  }
});

/**
 * GET /api/product-intelligence/sourcing-decisions
 * Lists all organization-scoped sourcing decisions (supports ?status=APPROVED)
 */
productIntelligenceRouter.get('/sourcing-decisions', tenantMiddleware(), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const query: any = { organizationId: new Types.ObjectId(req.organizationId!) };
    if (req.query.status) {
      query.status = req.query.status;
    }
    if (req.query.supplierId && Types.ObjectId.isValid(req.query.supplierId as string)) {
      query.selectedSupplierId = new Types.ObjectId(req.query.supplierId as string);
    }

    const decisions = await SourcingDecisionModel.find(query)
      .sort({ createdAt: -1 })
      .limit(100)
      .populate('researchId', 'title category')
      .populate('selectedSupplierId', 'name country verificationStatus')
      .populate('selectedSupplierProductId', 'supplierSku productCost shippingCost currency variantInformation')
      .lean();

    return sendSuccess(res, decisions);
  } catch (err: any) {
    return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to list sourcing decisions', [], 500);
  }
});

/**
 * GET /api/product-intelligence/supplier-products
 * Lists all organization-scoped supplier products (supports ?supplierId=)
 */
productIntelligenceRouter.get('/supplier-products', tenantMiddleware(), async (req: AuthenticatedRequest, res: Response) => {
  try {
    const query: any = { organizationId: new Types.ObjectId(req.organizationId!) };
    if (req.query.supplierId && Types.ObjectId.isValid(req.query.supplierId as string)) {
      query.supplierId = new Types.ObjectId(req.query.supplierId as string);
    }

    const items = await SupplierProductModel.find(query)
      .sort({ createdAt: -1 })
      .limit(200)
      .populate('supplierId', 'name country verificationStatus')
      .populate('researchId', 'title category')
      .lean();

    return sendSuccess(res, items);
  } catch (err: any) {
    return sendError(res, 'INTERNAL_ERROR', err?.message || 'Failed to list supplier products', [], 500);
  }
});

