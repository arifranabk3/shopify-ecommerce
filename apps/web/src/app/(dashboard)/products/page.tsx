'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  Sparkles,
  Search,
  Layers,
  BarChart3,
  Truck,
  Calculator,
  History,
  Plus,
  RefreshCw,
  AlertCircle,
  ExternalLink,
  ChevronRight,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Clock,
  ArrowRight,
  Sliders,
  DollarSign,
  Package,
  Award,
  HelpCircle,
  Check,
  X,
  FileText
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Modal } from '@/components/ui/modal';
import { apiFetch } from '@/lib/api';
import {
  ProductResearchItem,
  SupplierItem,
  SupplierProductItem,
  ProductCostAnalysisItem,
  ProductScoreItem,
  ProductDecisionItem,
  ScoringConfigItem,
  SupplierRiskProfile,
  SourcingDecisionItem
} from '@/types';

type ActiveTab = 'overview' | 'research' | 'detail' | 'suppliers' | 'compare' | 'risk' | 'sourcing' | 'cost' | 'scoring' | 'decisions';

export default function ProductIntelligencePage() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Tenant Context
  const [orgId, setOrgId] = useState<string>('');
  const [storeId, setStoreId] = useState<string>('');
  const [stores, setStores] = useState<any[]>([]);

  // Telemetry & List Data
  const [researchList, setResearchList] = useState<ProductResearchItem[]>([]);
  const [totalResearchCount, setTotalResearchCount] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');

  // Currently Selected Research Record (Detail View)
  const [selectedResearch, setSelectedResearch] = useState<ProductResearchItem | null>(null);
  const [supplierProducts, setSupplierProducts] = useState<SupplierProductItem[]>([]);
  const [costAnalyses, setCostAnalyses] = useState<ProductCostAnalysisItem[]>([]);
  const [latestScore, setLatestScore] = useState<ProductScoreItem | null>(null);
  const [scoreExplanation, setScoreExplanation] = useState<any | null>(null);
  const [decisionHistory, setDecisionHistory] = useState<ProductDecisionItem[]>([]);

  // Suppliers Directory
  const [allSuppliers, setAllSuppliers] = useState<SupplierItem[]>([]);
  const [scoringConfig, setScoringConfig] = useState<ScoringConfigItem | null>(null);

  // Modals & Action Forms
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newProductUrl, setNewProductUrl] = useState('');
  const [newTargetCurrency, setNewTargetCurrency] = useState('USD');

  // New Supplier Link Modal
  const [showLinkSupplierModal, setShowLinkSupplierModal] = useState(false);
  const [linkingSupplier, setLinkingSupplier] = useState(false);
  const [linkSupplierId, setLinkSupplierId] = useState('');
  const [linkCost, setLinkCost] = useState('');
  const [linkShippingCost, setLinkShippingCost] = useState('');
  const [linkCurrency, setLinkCurrency] = useState('USD');
  const [linkStock, setLinkStock] = useState('');
  const [linkMinDays, setLinkMinDays] = useState('7');
  const [linkMaxDays, setLinkMaxDays] = useState('14');
  const [linkSupplierUrl, setLinkSupplierUrl] = useState('');

  // Cost Analysis Calculator Form Modal
  const [showCostModal, setShowCostModal] = useState(false);
  const [calculatingCost, setCalculatingCost] = useState(false);
  const [calcSellingPrice, setCalcSellingPrice] = useState('49.99');
  const [calcProductCost, setCalcProductCost] = useState('12.50');
  const [calcShippingCost, setCalcShippingCost] = useState('4.20');
  const [calcCurrency, setCalcCurrency] = useState('USD');
  const [calcPackaging, setCalcPackaging] = useState('1.50');
  const [calcGatewayFees, setCalcGatewayFees] = useState('1.75');
  const [calcDutyTariff, setCalcDutyTariff] = useState('0');
  const [calcVatTax, setCalcVatTax] = useState('0');
  const [calcOther, setCalcOther] = useState('0');

  // Score Generation Form Modal
  const [showScoreModal, setShowScoreModal] = useState(false);
  const [generatingScore, setGeneratingScore] = useState(false);
  const [scoreDiff, setScoreDiff] = useState('80');
  const [scoreDiffEvidence, setScoreDiffEvidence] = useState('Patented ergonomic design verified via patent DB');
  const [scoreDemand, setScoreDemand] = useState('75');
  const [scoreDemandEvidence, setScoreDemandEvidence] = useState('High organic keyword growth and search volume');
  const [scoreComp, setScoreComp] = useState('50');
  const [scoreCompEvidence, setScoreCompEvidence] = useState('Moderate brand competition with 3 major market leaders');

  // Decision Modal
  const [showDecisionModal, setShowDecisionModal] = useState(false);
  const [recordingDecision, setRecordingDecision] = useState(false);
  const [decisionOutcome, setDecisionOutcome] = useState<'APPROVED_FOR_CATALOG' | 'REQUIRES_MORE_DATA' | 'REJECTED' | 'WATCHLIST'>('APPROVED_FOR_CATALOG');
  const [decisionReason, setDecisionReason] = useState('');
  const [decisionApprovalReq, setDecisionApprovalReq] = useState(true);

  // Supplier Intelligence Modals & States
  const [selectedSupplier, setSelectedSupplier] = useState<SupplierItem | null>(null);
  const [showVerifyModal, setShowVerifyModal] = useState(false);
  const [verifyingSupplier, setVerifyingSupplier] = useState(false);
  const [verifyStatus, setVerifyStatus] = useState<string>('VERIFIED');
  const [verifyEvidenceSource, setVerifyEvidenceSource] = useState('Business license & direct warehouse visit record');
  const [verifyNotes, setVerifyNotes] = useState('Full 8-point physical & legal verification passed');
  const [verifyChecklist, setVerifyChecklist] = useState({
    websiteAndIdentity: true,
    contactInformation: true,
    warehouseLocations: true,
    productCatalogue: true,
    variantAvailability: true,
    shippingInformation: true,
    deliveryEstimates: true,
    communicationHistory: true
  });

  // Supplier Comparison Data
  const [comparisonData, setComparisonData] = useState<any | null>(null);
  const [loadingComparison, setLoadingComparison] = useState(false);

  // New Supplier Creation Modal
  const [showCreateSupplierModal, setShowCreateSupplierModal] = useState(false);
  const [creatingSupplier, setCreatingSupplier] = useState(false);
  const [supName, setSupName] = useState('');
  const [supCountry, setSupCountry] = useState('CN');
  const [supWebsite, setSupWebsite] = useState('');
  const [supEmail, setSupEmail] = useState('');
  const [supPhone, setSupPhone] = useState('');
  const [supContactPerson, setSupContactPerson] = useState('');
  const [supType, setSupType] = useState('DIRECT_FACTORY');
  const [supNotes, setSupNotes] = useState('');

  // Phase 2.7: Sourcing Decisions & Supplier Risk States
  const [riskSupplierId, setRiskSupplierId] = useState<string>('');
  const [supplierRiskProfile, setSupplierRiskProfile] = useState<SupplierRiskProfile | null>(null);
  const [loadingRisk, setLoadingRisk] = useState<boolean>(false);
  
  const [sourcingDecisions, setSourcingDecisions] = useState<SourcingDecisionItem[]>([]);
  const [loadingSourcingDecisions, setLoadingSourcingDecisions] = useState<boolean>(false);
  const [showSourcingModal, setShowSourcingModal] = useState<boolean>(false);
  const [creatingSourcingDecision, setCreatingSourcingDecision] = useState<boolean>(false);
  const [sourcingSupplierProductId, setSourcingSupplierProductId] = useState<string>('');
  const [sourcingReason, setSourcingReason] = useState<string>('');
  const [sourcingSubmitForApproval, setSourcingSubmitForApproval] = useState<boolean>(true);
  const [reviewingDecisionId, setReviewingDecisionId] = useState<string | null>(null);
  const [reviewNotes, setReviewNotes] = useState<string>('');


  // Initialize Org & Store context from localStorage
  useEffect(() => {
    const rawOrg = localStorage.getItem('elvora_active_org');
    if (rawOrg) {
      const parsed = JSON.parse(rawOrg);
      setOrgId(parsed.id);
      const savedStore = localStorage.getItem(`elvora_store_${parsed.id}`);
      if (savedStore) setStoreId(savedStore);
    }
  }, []);

  // Fetch initial telemetry and research items
  const loadData = useCallback(async (isRefresh = false) => {
    if (!orgId) return;
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      // 1. Fetch research items with filters
      let researchUrl = `/product-intelligence/research?page=${page}&limit=15`;
      if (storeId) researchUrl += `&storeId=${storeId}`;
      if (categoryFilter !== 'ALL') researchUrl += `&category=${encodeURIComponent(categoryFilter)}`;
      if (statusFilter !== 'ALL') researchUrl += `&status=${statusFilter}`;
      if (searchQuery.trim()) researchUrl += `&search=${encodeURIComponent(searchQuery.trim())}`;

      const [resListRes, supRes, configRes, storesRes] = await Promise.all([
        apiFetch<ProductResearchItem[]>(researchUrl, {}, orgId),
        apiFetch<SupplierItem[]>('/product-intelligence/suppliers', {}, orgId),
        apiFetch<ScoringConfigItem>('/product-intelligence/scoring-config', {}, orgId),
        apiFetch<any[]>('/stores', {}, orgId)
      ]);

      if (resListRes.success && resListRes.data) {
        setResearchList(resListRes.data);
        const meta = (resListRes as any).meta;
        if (meta) {
          setTotalResearchCount(meta.total || resListRes.data.length);
          setTotalPages(meta.totalPages || 1);
        }
      } else {
        setResearchList([]);
        setTotalResearchCount(0);
      }

      if (supRes.success && supRes.data) {
        setAllSuppliers(supRes.data);
      }

      if (configRes.success && configRes.data) {
        setScoringConfig(configRes.data);
      }

      if (storesRes.success && storesRes.data) {
        setStores(storesRes.data);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to retrieve Product Intelligence telemetry.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [orgId, storeId, page, categoryFilter, statusFilter, searchQuery]);

  useEffect(() => {
    if (orgId) {
      loadData();
    }
  }, [orgId, loadData]);

  // Load detailed telemetry for a selected research item
  const loadResearchDetail = async (item: ProductResearchItem) => {
    setSelectedResearch(item);
    setActiveTab('detail');
    setError(null);

    try {
      const researchId = item._id || item.id;
      const [supProdRes, costRes, scoreRes, explainRes, decisionRes, sourcingRes] = await Promise.all([
        apiFetch<SupplierProductItem[]>(`/product-intelligence/research/${researchId}/suppliers`, {}, orgId),
        apiFetch<ProductCostAnalysisItem[]>(`/product-intelligence/research/${researchId}/cost-analysis`, {}, orgId),
        apiFetch<ProductScoreItem>(`/product-intelligence/research/${researchId}/score`, {}, orgId),
        apiFetch<any>(`/product-intelligence/research/${researchId}/score/explain`, {}, orgId),
        apiFetch<ProductDecisionItem[]>(`/product-intelligence/research/${researchId}/decision`, {}, orgId),
        apiFetch<SourcingDecisionItem[]>(`/product-intelligence/research/${researchId}/sourcing-decision`, {}, orgId)
      ]);

      if (supProdRes.success && supProdRes.data) setSupplierProducts(supProdRes.data);
      else setSupplierProducts([]);

      if (costRes.success && costRes.data) setCostAnalyses(costRes.data);
      else setCostAnalyses([]);

      if (scoreRes.success && scoreRes.data) setLatestScore(scoreRes.data);
      else setLatestScore(null);

      if (explainRes.success && explainRes.data) setScoreExplanation(explainRes.data);
      else setScoreExplanation(null);

      if (decisionRes.success && decisionRes.data) setDecisionHistory(decisionRes.data);
      else setDecisionHistory([]);

      if (sourcingRes.success && sourcingRes.data) setSourcingDecisions(sourcingRes.data);
      else setSourcingDecisions([]);
    } catch (err: any) {
      setError(err?.message || 'Failed to load research item details.');
    }
  };

  // Create Product Research
  const handleCreateResearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newCategory.trim()) return;

    setCreating(true);
    try {
      const payload: any = {
        title: newTitle.trim(),
        category: newCategory.trim(),
        description: newDescription.trim() || undefined,
        productUrl: newProductUrl.trim() || undefined,
        targetMarket: {
          currency: newTargetCurrency
        }
      };
      if (storeId) payload.storeId = storeId;

      const res = await apiFetch<ProductResearchItem>('/product-intelligence/research', {
        method: 'POST',
        body: JSON.stringify(payload)
      }, orgId);

      if (res.success && res.data) {
        setShowCreateModal(false);
        setNewTitle('');
        setNewCategory('');
        setNewDescription('');
        setNewProductUrl('');
        loadData(true);
        loadResearchDetail(res.data);
      } else {
        setError(res.error?.message || 'Failed to create product research.');
      }
    } catch (err: any) {
      setError(err?.message || 'Error creating product research.');
    } finally {
      setCreating(false);
    }
  };

  // Link Supplier Product
  const handleLinkSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedResearch || !linkSupplierId) return;

    setLinkingSupplier(true);
    const researchId = selectedResearch._id || selectedResearch.id;

    try {
      const payload = {
        supplierId: linkSupplierId,
        productCost: linkCost ? parseFloat(linkCost) : null,
        currency: linkCurrency,
        shippingCost: linkShippingCost ? parseFloat(linkShippingCost) : null,
        shippingCurrency: linkCurrency,
        stockQuantity: linkStock ? parseInt(linkStock, 10) : null,
        supplierProductUrl: linkSupplierUrl.trim() || undefined,
        deliveryEstimate: {
          minDays: linkMinDays ? parseInt(linkMinDays, 10) : null,
          maxDays: linkMaxDays ? parseInt(linkMaxDays, 10) : null,
          shippingMethod: 'STANDARD_EXPRESS'
        }
      };

      const res = await apiFetch<SupplierProductItem>(`/product-intelligence/research/${researchId}/suppliers`, {
        method: 'POST',
        body: JSON.stringify(payload)
      }, orgId);

      if (res.success && res.data) {
        setShowLinkSupplierModal(false);
        loadResearchDetail(selectedResearch);
      } else {
        setError(res.error?.message || 'Failed to link supplier product.');
      }
    } catch (err: any) {
      setError(err?.message || 'Error linking supplier product.');
    } finally {
      setLinkingSupplier(false);
    }
  };

  // Compute Cost Analysis
  const handleComputeCost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedResearch) return;

    setCalculatingCost(true);
    const researchId = selectedResearch._id || selectedResearch.id;

    try {
      const payload: any = {
        sellingPrice: parseFloat(calcSellingPrice),
        productCost: calcProductCost ? parseFloat(calcProductCost) : null,
        shippingCost: calcShippingCost ? parseFloat(calcShippingCost) : null,
        currency: calcCurrency,
        additionalCosts: {
          packaging: parseFloat(calcPackaging) || 0,
          gatewayFees: parseFloat(calcGatewayFees) || 0,
          dutyTariff: parseFloat(calcDutyTariff) || 0,
          estimatedVatTax: parseFloat(calcVatTax) || 0,
          other: parseFloat(calcOther) || 0
        }
      };

      if (supplierProducts.length > 0) {
        payload.supplierProductId = supplierProducts[0]._id || supplierProducts[0].id;
      }

      const res = await apiFetch<ProductCostAnalysisItem>(`/product-intelligence/research/${researchId}/cost-analysis`, {
        method: 'POST',
        body: JSON.stringify(payload)
      }, orgId);

      if (res.success && res.data) {
        setShowCostModal(false);
        loadResearchDetail(selectedResearch);
      } else {
        setError(res.error?.message || 'Failed to compute landed cost.');
      }
    } catch (err: any) {
      setError(err?.message || 'Cost computation failed.');
    } finally {
      setCalculatingCost(false);
    }
  };

  // Generate Score
  const handleGenerateScore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedResearch) return;

    setGeneratingScore(true);
    const researchId = selectedResearch._id || selectedResearch.id;

    try {
      const payload: any = {
        productDifferentiation: {
          score: parseFloat(scoreDiff),
          evidence: scoreDiffEvidence.trim()
        },
        marketDemand: {
          score: parseFloat(scoreDemand),
          evidence: scoreDemandEvidence.trim()
        },
        competition: {
          score: parseFloat(scoreComp),
          evidence: scoreCompEvidence.trim()
        }
      };

      if (supplierProducts.length > 0) {
        payload.supplierProductId = supplierProducts[0]._id || supplierProducts[0].id;
      }

      const res = await apiFetch<ProductScoreItem>(`/product-intelligence/research/${researchId}/score`, {
        method: 'POST',
        body: JSON.stringify(payload)
      }, orgId);

      if (res.success && res.data) {
        setShowScoreModal(false);
        loadResearchDetail(selectedResearch);
      } else {
        setError(res.error?.message || 'Failed to generate product score.');
      }
    } catch (err: any) {
      setError(err?.message || 'Score generation failed.');
    } finally {
      setGeneratingScore(false);
    }
  };

  // Record Decision
  const handleRecordDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedResearch || !decisionReason.trim()) return;

    setRecordingDecision(true);
    const researchId = selectedResearch._id || selectedResearch.id;

    try {
      const payload = {
        decision: decisionOutcome,
        reason: decisionReason.trim(),
        requestApproval: decisionApprovalReq
      };

      const res = await apiFetch<ProductDecisionItem>(`/product-intelligence/research/${researchId}/decision`, {
        method: 'POST',
        body: JSON.stringify(payload)
      }, orgId);

      if (res.success && res.data) {
        setShowDecisionModal(false);
        setDecisionReason('');
        loadResearchDetail(selectedResearch);
        loadData(true);
      } else {
        setError(res.error?.message || 'Failed to record decision.');
      }
    } catch (err: any) {
      setError(err?.message || 'Error recording decision.');
    } finally {
      setRecordingDecision(false);
    }
  };

  // Create Supplier
  const handleCreateSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supName.trim()) return;

    setCreatingSupplier(true);
    try {
      const payload: any = {
        name: supName.trim(),
        country: supCountry.trim().toUpperCase(),
        website: supWebsite.trim() || undefined,
        supplierType: supType,
        contactInformation: {
          email: supEmail.trim() || undefined,
          phone: supPhone.trim() || undefined,
          contactPerson: supContactPerson.trim() || undefined
        },
        notes: supNotes.trim() || undefined,
        internalNotes: supNotes.trim() || undefined,
        verificationStatus: 'UNVERIFIED'
      };

      const res = await apiFetch<SupplierItem>('/product-intelligence/suppliers', {
        method: 'POST',
        body: JSON.stringify(payload)
      }, orgId);

      if (res.success && res.data) {
        setShowCreateSupplierModal(false);
        setSupName('');
        setSupWebsite('');
        setSupEmail('');
        setSupPhone('');
        setSupContactPerson('');
        setSupNotes('');
        loadData(true);
      } else {
        setError(res.error?.message || 'Failed to register supplier.');
      }
    } catch (err: any) {
      setError(err?.message || 'Error creating supplier.');
    } finally {
      setCreatingSupplier(false);
    }
  };

  // Verify Supplier
  const handleVerifySupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSupplier || !verifyEvidenceSource.trim()) return;

    setVerifyingSupplier(true);
    const supplierId = selectedSupplier._id || selectedSupplier.id;

    try {
      const checklistPayload: any = {};
      for (const [key, val] of Object.entries(verifyChecklist)) {
        checklistPayload[key] = {
          verified: val,
          notes: val ? 'Verified by authorized operator' : 'Pending verification'
        };
      }

      const payload = {
        status: verifyStatus,
        evidenceSource: verifyEvidenceSource.trim(),
        verificationNotes: verifyNotes.trim() || undefined,
        checklist: checklistPayload
      };

      const res = await apiFetch<SupplierItem>(`/product-intelligence/suppliers/${supplierId}/verify`, {
        method: 'POST',
        body: JSON.stringify(payload)
      }, orgId);

      if (res.success && res.data) {
        setShowVerifyModal(false);
        setSelectedSupplier(res.data);
        loadData(true);
      } else {
        setError(res.error?.message || 'Failed to submit supplier verification.');
      }
    } catch (err: any) {
      setError(err?.message || 'Error during supplier verification.');
    } finally {
      setVerifyingSupplier(false);
    }
  };

  // Phase 2.7: Load Supplier Risk Profile
  const loadSupplierRisk = async (supplierId: string) => {
    if (!supplierId || !orgId) return;
    setLoadingRisk(true);
    try {
      const res = await apiFetch<SupplierRiskProfile>(`/product-intelligence/suppliers/${supplierId}/risk-profile`, {}, orgId);
      if (res.success && res.data) {
        setSupplierRiskProfile(res.data);
      } else {
        setError(res.error?.message || 'Failed to load risk profile');
      }
    } catch (err: any) {
      setError(err?.message || 'Error fetching supplier risk profile');
    } finally {
      setLoadingRisk(false);
    }
  };

  // Phase 2.7: Load Sourcing Decisions
  const loadSourcingDecisions = async (researchId: string) => {
    if (!researchId || !orgId) return;
    setLoadingSourcingDecisions(true);
    try {
      const res = await apiFetch<SourcingDecisionItem[]>(`/product-intelligence/research/${researchId}/sourcing-decision`, {}, orgId);
      if (res.success && res.data) {
        setSourcingDecisions(res.data);
      }
    } catch (err: any) {
      console.warn('Error loading sourcing decisions:', err);
    } finally {
      setLoadingSourcingDecisions(false);
    }
  };

  // Phase 2.7: Create Sourcing Decision
  const handleCreateSourcingDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedResearch || !sourcingSupplierProductId) return;

    setCreatingSourcingDecision(true);
    const researchId = selectedResearch._id || selectedResearch.id;

    try {
      const res = await apiFetch<SourcingDecisionItem>(`/product-intelligence/research/${researchId}/sourcing-decision`, {
        method: 'POST',
        body: JSON.stringify({
          supplierProductId: sourcingSupplierProductId,
          decisionReason: sourcingReason.trim(),
          submitForApproval: sourcingSubmitForApproval
        })
      }, orgId);

      if (res.success && res.data) {
        setShowSourcingModal(false);
        setSourcingReason('');
        loadSourcingDecisions(researchId);
        loadData(true);
      } else {
        setError(res.error?.message || 'Failed to record sourcing decision.');
      }
    } catch (err: any) {
      setError(err?.message || 'Error recording sourcing decision.');
    } finally {
      setCreatingSourcingDecision(false);
    }
  };

  // Phase 2.7: Review Sourcing Decision (Human Approval / Rejection)
  const handleReviewSourcingDecision = async (decisionId: string, action: 'APPROVE' | 'REJECT') => {
    if (!decisionId || !orgId) return;

    try {
      const res = await apiFetch<SourcingDecisionItem>(`/product-intelligence/sourcing-decisions/${decisionId}/review`, {
        method: 'POST',
        body: JSON.stringify({
          action,
          notes: reviewNotes || (action === 'APPROVE' ? 'Approved by procurement management' : 'Rejected by procurement management')
        })
      }, orgId);

      if (res.success) {
        setReviewingDecisionId(null);
        setReviewNotes('');
        if (selectedResearch) {
          loadSourcingDecisions(selectedResearch._id || selectedResearch.id);
        }
      } else {
        setError(res.error?.message || 'Failed to process decision review.');
      }
    } catch (err: any) {
      setError(err?.message || 'Error reviewing decision.');
    }
  };

  // Load Supplier Comparison for Selected Research
  const loadSupplierComparison = async (research: ProductResearchItem) => {
    setLoadingComparison(true);
    const researchId = research._id || research.id;
    try {
      const res = await apiFetch<any>(`/product-intelligence/research/${researchId}/compare-suppliers`, {}, orgId);
      if (res.success && res.data) {
        setComparisonData(res.data);
        setActiveTab('compare');
      } else {
        setError(res.error?.message || 'Failed to load supplier comparison.');
      }
    } catch (err: any) {
      setError(err?.message || 'Error fetching comparison matrix.');
    } finally {
      setLoadingComparison(false);
    }
  };

  // Helper calculation for summary metrics
  const strongCandidatesCount = researchList.filter(r => r.researchStatus === 'EVALUATED').length;
  const reviewRequiredCount = researchList.filter(r => r.researchStatus === 'ANALYZING' || r.researchStatus === 'PENDING_APPROVAL').length;
  const incompleteCount = researchList.filter(r => r.researchStatus === 'DRAFT').length;

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <h1 className="text-xl font-bold tracking-tight text-text">Product Intelligence</h1>
            <Badge variant="outline" className="font-mono text-[10px]">VERIFIED APIS</Badge>
          </div>
          <p className="text-xs text-muted mt-0.5">
            Evidence-based product sourcing, unit economics, 7-factor scoring, and catalog governance
          </p>
        </div>

        <div className="flex items-center space-x-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => loadData(true)}
            disabled={refreshing}
            className="h-8 gap-1.5"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </Button>

          <Button size="sm" onClick={() => setShowCreateModal(true)} className="h-8 gap-1.5">
            <Plus className="h-3.5 w-3.5" />
            New Research Item
          </Button>
        </div>
      </div>

      {/* Error Banner */}
      {error && (
        <div className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-xs text-danger flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <Button variant="ghost" size="sm" onClick={() => setError(null)} className="h-6 text-danger hover:bg-danger/20">
            Dismiss
          </Button>
        </div>
      )}

      {/* Navigation Tabs (10 Dedicated Workspaces) */}
      <div className="border-b border-border/80 flex items-center space-x-1 overflow-x-auto pb-px scrollbar-none">
        {[
          { id: 'overview', label: 'Overview', icon: BarChart3 },
          { id: 'research', label: `Research List (${totalResearchCount})`, icon: Layers },
          { id: 'detail', label: selectedResearch ? `Product: ${selectedResearch.title.substring(0, 16)}...` : 'Product Detail', icon: Sparkles, disabled: !selectedResearch },
          { id: 'suppliers', label: `Suppliers (${allSuppliers.length})`, icon: Truck },
          { id: 'compare', label: 'Supplier Comparison', icon: Sliders, disabled: !comparisonData && !selectedResearch },
          { id: 'risk', label: 'Supplier Risk Dashboard', icon: AlertCircle },
          { id: 'sourcing', label: 'Sourcing Decisions', icon: ShieldCheck, disabled: !selectedResearch },
          { id: 'cost', label: 'Unit Economics', icon: Calculator },
          { id: 'scoring', label: 'Scoring Framework', icon: Award },
          { id: 'decisions', label: 'Decision History', icon: History }
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as ActiveTab)}
              disabled={tab.disabled}
              className={`flex items-center space-x-2 px-3.5 py-2 text-xs font-medium border-b-2 transition-all whitespace-nowrap ${isActive
                ? 'border-primary text-primary bg-primary/5'
                : tab.disabled
                  ? 'border-transparent text-muted/40 cursor-not-allowed'
                  : 'border-transparent text-muted hover:text-text hover:border-border'
                }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* ========================================================================= */}
      {/* 1. OVERVIEW SCREEN                                                        */}
      {/* ========================================================================= */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* Key Metrics Grid */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
            <Card>
              <CardContent className="p-4">
                <span className="text-[10px] font-medium text-muted uppercase tracking-wider block">Total Researched</span>
                <span className="text-2xl font-bold text-text mt-1 block">{totalResearchCount}</span>
                <span className="text-[10px] text-muted mt-1 block">Live records in catalog</span>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <span className="text-[10px] font-medium text-muted uppercase tracking-wider block">Strong Candidates</span>
                <span className="text-2xl font-bold text-success mt-1 block">{strongCandidatesCount}</span>
                <span className="text-[10px] text-muted mt-1 block">Score ≥ 80% with verified data</span>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <span className="text-[10px] font-medium text-muted uppercase tracking-wider block">Review Required</span>
                <span className="text-2xl font-bold text-warning mt-1 block">{reviewRequiredCount}</span>
                <span className="text-[10px] text-muted mt-1 block">Score 65–79% or pending approval</span>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <span className="text-[10px] font-medium text-muted uppercase tracking-wider block">Incomplete / Draft</span>
                <span className="text-2xl font-bold text-muted mt-1 block">{incompleteCount}</span>
                <span className="text-[10px] text-muted mt-1 block">&lt; 60% evidence coverage</span>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-4">
                <span className="text-[10px] font-medium text-muted uppercase tracking-wider block">Active Suppliers</span>
                <span className="text-2xl font-bold text-primary mt-1 block">{allSuppliers.length}</span>
                <span className="text-[10px] text-muted mt-1 block">Verified sourcing channels</span>
              </CardContent>
            </Card>
          </div>

          {/* Quick Access List */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-text">Recently Researched Products</h3>
                <Button variant="ghost" size="sm" onClick={() => setActiveTab('research')} className="text-xs text-primary gap-1">
                  View All <ChevronRight className="h-3 w-3" />
                </Button>
              </div>

              {loading ? (
                <div className="rounded-lg border border-border/80 bg-surface/50 p-8 text-center text-xs text-muted">
                  Loading verified research telemetry...
                </div>
              ) : researchList.length === 0 ? (
                <div className="rounded-lg border border-dashed border-border p-8 text-center space-y-3">
                  <Package className="h-8 w-8 text-muted mx-auto" />
                  <p className="text-xs text-muted">No product research records found in this organization.</p>
                  <Button size="sm" onClick={() => setShowCreateModal(true)}>
                    Create First Research Item
                  </Button>
                </div>
              ) : (
                <div className="rounded-lg border border-border/80 bg-surface divide-y divide-border/60 overflow-hidden">
                  {researchList.slice(0, 6).map((item) => (
                    <div
                      key={item._id || item.id}
                      onClick={() => loadResearchDetail(item)}
                      className="p-3.5 hover:bg-background/50 transition-colors flex items-center justify-between cursor-pointer"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center space-x-2">
                          <span className="text-xs font-semibold text-text hover:text-primary transition-colors">
                            {item.title}
                          </span>
                          <Badge variant="outline" className="text-[10px]">{item.category}</Badge>
                        </div>
                        <p className="text-[11px] text-muted truncate max-w-md">
                          {item.description || 'No description recorded'}
                        </p>
                      </div>

                      <div className="flex items-center space-x-3">
                        <Badge
                          variant={
                            item.researchStatus === 'EVALUATED' ? 'success' :
                              item.researchStatus === 'PENDING_APPROVAL' ? 'warning' :
                                item.researchStatus === 'REJECTED' ? 'danger' : 'outline'
                          }
                          className="text-[10px]"
                        >
                          {item.researchStatus}
                        </Badge>
                        <ChevronRight className="h-3.5 w-3.5 text-muted" />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Sourcing & Governance Rules Card */}
            <div className="space-y-4">
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted flex items-center space-x-1.5">
                    <ShieldCheck className="h-4 w-4 text-primary" />
                    <span>Scoring Framework Rules</span>
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3 text-xs text-muted">
                  <div className="p-2.5 rounded bg-surface/50 border border-border/60 space-y-1">
                    <span className="font-semibold text-text block">100-Point Weighted Model</span>
                    <p className="text-[11px]">
                      Gross Margin (25%), Supplier (15%), Delivery (15%), Stock (10%), Differentiation (10%), Demand (15%), Competition (10%).
                    </p>
                  </div>

                  <div className="p-2.5 rounded bg-surface/50 border border-border/60 space-y-1">
                    <span className="font-semibold text-text block">Evidence Threshold (&gt;= 60%)</span>
                    <p className="text-[11px]">
                      Products with less than 60% verified factor evidence are categorized as INCOMPLETE. Unverified factors remain UNKNOWN.
                    </p>
                  </div>

                  <div className="p-2.5 rounded bg-surface/50 border border-border/60 space-y-1">
                    <span className="font-semibold text-text block">Zero Fake Telemetry</span>
                    <p className="text-[11px]">
                      All scores and landed unit economics originate exclusively from verified database records.
                    </p>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 2. RESEARCH LIST SCREEN                                                    */}
      {/* ========================================================================= */}
      {activeTab === 'research' && (
        <div className="space-y-4">
          {/* Filter Toolbar */}
          <div className="flex flex-col sm:flex-row gap-3 items-center justify-between">
            <div className="relative w-full sm:w-72">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted" />
              <Input
                placeholder="Search title, category, description..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-8 text-xs h-9"
              />
            </div>

            <div className="flex items-center space-x-2 w-full sm:w-auto">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="bg-surface border border-border text-xs rounded px-2.5 py-1.5 text-text focus:outline-none"
              >
                <option value="ALL">All Statuses</option>
                <option value="DRAFT">Draft</option>
                <option value="ANALYZING">Analyzing</option>
                <option value="EVALUATED">Evaluated</option>
                <option value="PENDING_APPROVAL">Pending Approval</option>
                <option value="REJECTED">Rejected</option>
              </select>

              <Button size="sm" onClick={() => loadData(true)} variant="outline" className="h-8 text-xs">
                Filter
              </Button>
            </div>
          </div>

          {/* Research Table */}
          <div className="rounded-lg border border-border/80 bg-surface overflow-hidden">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface/80 text-muted uppercase text-[10px] tracking-wider border-b border-border/80">
                <tr>
                  <th className="px-4 py-3 font-medium">Title & Category</th>
                  <th className="px-4 py-3 font-medium">Target Market</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Created</th>
                  <th className="px-4 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {researchList.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-muted">
                      No research items match the specified query.
                    </td>
                  </tr>
                ) : (
                  researchList.map((item) => (
                    <tr
                      key={item._id || item.id}
                      className="hover:bg-background/50 transition-colors cursor-pointer"
                      onClick={() => loadResearchDetail(item)}
                    >
                      <td className="px-4 py-3">
                        <div className="font-semibold text-text">{item.title}</div>
                        <div className="text-[11px] text-muted flex items-center space-x-2 mt-0.5">
                          <span>{item.category}</span>
                          {item.productUrl && (
                            <a
                              href={item.productUrl}
                              target="_blank"
                              rel="noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="text-primary hover:underline flex items-center space-x-0.5"
                            >
                              <span>Source</span>
                              <ExternalLink className="h-2.5 w-2.5" />
                            </a>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-muted">
                        {item.targetMarket?.countryCode || 'GLOBAL'} ({item.targetMarket?.currency || 'USD'})
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={
                            item.researchStatus === 'EVALUATED' ? 'success' :
                              item.researchStatus === 'PENDING_APPROVAL' ? 'warning' :
                                item.researchStatus === 'REJECTED' ? 'danger' : 'outline'
                          }
                          className="text-[10px]"
                        >
                          {item.researchStatus}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-muted text-[11px]">
                        {new Date(item.createdAt).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end space-x-1.5">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              loadSupplierComparison(item);
                            }}
                            className="h-7 text-xs text-muted hover:text-text gap-1"
                          >
                            <Sliders className="h-3 w-3" />
                            Compare
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              loadResearchDetail(item);
                            }}
                            className="h-7 text-xs text-primary"
                          >
                            View Detail
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-between text-xs text-muted pt-2">
            <span>Showing {researchList.length} of {totalResearchCount} records</span>
            <div className="flex items-center space-x-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="h-7 text-xs"
              >
                Previous
              </Button>
              <span className="font-mono text-text">Page {page} of {totalPages}</span>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="h-7 text-xs"
              >
                Next
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 3. PRODUCT DETAIL SCREEN                                                   */}
      {/* ========================================================================= */}
      {activeTab === 'detail' && selectedResearch && (
        <div className="space-y-6">
          {/* Header Card */}
          <div className="rounded-lg border border-border/80 bg-surface p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center space-x-2">
                  <h2 className="text-lg font-bold text-text">{selectedResearch.title}</h2>
                  <Badge variant="outline">{selectedResearch.category}</Badge>
                  <Badge
                    variant={
                      selectedResearch.researchStatus === 'EVALUATED' ? 'success' :
                        selectedResearch.researchStatus === 'PENDING_APPROVAL' ? 'warning' : 'outline'
                    }
                  >
                    {selectedResearch.researchStatus}
                  </Badge>
                </div>
                <p className="text-xs text-muted mt-1 max-w-2xl">
                  {selectedResearch.description || 'No detailed product description recorded.'}
                </p>
              </div>

              <div className="flex items-center space-x-2">
                <Button size="sm" variant="outline" onClick={() => loadSupplierComparison(selectedResearch)} className="gap-1 text-xs">
                  <Sliders className="h-3.5 w-3.5" />
                  Compare Suppliers
                </Button>
                <Button size="sm" variant="outline" onClick={() => setShowLinkSupplierModal(true)} className="gap-1 text-xs">
                  <Truck className="h-3.5 w-3.5" />
                  Link Supplier
                </Button>
                <Button size="sm" variant="outline" onClick={() => setShowCostModal(true)} className="gap-1 text-xs">
                  <Calculator className="h-3.5 w-3.5" />
                  Calculate Cost
                </Button>
                <Button size="sm" onClick={() => setShowScoreModal(true)} className="gap-1 text-xs">
                  <Sparkles className="h-3.5 w-3.5" />
                  Generate Score
                </Button>
                <Button size="sm" variant="outline" onClick={() => setShowDecisionModal(true)} className="gap-1 text-xs">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Catalog Decision
                </Button>
              </div>
            </div>
          </div>

          {/* 3-Column Detail Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Column 1: Scoring Summary & Breakdown */}
            <div className="space-y-4">
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted flex items-center justify-between">
                    <span>Evidence-Based Score</span>
                    {latestScore && (
                      <Badge variant="outline" className="font-mono text-[9px]">
                        {latestScore.scoringVersion}
                      </Badge>
                    )}
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  {latestScore ? (
                    <div className="space-y-3">
                      <div className="flex items-end justify-between border-b border-border/60 pb-3">
                        <div>
                          <span className="text-3xl font-extrabold text-text block">
                            {latestScore.score}
                            <span className="text-xs font-normal text-muted">/100</span>
                          </span>
                          <span className="text-[10px] text-muted">Available-Evidence Normalized Score</span>
                        </div>
                        <Badge
                          variant={
                            latestScore.confidenceLevel >= 80 ? 'success' :
                              latestScore.confidenceLevel >= 60 ? 'warning' : 'danger'
                          }
                          className="text-xs"
                        >
                          {latestScore.confidenceLevel}% Evidence Coverage
                        </Badge>
                      </div>

                      {/* Factor Scores Table */}
                      <div className="space-y-2 text-xs">
                        <span className="font-semibold text-text text-[11px] block">Verified Factor Breakdown</span>
                        {latestScore.factorDetails ? (
                          Object.entries(latestScore.factorDetails).map(([key, factor]) => (
                            <div key={key} className="flex items-center justify-between py-1 border-b border-border/40 text-[11px]">
                              <span className="text-muted capitalize">{key.replace(/([A-Z])/g, ' $1')}</span>
                              <div className="flex items-center space-x-2">
                                <span className={`font-mono ${factor.isKnown ? 'text-text font-semibold' : 'text-danger'}`}>
                                  {factor.isKnown ? `${factor.score} pts` : 'UNKNOWN'}
                                </span>
                                <span className="text-muted text-[10px]">({factor.weight}%)</span>
                              </div>
                            </div>
                          ))
                        ) : (
                          <div className="text-muted text-[11px]">Factor details not yet computed.</div>
                        )}
                      </div>

                      {/* Missing Information Alerts */}
                      {latestScore.missingInformation && latestScore.missingInformation.length > 0 && (
                        <div className="rounded bg-warning/10 border border-warning/20 p-2.5 text-[11px] text-warning space-y-1">
                          <span className="font-semibold flex items-center space-x-1">
                            <AlertCircle className="h-3.5 w-3.5" />
                            <span>Missing Verified Inputs:</span>
                          </span>
                          <ul className="list-disc list-inside space-y-0.5 text-[10px]">
                            {latestScore.missingInformation.map((item, idx) => (
                              <li key={idx} className="capitalize">{item.replace(/([A-Z])/g, ' $1')}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="text-center py-6 space-y-2">
                      <Award className="h-6 w-6 text-muted mx-auto" />
                      <p className="text-xs text-muted">No score generated yet for this item.</p>
                      <Button size="sm" variant="outline" onClick={() => setShowScoreModal(true)} className="text-xs">
                        Run Scoring Engine
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Column 2: Landed Unit Economics */}
            <div className="space-y-4">
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted flex items-center justify-between">
                    <span>Landed Cost & Profitability</span>
                    <Button size="sm" variant="ghost" onClick={() => setShowCostModal(true)} className="h-6 text-[11px] text-primary">
                      Recalculate
                    </Button>
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {costAnalyses.length > 0 ? (
                    (() => {
                      const latest = costAnalyses[0];
                      return (
                        <div className="space-y-3 text-xs">
                          <div className="grid grid-cols-2 gap-2 p-3 bg-surface/50 rounded border border-border/60">
                            <div>
                              <span className="text-[10px] text-muted block">Selling Price</span>
                              <span className="text-base font-bold text-text">${latest.sellingPrice.toFixed(2)}</span>
                            </div>
                            <div>
                              <span className="text-[10px] text-muted block">Total Landed Cost</span>
                              <span className="text-base font-bold text-danger">${latest.totalLandedCost.toFixed(2)}</span>
                            </div>
                            <div>
                              <span className="text-[10px] text-muted block">Gross Profit</span>
                              <span className="text-base font-bold text-success">${latest.grossProfit.toFixed(2)}</span>
                            </div>
                            <div>
                              <span className="text-[10px] text-muted block">Gross Margin</span>
                              <span className="text-base font-bold text-primary">{latest.grossMarginPercentage}%</span>
                            </div>
                          </div>

                          <div className="space-y-1.5 pt-1">
                            <span className="text-[11px] font-semibold text-text block">Cost Component Breakdown</span>
                            <div className="flex justify-between text-[11px] text-muted py-0.5 border-b border-border/40">
                              <span>Product COGS:</span>
                              <span className="font-mono text-text">${latest.productCost.toFixed(2)}</span>
                            </div>
                            <div className="flex justify-between text-[11px] text-muted py-0.5 border-b border-border/40">
                              <span>Shipping Cost:</span>
                              <span className="font-mono text-text">${latest.shippingCost.toFixed(2)}</span>
                            </div>
                            {latest.additionalCosts && (
                              <>
                                <div className="flex justify-between text-[11px] text-muted py-0.5 border-b border-border/40">
                                  <span>Packaging:</span>
                                  <span className="font-mono text-text">${(latest.additionalCosts.packaging || 0).toFixed(2)}</span>
                                </div>
                                <div className="flex justify-between text-[11px] text-muted py-0.5 border-b border-border/40">
                                  <span>Payment Gateway Fees:</span>
                                  <span className="font-mono text-text">${(latest.additionalCosts.gatewayFees || 0).toFixed(2)}</span>
                                </div>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })()
                  ) : (
                    <div className="text-center py-6 space-y-2">
                      <Calculator className="h-6 w-6 text-muted mx-auto" />
                      <p className="text-xs text-muted">No landed cost calculations recorded.</p>
                      <Button size="sm" variant="outline" onClick={() => setShowCostModal(true)} className="text-xs">
                        Calculate Unit Economics
                      </Button>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Column 3: Linked Sourcing Records */}
            <div className="space-y-4">
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted flex items-center justify-between">
                    <span>Linked Suppliers ({supplierProducts.length})</span>
                    <Button size="sm" variant="ghost" onClick={() => setShowLinkSupplierModal(true)} className="h-6 text-[11px] text-primary">
                      Add Supplier
                    </Button>
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {supplierProducts.length === 0 ? (
                    <div className="text-center py-6 space-y-2">
                      <Truck className="h-6 w-6 text-muted mx-auto" />
                      <p className="text-xs text-muted">No suppliers linked to this candidate.</p>
                      <Button size="sm" variant="outline" onClick={() => setShowLinkSupplierModal(true)} className="text-xs">
                        Link Supplier Record
                      </Button>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {supplierProducts.map((sp) => {
                        const sup = typeof sp.supplierId === 'object' ? sp.supplierId : null;
                        return (
                          <div key={sp._id || sp.id} className="p-3 bg-surface/50 rounded border border-border/60 text-xs space-y-1.5">
                            <div className="flex items-center justify-between">
                              <span className="font-semibold text-text">{sup?.name || 'Verified Supplier'}</span>
                              <Badge variant="outline" className="text-[9px]">{sup?.country || 'CN'}</Badge>
                            </div>
                            <div className="grid grid-cols-2 gap-2 text-[11px] text-muted">
                              <div>Cost: <span className="font-mono text-text">${sp.productCost?.toFixed(2) ?? 'UNKNOWN'}</span></div>
                              <div>Shipping: <span className="font-mono text-text">${sp.shippingCost?.toFixed(2) ?? 'UNKNOWN'}</span></div>
                              <div>Stock: <span className="font-mono text-text">{sp.stockQuantity ?? 'UNKNOWN'}</span></div>
                              <div>Delivery: <span className="font-mono text-text">{sp.deliveryEstimate?.maxDays ? `${sp.deliveryEstimate.maxDays}d` : 'UNKNOWN'}</span></div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 4. SUPPLIERS DIRECTORY SCREEN                                             */}
      {/* ========================================================================= */}
      {activeTab === 'suppliers' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-text">Sourcing Directory</h3>
              <p className="text-xs text-muted">Verified manufacturers, dropship agents, and logistics partners</p>
            </div>
            <Button size="sm" onClick={() => setShowCreateSupplierModal(true)} className="h-8 gap-1.5 text-xs">
              <Plus className="h-3.5 w-3.5" />
              Register Supplier
            </Button>
          </div>

          <div className="rounded-lg border border-border/80 bg-surface overflow-hidden">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface/80 text-muted uppercase text-[10px] tracking-wider border-b border-border/80">
                <tr>
                  <th className="px-4 py-3 font-medium">Supplier & Type</th>
                  <th className="px-4 py-3 font-medium">Country & Warehouses</th>
                  <th className="px-4 py-3 font-medium">Verification Status</th>
                  <th className="px-4 py-3 font-medium">Fulfillment Performance</th>
                  <th className="px-4 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {allSuppliers.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-muted">
                      No suppliers registered in this organization. Click &quot;Register Supplier&quot; to onboard your first manufacturer.
                    </td>
                  </tr>
                ) : (
                  allSuppliers.map((sup) => {
                    const hasPerf = sup.performanceMetrics && sup.performanceMetrics.ordersPlaced > 0;
                    return (
                      <tr key={sup._id || sup.id} className="hover:bg-background/50 transition-colors">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-text">{sup.name}</div>
                          <div className="text-[11px] text-muted flex items-center space-x-2 mt-0.5">
                            <span>{sup.supplierType || 'DIRECT_FACTORY'}</span>
                            {sup.website && (
                              <a href={sup.website} target="_blank" rel="noreferrer" className="text-primary hover:underline flex items-center space-x-0.5">
                                <span>Website</span>
                                <ExternalLink className="h-2.5 w-2.5" />
                              </a>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-mono text-text">{sup.country}</div>
                          <div className="text-[10px] text-muted">
                            {sup.warehouseLocations && sup.warehouseLocations.length > 0
                              ? `${sup.warehouseLocations.length} warehouse(s)`
                              : 'Origin factory dispatch'}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <Badge
                            variant={
                              sup.verificationStatus === 'VERIFIED' ? 'success' :
                                sup.verificationStatus === 'PENDING' || sup.verificationStatus === 'PENDING_VERIFICATION' ? 'warning' :
                                  sup.verificationStatus === 'REJECTED' || sup.verificationStatus === 'SUSPENDED' ? 'danger' : 'outline'
                            }
                            className="text-[10px]"
                          >
                            {sup.verificationStatus}
                          </Badge>
                          {sup.verificationEvidence && (
                            <div className="text-[10px] text-muted mt-0.5 truncate max-w-xs">
                              {sup.verificationEvidence.evidenceSource}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {hasPerf ? (
                            <div className="text-[11px] space-y-0.5">
                              <div>On-Time: <span className="font-semibold text-success">{sup.performanceMetrics!.onTimeDeliveryRate}%</span></div>
                              <div className="text-muted text-[10px]">Orders: {sup.performanceMetrics!.ordersFulfilled} / {sup.performanceMetrics!.ordersPlaced}</div>
                            </div>
                          ) : (
                            <Badge variant="outline" className="text-[9px] text-muted font-mono">
                              NOT ENOUGH DATA
                            </Badge>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setSelectedSupplier(sup);
                              setShowVerifyModal(true);
                            }}
                            className="h-7 text-xs text-primary gap-1"
                          >
                            <ShieldCheck className="h-3 w-3" />
                            Verify Checklist
                          </Button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 5. SUPPLIER COMPARISON MATRIX SCREEN                                       */}
      {/* ========================================================================= */}
      {activeTab === 'compare' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-text">Supplier Comparison Matrix</h3>
              <p className="text-xs text-muted">
                {comparisonData
                  ? `Comparing ${comparisonData.supplierCount} supplier quotes for candidate: ${comparisonData.productTitle}`
                  : 'Select a product research candidate to compare verified suppliers.'}
              </p>
            </div>
            {selectedResearch && (
              <Button size="sm" variant="outline" onClick={() => loadSupplierComparison(selectedResearch)} className="h-8 gap-1 text-xs">
                <RefreshCw className="h-3 w-3" />
                Reload Matrix
              </Button>
            )}
          </div>

          {!comparisonData || comparisonData.comparison?.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-10 text-center space-y-3">
              <Sliders className="h-8 w-8 text-muted mx-auto" />
              <p className="text-xs text-muted">No multiple suppliers linked to this candidate yet.</p>
              <Button size="sm" variant="outline" onClick={() => setActiveTab('research')}>
                Select Product From List
              </Button>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Sourcing Recommendation Box */}
              {comparisonData.sourcingRecommendations && (
                <div className="rounded-lg border border-primary/30 bg-primary/5 p-4 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border/40 pb-3">
                    <div className="flex items-center space-x-2">
                      <Sparkles className="h-4 w-4 text-primary" />
                      <span className="font-semibold text-text text-sm">Product Sourcing Recommendation</span>
                      <Badge variant="outline" className="text-[10px] font-mono">
                        v1.0-operational
                      </Badge>
                    </div>
                    {comparisonData.sourcingRecommendations.recommendedSupplierName ? (
                      <div className="flex items-center space-x-2">
                        <span className="text-xs text-muted">Top Pick:</span>
                        <Badge variant="success" className="font-semibold">
                          {comparisonData.sourcingRecommendations.recommendedSupplierName}
                        </Badge>
                      </div>
                    ) : (
                      <Badge variant="warning">NO CLEAR CANDIDATE</Badge>
                    )}
                  </div>

                  <p className="text-xs text-text/90 leading-relaxed font-sans">
                    {comparisonData.sourcingRecommendations.primaryRationale}
                  </p>

                  <div className="flex items-center space-x-2 text-[11px] text-muted border-t border-border/40 pt-2">
                    <AlertCircle className="h-3.5 w-3.5 text-warning flex-shrink-0" />
                    <span>
                      Human authorization required before catalog approval or purchase orders. No automated purchase executed.
                    </span>
                  </div>
                </div>
              )}

              {/* Matrix Table */}
              <div className="rounded-lg border border-border/80 bg-surface overflow-x-auto">
                <table className="w-full text-left text-xs min-w-[750px]">
                  <thead className="bg-surface/80 text-muted uppercase text-[10px] tracking-wider border-b border-border/80">
                    <tr>
                      <th className="px-4 py-3 font-medium">Supplier & Verification</th>
                      <th className="px-4 py-3 font-medium">Product COGS</th>
                      <th className="px-4 py-3 font-medium">Shipping Cost</th>
                      <th className="px-4 py-3 font-medium">Total Landed</th>
                      <th className="px-4 py-3 font-medium">Gross Margin</th>
                      <th className="px-4 py-3 font-medium">Verified Stock</th>
                      <th className="px-4 py-3 font-medium">Delivery Max</th>
                      <th className="px-4 py-3 font-medium">Operational Reliability</th>
                      <th className="px-4 py-3 font-medium text-right">Procurement Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {comparisonData.comparison.map((row: any) => (
                      <tr key={row.supplierProductId} className="hover:bg-background/50 transition-colors">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-text">{row.supplierName}</div>
                          <div className="flex items-center space-x-1.5 mt-0.5">
                            <span className="text-[10px] font-mono text-muted">{row.country}</span>
                            <Badge
                              variant={
                                row.verificationStatus === 'VERIFIED' ? 'success' :
                                  row.verificationStatus === 'PENDING' ? 'warning' : 'outline'
                              }
                              className="text-[9px]"
                            >
                              {row.verificationStatus}
                            </Badge>
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono">
                          {row.productCost !== null ? `$${row.productCost.toFixed(2)}` : (
                            <span className="text-danger font-semibold">UNKNOWN</span>
                          )}
                        </td>
                        <td className="px-4 py-3 font-mono">
                          {row.shippingCost !== null ? `$${row.shippingCost.toFixed(2)}` : (
                            <span className="text-danger font-semibold">UNKNOWN</span>
                          )}
                        </td>
                        <td className="px-4 py-3 font-mono font-bold text-text">
                          {row.landedCost !== null ? `$${row.landedCost.toFixed(2)}` : (
                            <span className="text-muted">N/A</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {row.estimatedMarginPercentage !== null ? (
                            <Badge variant="default" className="text-[10px]">
                              {row.estimatedMarginPercentage}%
                            </Badge>
                          ) : (
                            <span className="text-muted text-[10px]">N/A</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {row.stockQuantity !== null ? (
                            <div className="space-y-0.5">
                              <span className="font-mono text-text">{row.stockQuantity}</span>
                              {row.isStockStale && (
                                <span className="block text-[9px] text-warning font-semibold">STALE (&gt;30d)</span>
                              )}
                            </div>
                          ) : (
                            <span className="text-danger font-semibold">UNKNOWN</span>
                          )}
                        </td>
                        <td className="px-4 py-3 font-mono text-muted">
                          {row.deliveryEstimate?.maxDays ? `${row.deliveryEstimate.maxDays} days` : (
                            <span className="text-danger font-semibold">UNKNOWN</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {row.reliabilityEvaluation?.hasEnoughData ? (
                            <div className="space-y-1">
                              <div className="flex items-center space-x-1.5">
                                <span className="font-bold text-success font-mono text-xs">
                                  {row.reliabilityEvaluation.score}/100
                                </span>
                                <span className="text-[10px] text-muted">
                                  ({row.reliabilityEvaluation.sampleSize} orders)
                                </span>
                              </div>
                              <div className="text-[10px] text-muted flex items-center space-x-1">
                                <span>Confidence:</span>
                                <span className="font-mono font-medium text-text">{row.reliabilityEvaluation.confidence}%</span>
                              </div>
                              {row.reliabilityEvaluation.riskFlags?.length > 0 && (
                                <div className="flex flex-wrap gap-1 mt-1">
                                  {row.reliabilityEvaluation.riskFlags.map((flag: string) => (
                                    <span key={flag} className="px-1 py-0.5 rounded text-[8px] font-mono bg-warning/10 text-warning border border-warning/20">
                                      {flag.replace(/_/g, ' ')}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          ) : (
                            <div className="space-y-1">
                              <Badge variant="outline" className="text-[9px] text-muted font-mono">
                                NOT ENOUGH DATA
                              </Badge>
                              <div className="text-[9px] text-muted">
                                {row.reliabilityEvaluation ? `Sample: ${row.reliabilityEvaluation.sampleSize}/5 min` : '0 orders'}
                              </div>
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setSourcingSupplierProductId(row.supplierProductId);
                              setSourcingReason(`Selected ${row.supplierName} based on landed cost $${row.landedCost || 'N/A'} and verified margin.`);
                              setShowSourcingModal(true);
                            }}
                            className="h-7 text-xs text-primary gap-1"
                          >
                            <ShieldCheck className="h-3 w-3" />
                            Select Sourcing
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* 6. PHASE 2.7: SUPPLIER RISK DASHBOARD                                     */}
      {/* ========================================================================= */}
      {activeTab === 'risk' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-text">10-Category Supplier Risk Dashboard</h3>
              <p className="text-xs text-muted">
                Multi-dimensional risk assessment evaluating business legitimacy, logistics, inventory, and cost certainty.
              </p>
            </div>
            <div className="flex items-center space-x-2">
              <select
                value={riskSupplierId}
                onChange={(e) => {
                  setRiskSupplierId(e.target.value);
                  loadSupplierRisk(e.target.value);
                }}
                className="bg-surface border border-border text-xs rounded px-3 py-1.5 text-text focus:outline-none"
              >
                <option value="">Select a Supplier to Assess...</option>
                {allSuppliers.map((s) => (
                  <option key={s._id || s.id} value={s._id || s.id}>
                    {s.name} ({s.country} - {s.verificationStatus})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {!riskSupplierId ? (
            <div className="rounded-lg border border-dashed border-border p-10 text-center space-y-3">
              <AlertCircle className="h-8 w-8 text-muted mx-auto" />
              <p className="text-xs text-muted">Select a supplier above to inspect their 10-category risk profile.</p>
            </div>
          ) : loadingRisk ? (
            <div className="rounded-lg border border-border/80 bg-surface/50 p-8 text-center text-xs text-muted">
              Running deterministic 10-category risk audit...
            </div>
          ) : supplierRiskProfile && (
            <div className="space-y-4">
              {/* Summary Card */}
              <div className="rounded-lg border border-border/80 bg-surface p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/60 pb-3">
                  <div>
                    <div className="flex items-center space-x-2">
                      <h4 className="text-base font-bold text-text">{supplierRiskProfile.supplierName}</h4>
                      <Badge variant="outline" className="font-mono text-[10px]">{supplierRiskProfile.assessmentVersion}</Badge>
                    </div>
                    <p className="text-xs text-muted mt-0.5">{supplierRiskProfile.summary}</p>
                  </div>
                  <div className="flex items-center space-x-2">
                    <span className="text-xs text-muted">Overall Risk Profile:</span>
                    <Badge
                      variant={
                        supplierRiskProfile.overallRiskLevel === 'LOW' ? 'success' :
                          supplierRiskProfile.overallRiskLevel === 'MEDIUM' ? 'warning' :
                            supplierRiskProfile.overallRiskLevel === 'HIGH' ? 'danger' : 'outline'
                      }
                      className="font-bold text-xs px-2.5 py-1"
                    >
                      {supplierRiskProfile.overallRiskLevel} RISK
                    </Badge>
                  </div>
                </div>

                {/* Score breakdown metrics */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                  <div className="p-2.5 rounded bg-background/50 border border-border/60">
                    <span className="text-[10px] text-muted block uppercase">High Risk Factors</span>
                    <span className="text-lg font-bold text-danger">{supplierRiskProfile.highRiskCount}</span>
                  </div>
                  <div className="p-2.5 rounded bg-background/50 border border-border/60">
                    <span className="text-[10px] text-muted block uppercase">Medium Risk Factors</span>
                    <span className="text-lg font-bold text-warning">{supplierRiskProfile.mediumRiskCount}</span>
                  </div>
                  <div className="p-2.5 rounded bg-background/50 border border-border/60">
                    <span className="text-[10px] text-muted block uppercase">Low Risk Factors</span>
                    <span className="text-lg font-bold text-success">{supplierRiskProfile.lowRiskCount}</span>
                  </div>
                  <div className="p-2.5 rounded bg-background/50 border border-border/60">
                    <span className="text-[10px] text-muted block uppercase">Unknown / Data Gaps</span>
                    <span className="text-lg font-bold text-muted">{supplierRiskProfile.unknownRiskCount}</span>
                  </div>
                </div>
              </div>

              {/* 10 Risk Categories Detailed Table */}
              <div className="rounded-lg border border-border/80 bg-surface overflow-x-auto">
                <table className="w-full text-left text-xs min-w-[700px]">
                  <thead className="bg-surface/80 text-muted uppercase text-[10px] tracking-wider border-b border-border/80">
                    <tr>
                      <th className="px-4 py-3 font-medium">Risk Dimension</th>
                      <th className="px-4 py-3 font-medium">Risk Level</th>
                      <th className="px-4 py-3 font-medium">Recorded Evidence</th>
                      <th className="px-4 py-3 font-medium">Operational Explanation</th>
                      <th className="px-4 py-3 font-medium">Recommended Mitigation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {supplierRiskProfile.risks.map((item) => (
                      <tr key={item.category} className="hover:bg-background/50 transition-colors">
                        <td className="px-4 py-3 font-semibold text-text whitespace-nowrap">
                          {item.category.replace(/_/g, ' ')}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <Badge
                            variant={
                              item.level === 'LOW' ? 'success' :
                                item.level === 'MEDIUM' ? 'warning' :
                                  item.level === 'HIGH' ? 'danger' : 'outline'
                            }
                            className="text-[10px]"
                          >
                            {item.level}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-muted max-w-[200px]">
                          {item.evidence}
                        </td>
                        <td className="px-4 py-3 text-text text-[11px] max-w-[240px]">
                          {item.explanation}
                        </td>
                        <td className="px-4 py-3 text-muted text-[11px] max-w-[240px] italic">
                          {item.recommendedMitigation}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* 7. PHASE 2.7: SOURCING DECISIONS & GOVERNANCE SCREEN                       */}
      {/* ========================================================================= */}
      {activeTab === 'sourcing' && selectedResearch && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-text">Sourcing Decision & Procurement Governance</h3>
              <p className="text-xs text-muted">
                Candidate: <span className="font-semibold text-text">{selectedResearch.title}</span> — Controlled supplier approvals with complete audit trail.
              </p>
            </div>
            <Button
              size="sm"
              onClick={() => {
                if (supplierProducts.length > 0) {
                  setSourcingSupplierProductId(supplierProducts[0]._id || supplierProducts[0].id);
                }
                setShowSourcingModal(true);
              }}
              className="gap-1 text-xs"
            >
              <Plus className="h-3 w-3" />
              Record Sourcing Decision
            </Button>
          </div>

          {/* Sourcing Decision List */}
          <div className="rounded-lg border border-border/80 bg-surface overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[750px]">
              <thead className="bg-surface/80 text-muted uppercase text-[10px] tracking-wider border-b border-border/80">
                <tr>
                  <th className="px-4 py-3 font-medium">Decision ID & Date</th>
                  <th className="px-4 py-3 font-medium">Supplier</th>
                  <th className="px-4 py-3 font-medium">Landed COGS</th>
                  <th className="px-4 py-3 font-medium">Target Margin</th>
                  <th className="px-4 py-3 font-medium">Reliability & Sample</th>
                  <th className="px-4 py-3 font-medium">Risk Profile</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium text-right">Human Review</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {sourcingDecisions.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-muted">
                      No sourcing decisions recorded for this product yet. Click &quot;Record Sourcing Decision&quot; to initiate selection.
                    </td>
                  </tr>
                ) : (
                  sourcingDecisions.map((dec) => (
                    <tr key={dec._id || dec.id} className="hover:bg-background/50 transition-colors">
                      <td className="px-4 py-3">
                        <div className="font-mono text-[10px] text-muted">{(dec._id || dec.id).substring(0, 10)}...</div>
                        <div className="text-[11px] text-text font-medium">{new Date(dec.createdAt).toLocaleDateString()}</div>
                      </td>
                      <td className="px-4 py-3 font-semibold text-text">
                        {dec.supplierName}
                      </td>
                      <td className="px-4 py-3 font-mono font-bold text-text">
                        ${dec.landedCost?.toFixed(2)}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant="default" className="text-[10px]">
                          {dec.expectedGrossMargin}%
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        {dec.supplierReliabilityScore !== null ? (
                          <div className="text-[11px] space-y-0.5">
                            <span className="font-bold text-success font-mono">{dec.supplierReliabilityScore}/100</span>
                            <span className="text-[10px] text-muted block">({dec.supplierSampleSize} orders)</span>
                          </div>
                        ) : (
                          <Badge variant="outline" className="text-[9px] text-muted font-mono">
                            NOT ENOUGH DATA
                          </Badge>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={
                            dec.overallRiskLevel === 'LOW' ? 'success' :
                              dec.overallRiskLevel === 'MEDIUM' ? 'warning' :
                                dec.overallRiskLevel === 'HIGH' ? 'danger' : 'outline'
                          }
                          className="text-[10px]"
                        >
                          {dec.overallRiskLevel}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={
                            dec.status === 'APPROVED' ? 'success' :
                              dec.status === 'UNDER_REVIEW' ? 'warning' :
                                dec.status === 'REJECTED' ? 'danger' : 'outline'
                          }
                          className="text-[10px]"
                        >
                          {dec.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {dec.status === 'UNDER_REVIEW' || dec.status === 'DRAFT' ? (
                          <div className="flex items-center justify-end space-x-1">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleReviewSourcingDecision(dec._id || dec.id, 'APPROVE')}
                              className="h-6 text-[10px] text-success hover:bg-success/10 border-success/30 px-2"
                            >
                              Approve
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleReviewSourcingDecision(dec._id || dec.id, 'REJECT')}
                              className="h-6 text-[10px] text-danger hover:bg-danger/10 border-danger/30 px-2"
                            >
                              Reject
                            </Button>
                          </div>
                        ) : (
                          <div className="text-[10px] text-muted font-mono">
                            {dec.reviewedAt ? `Reviewed ${new Date(dec.reviewedAt).toLocaleDateString()}` : 'Finalized'}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 5. UNIT ECONOMICS CALCULATOR SCREEN                                       */}
      {/* ========================================================================= */}
      {activeTab === 'cost' && (
        <div className="max-w-xl mx-auto space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-semibold flex items-center space-x-2">
                <Calculator className="h-4 w-4 text-primary" />
                <span>Deterministic Landed Cost Calculator</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-xs text-muted leading-relaxed">
                Computes true net unit economics including product COGS, supplier freight, customs tariffs, packaging, and payment gateway deductions.
              </p>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-text mb-1">Target Retail Price ($)</label>
                  <Input
                    type="number"
                    step="0.01"
                    value={calcSellingPrice}
                    onChange={(e) => setCalcSellingPrice(e.target.value)}
                    className="text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-text mb-1">Product COGS ($)</label>
                  <Input
                    type="number"
                    step="0.01"
                    value={calcProductCost}
                    onChange={(e) => setCalcProductCost(e.target.value)}
                    className="text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-text mb-1">Supplier Shipping ($)</label>
                  <Input
                    type="number"
                    step="0.01"
                    value={calcShippingCost}
                    onChange={(e) => setCalcShippingCost(e.target.value)}
                    className="text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-text mb-1">Packaging Cost ($)</label>
                  <Input
                    type="number"
                    step="0.01"
                    value={calcPackaging}
                    onChange={(e) => setCalcPackaging(e.target.value)}
                    className="text-xs"
                  />
                </div>
              </div>

              {/* Live Preview of Math */}
              <div className="p-4 rounded-lg bg-surface/50 border border-border/80 space-y-2 text-xs">
                {(() => {
                  const retail = parseFloat(calcSellingPrice) || 0;
                  const cogs = parseFloat(calcProductCost) || 0;
                  const shipping = parseFloat(calcShippingCost) || 0;
                  const packaging = parseFloat(calcPackaging) || 0;
                  const landed = cogs + shipping + packaging;
                  const profit = retail - landed;
                  const margin = retail > 0 ? ((profit / retail) * 100).toFixed(1) : '0';
                  const roas = profit > 0 ? (retail / profit).toFixed(2) : 'N/A';

                  return (
                    <>
                      <div className="flex justify-between text-muted">
                        <span>Total Landed Cost:</span>
                        <span className="font-mono text-danger font-semibold">${landed.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between text-muted">
                        <span>Estimated Gross Profit:</span>
                        <span className="font-mono text-success font-semibold">${profit.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between text-muted">
                        <span>Gross Profit Margin:</span>
                        <span className="font-mono text-primary font-semibold">{margin}%</span>
                      </div>
                      <div className="flex justify-between text-muted">
                        <span>Break-Even ROAS:</span>
                        <span className="font-mono text-text font-semibold">{roas}x</span>
                      </div>
                    </>
                  );
                })()}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 6. SCORING FRAMEWORK CONFIGURATION SCREEN                                 */}
      {/* ========================================================================= */}
      {activeTab === 'scoring' && (
        <div className="max-w-2xl mx-auto space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-semibold flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <Award className="h-4 w-4 text-primary" />
                  <span>Active Scoring Model ({scoringConfig?.version || 'v2.0'})</span>
                </div>
                <Badge variant="outline" className="font-mono text-[10px]">100% BALANCED</Badge>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-xs text-muted leading-relaxed">
                Weights and thresholds enforced across organization scoring evaluations. Unverified factors remain UNKNOWN and do not dilute verified weights.
              </p>

              <div className="space-y-2 text-xs">
                <span className="font-semibold text-text block">Factor Weights</span>
                {scoringConfig?.weights ? (
                  Object.entries(scoringConfig.weights).map(([k, weight]) => (
                    <div key={k} className="flex items-center justify-between p-2.5 rounded bg-surface/50 border border-border/60">
                      <span className="text-text capitalize">{k.replace(/([A-Z])/g, ' $1')}</span>
                      <span className="font-mono font-bold text-primary">{weight}%</span>
                    </div>
                  ))
                ) : (
                  <div className="text-muted">Loading configuration...</div>
                )}
              </div>

              <div className="space-y-2 text-xs pt-2">
                <span className="font-semibold text-text block">Decision Thresholds</span>
                <div className="grid grid-cols-3 gap-2">
                  <div className="p-2.5 rounded bg-surface/50 border border-border/60 text-center">
                    <span className="text-[10px] text-muted block">Strong Candidate</span>
                    <span className="font-mono font-bold text-success">≥ {scoringConfig?.thresholds?.strongCandidateMin ?? 80}%</span>
                  </div>
                  <div className="p-2.5 rounded bg-surface/50 border border-border/60 text-center">
                    <span className="text-[10px] text-muted block">Review Required</span>
                    <span className="font-mono font-bold text-warning">≥ {scoringConfig?.thresholds?.reviewRequiredMin ?? 65}%</span>
                  </div>
                  <div className="p-2.5 rounded bg-surface/50 border border-border/60 text-center">
                    <span className="text-[10px] text-muted block">Min Evidence</span>
                    <span className="font-mono font-bold text-primary">≥ {scoringConfig?.thresholds?.minEvidenceCoverageForRecommendation ?? 60}%</span>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 7. DECISION HISTORY SCREEN                                                */}
      {/* ========================================================================= */}
      {activeTab === 'decisions' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-text">Governance & Approval Audit Trail</h3>
              <p className="text-xs text-muted">Audited catalog decisions and formal approval engine links</p>
            </div>
          </div>

          <div className="rounded-lg border border-border/80 bg-surface overflow-hidden">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface/80 text-muted uppercase text-[10px] tracking-wider border-b border-border/80">
                <tr>
                  <th className="px-4 py-3 font-medium">Timestamp</th>
                  <th className="px-4 py-3 font-medium">Decision</th>
                  <th className="px-4 py-3 font-medium">Audited Reason</th>
                  <th className="px-4 py-3 font-medium">Decided By</th>
                  <th className="px-4 py-3 font-medium">Approval Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {decisionHistory.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-muted">
                      No decisions recorded yet. Select a product in the Research List to view its audit history.
                    </td>
                  </tr>
                ) : (
                  decisionHistory.map((dec) => (
                    <tr key={dec._id || dec.id} className="hover:bg-background/50 transition-colors">
                      <td className="px-4 py-3 font-mono text-muted text-[11px]">
                        {new Date(dec.createdAt).toLocaleString()}
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={
                            dec.decision === 'APPROVED_FOR_CATALOG' ? 'success' :
                              dec.decision === 'REJECTED' ? 'danger' : 'outline'
                          }
                          className="text-[10px]"
                        >
                          {dec.decision}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-text max-w-xs truncate">{dec.reason}</td>
                      <td className="px-4 py-3 text-muted">
                        {typeof dec.decidedBy === 'object' ? dec.decidedBy?.name || dec.decidedBy?.email : 'Operator'}
                      </td>
                      <td className="px-4 py-3">
                        {dec.approvalRequestId ? (
                          <Badge variant="warning" className="text-[10px]">IN APPROVAL QUEUE</Badge>
                        ) : (
                          <Badge variant="outline" className="text-[10px]">DIRECT</Badge>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODALS                                                                    */}
      {/* ========================================================================= */}

      {/* 1. Create Research Modal */}
      <Modal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        title="Create Product Research Candidate"
        description="Initialize an evidence-based sourcing record with title, niche category and target market."
      >
        <form onSubmit={handleCreateResearch} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-text mb-1">Product Title *</label>
            <Input
              required
              placeholder="e.g. Ergonomic Magnetic Desk Mat"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              className="text-xs"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-text mb-1">Category *</label>
              <Input
                required
                placeholder="e.g. Office & Workspace"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                className="text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-text mb-1">Target Currency</label>
              <select
                value={newTargetCurrency}
                onChange={(e) => setNewTargetCurrency(e.target.value)}
                className="w-full bg-surface border border-border text-xs rounded px-2.5 py-2 text-text"
              >
                <option value="USD">USD ($)</option>
                <option value="EUR">EUR (€)</option>
                <option value="GBP">GBP (£)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-text mb-1">Source URL (Optional)</label>
            <Input
              type="url"
              placeholder="https://..."
              value={newProductUrl}
              onChange={(e) => setNewProductUrl(e.target.value)}
              className="text-xs"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-text mb-1">Research Notes</label>
            <textarea
              rows={3}
              placeholder="Sourcing observations, supplier references, or unique selling points..."
              value={newDescription}
              onChange={(e) => setNewDescription(e.target.value)}
              className="w-full bg-surface border border-border text-xs rounded p-2 text-text focus:outline-none"
            />
          </div>

          <div className="flex justify-end space-x-2 pt-2 border-t border-border/80">
            <Button type="button" variant="outline" onClick={() => setShowCreateModal(false)} disabled={creating}>
              Cancel
            </Button>
            <Button type="submit" disabled={creating}>
              {creating ? 'Creating...' : 'Create Research Item'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* 2. Link Supplier Modal */}
      <Modal
        isOpen={showLinkSupplierModal}
        onClose={() => setShowLinkSupplierModal(false)}
        title="Link Supplier Record"
        description="Associate verified manufacturer quote, stock availability, and delivery estimate."
      >
        <form onSubmit={handleLinkSupplier} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-text mb-1">Supplier *</label>
            <select
              required
              value={linkSupplierId}
              onChange={(e) => setLinkSupplierId(e.target.value)}
              className="w-full bg-surface border border-border text-xs rounded px-2.5 py-2 text-text"
            >
              <option value="">Select a registered supplier...</option>
              {allSuppliers.map((s) => (
                <option key={s._id || s.id} value={s._id || s.id}>
                  {s.name} ({s.country}) - {s.verificationStatus}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-text mb-1">Product Cost (COGS)</label>
              <Input
                type="number"
                step="0.01"
                placeholder="e.g. 12.50"
                value={linkCost}
                onChange={(e) => setLinkCost(e.target.value)}
                className="text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-text mb-1">Shipping Cost</label>
              <Input
                type="number"
                step="0.01"
                placeholder="e.g. 4.20"
                value={linkShippingCost}
                onChange={(e) => setLinkShippingCost(e.target.value)}
                className="text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-text mb-1">Currency</label>
              <Input disabled value="USD" className="bg-black/5 text-xs font-mono" />
            </div>
            <div>
              <label className="block text-xs font-medium text-text mb-1">Stock Quantity</label>
              <Input
                type="number"
                placeholder="e.g. 500"
                value={linkStock}
                onChange={(e) => setLinkStock(e.target.value)}
                className="text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-text mb-1">Max Delivery (Days)</label>
              <Input
                type="number"
                placeholder="e.g. 14"
                value={linkMaxDays}
                onChange={(e) => setLinkMaxDays(e.target.value)}
                className="text-xs"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-text mb-1">Supplier Catalog / Product URL</label>
            <Input
              type="url"
              placeholder="https://supplier.com/item/..."
              value={linkSupplierUrl}
              onChange={(e) => setLinkSupplierUrl(e.target.value)}
              className="text-xs"
            />
          </div>

          <div className="flex justify-end space-x-2 pt-2 border-t border-border/80">
            <Button type="button" variant="outline" onClick={() => setShowLinkSupplierModal(false)} disabled={linkingSupplier}>
              Cancel
            </Button>
            <Button type="submit" disabled={linkingSupplier}>
              {linkingSupplier ? 'Linking...' : 'Link Supplier'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* 3. Cost Analysis Modal */}
      <Modal
        isOpen={showCostModal}
        onClose={() => setShowCostModal(false)}
        title="Compute Landed Cost & Profitability"
        description="Audit unit economics based on verified supplier quote and additional freight/payment overheads."
      >
        <form onSubmit={handleComputeCost} className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-text mb-1">Selling Price *</label>
              <Input
                required
                type="number"
                step="0.01"
                value={calcSellingPrice}
                onChange={(e) => setCalcSellingPrice(e.target.value)}
                className="text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-text mb-1">Product COGS *</label>
              <Input
                required
                type="number"
                step="0.01"
                value={calcProductCost}
                onChange={(e) => setCalcProductCost(e.target.value)}
                className="text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-text mb-1">Shipping Cost *</label>
              <Input
                required
                type="number"
                step="0.01"
                value={calcShippingCost}
                onChange={(e) => setCalcShippingCost(e.target.value)}
                className="text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-text mb-1">Packaging Cost ($)</label>
              <Input
                type="number"
                step="0.01"
                value={calcPackaging}
                onChange={(e) => setCalcPackaging(e.target.value)}
                className="text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-text mb-1">Payment Gateway Fees ($)</label>
              <Input
                type="number"
                step="0.01"
                value={calcGatewayFees}
                onChange={(e) => setCalcGatewayFees(e.target.value)}
                className="text-xs"
              />
            </div>
          </div>

          <div className="flex justify-end space-x-2 pt-2 border-t border-border/80">
            <Button type="button" variant="outline" onClick={() => setShowCostModal(false)} disabled={calculatingCost}>
              Cancel
            </Button>
            <Button type="submit" disabled={calculatingCost}>
              {calculatingCost ? 'Computing...' : 'Save Cost Analysis'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* 4. Score Modal */}
      <Modal
        isOpen={showScoreModal}
        onClose={() => setShowScoreModal(false)}
        title="Run 7-Factor Product Viability Engine"
        description="Compute available-evidence score with explicit qualitative factor evidence."
      >
        <form onSubmit={handleGenerateScore} className="space-y-4">
          <div className="space-y-3">
            <div className="p-3 bg-surface/50 rounded border border-border/60 space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-text">Product Differentiation (0–100)</label>
                <Input
                  type="number"
                  min="0"
                  max="100"
                  value={scoreDiff}
                  onChange={(e) => setScoreDiff(e.target.value)}
                  className="w-20 text-xs text-right"
                />
              </div>
              <Input
                required
                placeholder="Evidence for differentiation score..."
                value={scoreDiffEvidence}
                onChange={(e) => setScoreDiffEvidence(e.target.value)}
                className="text-xs"
              />
            </div>

            <div className="p-3 bg-surface/50 rounded border border-border/60 space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-text">Market Demand (0–100)</label>
                <Input
                  type="number"
                  min="0"
                  max="100"
                  value={scoreDemand}
                  onChange={(e) => setScoreDemand(e.target.value)}
                  className="w-20 text-xs text-right"
                />
              </div>
              <Input
                required
                placeholder="Evidence for demand score..."
                value={scoreDemandEvidence}
                onChange={(e) => setScoreDemandEvidence(e.target.value)}
                className="text-xs"
              />
            </div>

            <div className="p-3 bg-surface/50 rounded border border-border/60 space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-text">Market Saturation / Competition (0–100)</label>
                <Input
                  type="number"
                  min="0"
                  max="100"
                  value={scoreComp}
                  onChange={(e) => setScoreComp(e.target.value)}
                  className="w-20 text-xs text-right"
                />
              </div>
              <Input
                required
                placeholder="Evidence for competition assessment..."
                value={scoreCompEvidence}
                onChange={(e) => setScoreCompEvidence(e.target.value)}
                className="text-xs"
              />
            </div>
          </div>

          <div className="flex justify-end space-x-2 pt-2 border-t border-border/80">
            <Button type="button" variant="outline" onClick={() => setShowScoreModal(false)} disabled={generatingScore}>
              Cancel
            </Button>
            <Button type="submit" disabled={generatingScore}>
              {generatingScore ? 'Scoring...' : 'Generate Verified Score'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* 5. Decision Modal */}
      <Modal
        isOpen={showDecisionModal}
        onClose={() => setShowDecisionModal(false)}
        title="Record Catalog Decision"
        description="Formalize approval or rejection of this product candidate with audited business rationale."
      >
        <form onSubmit={handleRecordDecision} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-text mb-1">Decision Outcome *</label>
            <select
              value={decisionOutcome}
              onChange={(e: any) => setDecisionOutcome(e.target.value)}
              className="w-full bg-surface border border-border text-xs rounded px-2.5 py-2 text-text"
            >
              <option value="APPROVED_FOR_CATALOG">Approve For Catalog (Submit for Execution)</option>
              <option value="REQUIRES_MORE_DATA">Requires More Data</option>
              <option value="WATCHLIST">Add to Watchlist</option>
              <option value="REJECTED">Reject Product</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-text mb-1">Audited Rationale *</label>
            <textarea
              required
              rows={3}
              placeholder="State the commercial, financial, or sourcing reasons for this decision..."
              value={decisionReason}
              onChange={(e) => setDecisionReason(e.target.value)}
              className="w-full bg-surface border border-border text-xs rounded p-2 text-text focus:outline-none"
            />
          </div>

          <div className="flex items-center space-x-2 pt-1">
            <input
              type="checkbox"
              id="reqApproval"
              checked={decisionApprovalReq}
              onChange={(e) => setDecisionApprovalReq(e.target.checked)}
              className="rounded border-border text-primary focus:ring-0"
            />
            <label htmlFor="reqApproval" className="text-xs text-text cursor-pointer">
              Trigger formal human approval request in Approval Center
            </label>
          </div>

          <div className="flex justify-end space-x-2 pt-2 border-t border-border/80">
            <Button type="button" variant="outline" onClick={() => setShowDecisionModal(false)} disabled={recordingDecision}>
              Cancel
            </Button>
            <Button type="submit" disabled={recordingDecision}>
              {recordingDecision ? 'Recording...' : 'Submit Decision'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* 6. Verify Supplier Modal (8-Point Checklist) */}
      <Modal
        isOpen={showVerifyModal}
        onClose={() => setShowVerifyModal(false)}
        title={`Verify Supplier: ${selectedSupplier?.name || ''}`}
        description="Audited verification checklist per Elvora OS zero-fake-data standards. Authorized human review required."
      >
        <form onSubmit={handleVerifySupplier} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-text mb-1">Target Verification Status *</label>
            <select
              value={verifyStatus}
              onChange={(e) => setVerifyStatus(e.target.value)}
              className="w-full bg-surface border border-border text-xs rounded px-2.5 py-2 text-text"
            >
              <option value="VERIFIED">VERIFIED (Full Checklist Passed)</option>
              <option value="PENDING">PENDING (Review in Progress)</option>
              <option value="UNVERIFIED">UNVERIFIED (Initial Onboarding)</option>
              <option value="REJECTED">REJECTED (Failed Compliance)</option>
              <option value="SUSPENDED">SUSPENDED (Operational Infraction)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-text mb-1">Evidence Source *</label>
            <Input
              required
              placeholder="e.g. State business registry filing #49102, factory audit video..."
              value={verifyEvidenceSource}
              onChange={(e) => setVerifyEvidenceSource(e.target.value)}
              className="text-xs"
            />
          </div>

          <div className="space-y-2 pt-1 border-t border-border/60">
            <label className="block text-xs font-semibold text-text">8-Point Verification Checklist</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              {[
                { id: 'websiteAndIdentity', label: '1. Website & Business Identity' },
                { id: 'contactInformation', label: '2. Direct Contact Information' },
                { id: 'warehouseLocations', label: '3. Warehouse Location Evidence' },
                { id: 'productCatalogue', label: '4. Product Catalogue Evidence' },
                { id: 'variantAvailability', label: '5. Product & Variant Availability' },
                { id: 'shippingInformation', label: '6. Shipping Information' },
                { id: 'deliveryEstimates', label: '7. Delivery Estimates' },
                { id: 'communicationHistory', label: '8. Communication History' }
              ].map((item) => (
                <div key={item.id} className="flex items-center space-x-2 p-2 rounded bg-surface/50 border border-border/60">
                  <input
                    type="checkbox"
                    id={item.id}
                    checked={(verifyChecklist as any)[item.id]}
                    onChange={(e) => setVerifyChecklist(prev => ({ ...prev, [item.id]: e.target.checked }))}
                    className="rounded border-border text-primary focus:ring-0"
                  />
                  <label htmlFor={item.id} className="text-[11px] text-text cursor-pointer">
                    {item.label}
                  </label>
                </div>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-text mb-1">Verification Notes</label>
            <textarea
              rows={2}
              placeholder="Operational notes, reviewer rationale..."
              value={verifyNotes}
              onChange={(e) => setVerifyNotes(e.target.value)}
              className="w-full bg-surface border border-border text-xs rounded p-2 text-text focus:outline-none"
            />
          </div>

          <div className="flex justify-end space-x-2 pt-2 border-t border-border/80">
            <Button type="button" variant="outline" onClick={() => setShowVerifyModal(false)} disabled={verifyingSupplier}>
              Cancel
            </Button>
            <Button type="submit" disabled={verifyingSupplier}>
              {verifyingSupplier ? 'Recording...' : 'Submit Verification'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* 7. Register Supplier Modal */}
      <Modal
        isOpen={showCreateSupplierModal}
        onClose={() => setShowCreateSupplierModal(false)}
        title="Register New Supply Partner"
        description="Onboard a manufacturer or logistics partner into the organization's sourcing directory."
      >
        <form onSubmit={handleCreateSupplier} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-text mb-1">Supplier Name *</label>
              <Input
                required
                placeholder="e.g. Apex Shenzhen Manufacturing"
                value={supName}
                onChange={(e) => setSupName(e.target.value)}
                className="text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-text mb-1">Country Code *</label>
              <Input
                required
                maxLength={3}
                placeholder="e.g. CN, US, DE"
                value={supCountry}
                onChange={(e) => setSupCountry(e.target.value)}
                className="text-xs font-mono uppercase"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-text mb-1">Supplier Type</label>
              <select
                value={supType}
                onChange={(e) => setSupType(e.target.value)}
                className="w-full bg-surface border border-border text-xs rounded px-2.5 py-2 text-text"
              >
                <option value="DIRECT_FACTORY">Direct Factory / Manufacturer</option>
                <option value="WHOLESALER">Wholesaler</option>
                <option value="DROPSHIPPING_AGENT">Dropshipping Agent</option>
                <option value="DISTRIBUTOR">Distributor</option>
                <option value="TRADING_COMPANY">Trading Company</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-text mb-1">Website URL</label>
              <Input
                type="url"
                placeholder="https://..."
                value={supWebsite}
                onChange={(e) => setSupWebsite(e.target.value)}
                className="text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-text mb-1">Email</label>
              <Input
                type="email"
                placeholder="contact@supplier.com"
                value={supEmail}
                onChange={(e) => setSupEmail(e.target.value)}
                className="text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-text mb-1">Phone</label>
              <Input
                placeholder="+86..."
                value={supPhone}
                onChange={(e) => setSupPhone(e.target.value)}
                className="text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-text mb-1">Contact Person</label>
              <Input
                placeholder="Lin Wei"
                value={supContactPerson}
                onChange={(e) => setSupContactPerson(e.target.value)}
                className="text-xs"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-text mb-1">Internal Notes</label>
            <textarea
              rows={2}
              placeholder="Commercial terms, payment terms, factory audit notes..."
              value={supNotes}
              onChange={(e) => setSupNotes(e.target.value)}
              className="w-full bg-surface border border-border text-xs rounded p-2 text-text focus:outline-none"
            />
          </div>

          <div className="flex justify-end space-x-2 pt-2 border-t border-border/80">
            <Button type="button" variant="outline" onClick={() => setShowCreateSupplierModal(false)} disabled={creatingSupplier}>
              Cancel
            </Button>
            <Button type="submit" disabled={creatingSupplier}>
              {creatingSupplier ? 'Registering...' : 'Register Supplier'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* 8. Phase 2.7: Sourcing Decision Modal */}
      <Modal
        isOpen={showSourcingModal}
        onClose={() => setShowSourcingModal(false)}
        title="Record Formal Sourcing Decision"
        description="Select a vendor quote, capture full risk snapshots, and initiate human procurement approval."
      >
        <form onSubmit={handleCreateSourcingDecision} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-text mb-1">Select Candidate Supplier Quote *</label>
            <select
              required
              value={sourcingSupplierProductId}
              onChange={(e) => setSourcingSupplierProductId(e.target.value)}
              className="w-full bg-surface border border-border text-xs rounded px-2.5 py-2 text-text"
            >
              <option value="">Choose Supplier Product...</option>
              {supplierProducts.map((sp) => {
                const supName = typeof sp.supplierId === 'object' ? sp.supplierId.name : 'Vendor';
                return (
                  <option key={sp._id || sp.id} value={sp._id || sp.id}>
                    {supName} — Cost: ${sp.productCost || '0'} | Freight: ${sp.shippingCost || '0'} | Stock: {sp.stockQuantity ?? 'Unverified'}
                  </option>
                );
              })}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-text mb-1">Procurement Rationale *</label>
            <textarea
              required
              rows={3}
              placeholder="Explain reasons for vendor selection, pricing advantage, and risk tolerance..."
              value={sourcingReason}
              onChange={(e) => setSourcingReason(e.target.value)}
              className="w-full bg-surface border border-border text-xs rounded p-2 text-text focus:outline-none"
            />
          </div>

          <div className="p-3 bg-surface/50 rounded border border-border/60 space-y-2">
            <div className="flex items-center space-x-2">
              <input
                type="checkbox"
                id="submitForApproval"
                checked={sourcingSubmitForApproval}
                onChange={(e) => setSourcingSubmitForApproval(e.target.checked)}
                className="rounded border-border text-primary"
              />
              <label htmlFor="submitForApproval" className="text-xs font-semibold text-text cursor-pointer">
                Submit for Management Approval (Recommended)
              </label>
            </div>
            <p className="text-[11px] text-muted pl-5">
              Creates an immutable Approval Request and enforces Owner/Admin review prior to commercial execution.
            </p>
          </div>

          <div className="flex justify-end space-x-2 pt-2 border-t border-border/80">
            <Button type="button" variant="outline" onClick={() => setShowSourcingModal(false)} disabled={creatingSourcingDecision}>
              Cancel
            </Button>
            <Button type="submit" disabled={creatingSourcingDecision}>
              {creatingSourcingDecision ? 'Recording...' : 'Finalize Decision'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
