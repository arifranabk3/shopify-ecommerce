import { Router, Response } from 'express';
import { Types } from 'mongoose';
import { 
  ProductResearchModel, 
  SupplierModel, 
  SupplierProductModel, 
  ProductCostAnalysisModel, 
  ProductScoreModel, 
  ProductDecisionModel,
  StoreModel,
  ScoringConfigurationModel
} from '@elvora/database';
import { 
  createProductResearchSchema,
  updateProductResearchSchema,
  createSupplierSchema,
  updateSupplierSchema,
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

    const scoringResult = calculateProductScore({
      marginPercentage: latestCost?.grossMarginPercentage,
      supplierVerificationStatus: supplier?.verificationStatus,
      hasDirectContact: Boolean(supplier?.contactInformation?.email || supplier?.contactInformation?.phone),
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
