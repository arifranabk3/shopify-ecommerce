'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  ClipboardList,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Clock,
  Truck,
  Package,
  AlertTriangle,
  FileText,
  History,
  Edit3,
  Send,
  Ban,
  Building2,
  DollarSign,
  Box
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Modal } from '@/components/ui/modal';
import { apiFetch } from '@/lib/api';
import {
  PurchaseOrderItem,
  PurchaseOrderStatusType,
  FulfillmentEventTypeName,
  SupplierItem,
  SupplierProductItem,
  SourcingDecisionItem,
  InventoryLedgerItem
} from '@/types';

type ActiveTab =
  | 'dashboard'
  | 'detail'
  | 'approvals'
  | 'fulfillment'
  | 'receipts'
  | 'supplier-history';

const STATUS_BADGE_VARIANT: Record<
  PurchaseOrderStatusType,
  'default' | 'success' | 'warning' | 'danger' | 'outline'
> = {
  DRAFT: 'outline',
  PENDING_APPROVAL: 'warning',
  APPROVED: 'default',
  SUBMITTED_TO_SUPPLIER: 'default',
  CONFIRMED: 'default',
  PARTIALLY_FULFILLED: 'warning',
  FULFILLED: 'success',
  CANCELLED: 'danger',
  REJECTED: 'danger'
};

const SUPPORTED_CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'JPY', 'CNY', 'CHF', 'SGD', 'AED'];

export default function PurchaseOrdersPage() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Tenant context
  const [orgId, setOrgId] = useState<string>('');
  const [stores, setStores] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierItem[]>([]);
  const [supplierProducts, setSupplierProducts] = useState<SupplierProductItem[]>([]);
  const [sourcingDecisions, setSourcingDecisions] = useState<SourcingDecisionItem[]>([]);

  // Dashboard list & KPIs
  const [orders, setOrders] = useState<PurchaseOrderItem[]>([]);
  const [summary, setSummary] = useState({
    totalCount: 0,
    draftCount: 0,
    pendingApprovalCount: 0,
    approvedCount: 0,
    inFulfillmentCount: 0,
    fulfilledCount: 0,
    cancelledOrRejectedCount: 0,
    totalCommittedValue: 0
  });
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalOrders, setTotalOrders] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [storeFilter, setStoreFilter] = useState('');

  // Selected PO detail
  const [selectedPO, setSelectedPO] = useState<PurchaseOrderItem | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  // Inventory Summary
  const [inventorySummary, setInventorySummary] = useState<InventoryLedgerItem[]>([]);

  // Supplier Order History
  const [historySupplierId, setHistorySupplierId] = useState('');
  const [supplierHistory, setSupplierHistory] = useState<any | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(false);

  // Create PO Modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingPO, setCreatingPO] = useState(false);
  const [createStoreId, setCreateStoreId] = useState('');
  const [createSupplierId, setCreateSupplierId] = useState('');
  const [createSupplierProductId, setCreateSupplierProductId] = useState('');
  const [createSourcingDecisionId, setCreateSourcingDecisionId] = useState('');
  const [createSku, setCreateSku] = useState('');
  const [createVariantColor, setCreateVariantColor] = useState('');
  const [createVariantSize, setCreateVariantSize] = useState('');
  const [createQuantity, setCreateQuantity] = useState('50');
  const [createUnitCost, setCreateUnitCost] = useState('12.50');
  const [createShippingCost, setCreateShippingCost] = useState('45.00');
  const [createPackagingCost, setCreatePackagingCost] = useState('0');
  const [createDutyCost, setCreateDutyCost] = useState('0');
  const [createOtherCost, setCreateOtherCost] = useState('0');
  const [createCurrency, setCreateCurrency] = useState('USD');
  const [createExpectedDate, setCreateExpectedDate] = useState('');
  const [createNotes, setCreateNotes] = useState('');

  // Edit PO Modal (tests approval invalidation)
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingPO, setEditingPO] = useState(false);
  const [editQuantity, setEditQuantity] = useState('');
  const [editUnitCost, setEditUnitCost] = useState('');
  const [editShippingCost, setEditShippingCost] = useState('');
  const [editReason, setEditReason] = useState('');

  // Review Approval Modal
  const [showReviewModal, setShowReviewModal] = useState(false);
  const [reviewAction, setReviewAction] = useState<'APPROVE' | 'REJECT'>('APPROVE');
  const [reviewReason, setReviewReason] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  // Submit to Supplier Modal
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [submitRefNumber, setSubmitRefNumber] = useState('');
  const [submitChannel, setSubmitChannel] = useState<'MANUAL_OFFLINE' | 'EMAIL' | 'SUPPLIER_PORTAL' | 'EDI'>('MANUAL_OFFLINE');
  const [submitNote, setSubmitNote] = useState('');
  const [submittingExternal, setSubmittingExternal] = useState(false);

  // Cancel PO Modal
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelIsRefunded, setCancelIsRefunded] = useState(false);
  const [cancellingPO, setCancellingPO] = useState(false);

  // Record Fulfillment Event Modal
  const [showFulfillmentModal, setShowFulfillmentModal] = useState(false);
  const [recordingEvent, setRecordingEvent] = useState(false);
  const [eventType, setEventType] = useState<FulfillmentEventTypeName>('ORDER_CONFIRMED');
  const [eventTracking, setEventTracking] = useState('');
  const [eventCarrier, setEventCarrier] = useState('');
  const [eventQty, setEventQty] = useState('');
  const [eventDeliveryDate, setEventDeliveryDate] = useState('');
  const [eventNotes, setEventNotes] = useState('');

  // Record Delivery Confirmation / Inventory Receipt Modal
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const [recordingReceipt, setRecordingReceipt] = useState(false);
  const [receiptAccepted, setReceiptAccepted] = useState('');
  const [receiptDamaged, setReceiptDamaged] = useState('0');
  const [receiptMissing, setReceiptMissing] = useState('0');
  const [receiptWarehouse, setReceiptWarehouse] = useState('Main Fulfillment Center');
  const [receiptNotes, setReceiptNotes] = useState('');

  useEffect(() => {
    const rawOrg = localStorage.getItem('elvora_active_org');
    if (rawOrg) {
      const parsed = JSON.parse(rawOrg);
      setOrgId(parsed.id);
    } else {
      setLoading(false);
    }
  }, []);

  const loadDashboardData = useCallback(async (isRefresh = false) => {
    if (!orgId) return;
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: '20'
      });
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      if (storeFilter) params.set('storeId', storeFilter);
      if (searchQuery.trim()) params.set('search', searchQuery.trim());

      const [poRes, storeRes, supRes, spRes, sdRes, invRes] = await Promise.all([
        apiFetch<any>(`/purchase-orders?${params.toString()}`, {}, orgId),
        apiFetch<any[]>('/stores', {}, orgId),
        apiFetch<any>('/product-intelligence/suppliers', {}, orgId),
        apiFetch<SupplierProductItem[]>('/product-intelligence/supplier-products', {}, orgId),
        apiFetch<SourcingDecisionItem[]>('/product-intelligence/sourcing-decisions', {}, orgId),
        apiFetch<InventoryLedgerItem[]>('/purchase-orders/inventory/summary', {}, orgId)
      ]);

      if (poRes.success && poRes.data) {
        setOrders(poRes.data.items || []);
        if (poRes.data.summary) setSummary(poRes.data.summary);
        if (poRes.data.pagination) {
          setTotalOrders(poRes.data.pagination.total || 0);
          setTotalPages(poRes.data.pagination.totalPages || 1);
        }
      }
      if (storeRes.success && storeRes.data) {
        setStores(storeRes.data);
        if (storeRes.data.length > 0 && !createStoreId) {
          setCreateStoreId(storeRes.data[0].id || storeRes.data[0]._id);
        }
      }
      if (supRes.success && supRes.data) {
        const list = Array.isArray(supRes.data) ? supRes.data : supRes.data.items || [];
        setSuppliers(list);
      }
      if (spRes.success && spRes.data) {
        setSupplierProducts(spRes.data);
      }
      if (sdRes.success && sdRes.data) {
        setSourcingDecisions(sdRes.data);
      }
      if (invRes.success && invRes.data) {
        setInventorySummary(invRes.data);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to load purchase order telemetry.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [orgId, page, statusFilter, storeFilter, searchQuery, createStoreId]);

  useEffect(() => {
    if (orgId) {
      loadDashboardData();
    }
  }, [orgId, loadDashboardData]);

  const loadPODetail = async (poId: string, switchToTab: ActiveTab = 'detail') => {
    if (!orgId || !poId) return;
    setLoadingDetail(true);
    setError(null);
    try {
      const res = await apiFetch<PurchaseOrderItem>(`/purchase-orders/${poId}`, {}, orgId);
      if (res.success && res.data) {
        setSelectedPO(res.data);
        setActiveTab(switchToTab);
      } else {
        setError(res.error?.message || 'Failed to load purchase order details.');
      }
    } catch (err: any) {
      setError(err?.message || 'Error loading purchase order.');
    } finally {
      setLoadingDetail(false);
    }
  };

  const loadSupplierHistory = async (supplierId: string) => {
    if (!orgId || !supplierId) return;
    setLoadingHistory(true);
    setError(null);
    try {
      const res = await apiFetch<any>(`/purchase-orders/supplier/${supplierId}/history`, {}, orgId);
      if (res.success && res.data) {
        setSupplierHistory(res.data);
      } else {
        setError(res.error?.message || 'Failed to load supplier order history.');
      }
    } catch (err: any) {
      setError(err?.message || 'Error fetching supplier order history.');
    } finally {
      setLoadingHistory(false);
    }
  };

  // Auto-populate product defaults when selecting a supplier product
  const handleSelectSupplierProduct = (spId: string) => {
    setCreateSupplierProductId(spId);
    const sp = supplierProducts.find((item) => (item._id || item.id) === spId);
    if (sp) {
      const supId = typeof sp.supplierId === 'object' ? sp.supplierId._id || sp.supplierId.id : sp.supplierId;
      if (supId) setCreateSupplierId(supId);
      if (sp.supplierSku) setCreateSku(sp.supplierSku);
      if (sp.productCost !== null && sp.productCost !== undefined) setCreateUnitCost(String(sp.productCost));
      if (sp.shippingCost !== null && sp.shippingCost !== undefined) setCreateShippingCost(String(sp.shippingCost));
      if (sp.currency) setCreateCurrency(sp.currency);
    }
  };

  const handleCreatePO = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createStoreId || !createSupplierId || !createSupplierProductId || !createSku.trim()) return;

    setCreatingPO(true);
    setError(null);
    setNotice(null);

    try {
      const payload: any = {
        storeId: createStoreId,
        supplierId: createSupplierId,
        supplierProductId: createSupplierProductId,
        sku: createSku.trim(),
        selectedVariant: {
          color: createVariantColor.trim() || undefined,
          size: createVariantSize.trim() || undefined
        },
        quantity: parseInt(createQuantity, 10),
        unitCost: parseFloat(createUnitCost),
        shippingCost: parseFloat(createShippingCost) || 0,
        additionalCosts: {
          packaging: parseFloat(createPackagingCost) || 0,
          dutyTariff: parseFloat(createDutyCost) || 0,
          other: parseFloat(createOtherCost) || 0
        },
        currency: createCurrency,
        notes: createNotes.trim() || undefined,
        idempotencyKey: `po-ui-${Date.now()}`
      };

      if (createSourcingDecisionId) payload.sourcingDecisionId = createSourcingDecisionId;
      if (createExpectedDate) payload.expectedDeliveryDate = createExpectedDate;

      const res = await apiFetch<PurchaseOrderItem>('/purchase-orders', {
        method: 'POST',
        body: JSON.stringify(payload)
      }, orgId);

      if (res.success && res.data) {
        setShowCreateModal(false);
        setNotice(`Purchase Order ${res.data.poNumber} created in DRAFT status. Explicit approval is required before supplier submission.`);
        loadDashboardData(true);
        loadPODetail(res.data._id || res.data.id || '', 'detail');
      } else {
        setError(res.error?.message || 'Failed to create purchase order.');
      }
    } catch (err: any) {
      setError(err?.message || 'Error creating purchase order.');
    } finally {
      setCreatingPO(false);
    }
  };

  const handleUpdatePO = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPO) return;
    setEditingPO(true);
    setError(null);
    setNotice(null);

    const poId = selectedPO._id || selectedPO.id || '';
    try {
      const res = await apiFetch<any>(`/purchase-orders/${poId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          quantity: parseInt(editQuantity, 10),
          unitCost: parseFloat(editUnitCost),
          shippingCost: parseFloat(editShippingCost) || 0,
          editReason: editReason.trim() || 'Updated order quantity or pricing terms'
        })
      }, orgId);

      if (res.success && res.data) {
        setShowEditModal(false);
        if (res.data.approvalInvalidated) {
          setNotice('Purchase order updated. Previous approval was automatically invalidated and fresh re-approval is now required.');
        } else {
          setNotice('Purchase order updated.');
        }
        loadPODetail(poId, 'detail');
        loadDashboardData(true);
      } else {
        setError(res.error?.message || 'Failed to update purchase order.');
      }
    } catch (err: any) {
      setError(err?.message || 'Error updating purchase order.');
    } finally {
      setEditingPO(false);
    }
  };

  const handleRequestApproval = async () => {
    if (!selectedPO) return;
    const poId = selectedPO._id || selectedPO.id || '';
    setError(null);
    setNotice(null);

    const res = await apiFetch<PurchaseOrderItem>(`/purchase-orders/${poId}/request-approval`, {
      method: 'POST',
      body: JSON.stringify({ reason: 'Requesting formal financial authorization for purchase order' })
    }, orgId);

    if (res.success) {
      setNotice('Approval request created. Awaiting OWNER, ADMIN, or MANAGER sign-off.');
      loadPODetail(poId, 'detail');
      loadDashboardData(true);
    } else {
      setError(res.error?.message || 'Failed to request approval.');
    }
  };

  const handleReviewPO = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPO || !reviewReason.trim()) return;
    setSubmittingReview(true);
    setError(null);
    setNotice(null);

    const poId = selectedPO._id || selectedPO.id || '';
    try {
      const res = await apiFetch<PurchaseOrderItem>(`/purchase-orders/${poId}/review`, {
        method: 'POST',
        body: JSON.stringify({ action: reviewAction, reason: reviewReason.trim() })
      }, orgId);

      if (res.success) {
        setShowReviewModal(false);
        setReviewReason('');
        setNotice(
          reviewAction === 'APPROVE'
            ? 'Purchase order explicitly APPROVED. Sellable inventory remains unchanged until verified physical receipt.'
            : 'Purchase order REJECTED.'
        );
        loadPODetail(poId, 'detail');
        loadDashboardData(true);
      } else {
        setError(res.error?.message || 'Review action rejected.');
      }
    } catch (err: any) {
      setError(err?.message || 'Error processing review.');
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleSubmitToSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPO || !submitRefNumber.trim()) return;
    setSubmittingExternal(true);
    setError(null);
    setNotice(null);

    const poId = selectedPO._id || selectedPO.id || '';
    try {
      const res = await apiFetch<PurchaseOrderItem>(`/purchase-orders/${poId}/submit`, {
        method: 'POST',
        body: JSON.stringify({
          supplierReferenceNumber: submitRefNumber.trim(),
          submissionChannel: submitChannel,
          confirmationNote: submitNote.trim() || undefined,
          idempotencyKey: `po-submit-${poId}-${Date.now()}`
        })
      }, orgId);

      if (res.success) {
        setShowSubmitModal(false);
        setSubmitRefNumber('');
        setSubmitNote('');
        setNotice('Manual external submission recorded and logged in audit history.');
        loadPODetail(poId, 'detail');
        loadDashboardData(true);
      } else {
        setError(res.error?.message || 'Failed to record supplier submission.');
      }
    } catch (err: any) {
      setError(err?.message || 'Error recording supplier submission.');
    } finally {
      setSubmittingExternal(false);
    }
  };

  const handleCancelPO = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPO || !cancelReason.trim()) return;
    setCancellingPO(true);
    setError(null);
    setNotice(null);

    const poId = selectedPO._id || selectedPO.id || '';
    try {
      const res = await apiFetch<PurchaseOrderItem>(`/purchase-orders/${poId}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: cancelReason.trim(), isRefunded: cancelIsRefunded })
      }, orgId);

      if (res.success) {
        setShowCancelModal(false);
        setCancelReason('');
        setCancelIsRefunded(false);
        setNotice('Purchase order cancelled and supplier metrics updated.');
        loadPODetail(poId, 'detail');
        loadDashboardData(true);
      } else {
        setError(res.error?.message || 'Failed to cancel purchase order.');
      }
    } catch (err: any) {
      setError(err?.message || 'Error cancelling purchase order.');
    } finally {
      setCancellingPO(false);
    }
  };

  const handleRecordFulfillment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPO) return;
    setRecordingEvent(true);
    setError(null);
    setNotice(null);

    const poId = selectedPO._id || selectedPO.id || '';
    try {
      const payload: any = {
        eventKey: `evt-${eventType.toLowerCase()}-${Date.now()}`,
        eventType,
        trackingNumber: eventTracking.trim() || undefined,
        shippingCarrier: eventCarrier.trim() || undefined,
        notes: eventNotes.trim() || undefined
      };
      if (eventQty) payload.quantityFulfilled = parseInt(eventQty, 10);
      if (eventDeliveryDate) payload.actualDeliveryDate = eventDeliveryDate;

      const res = await apiFetch<any>(`/purchase-orders/${poId}/fulfillment`, {
        method: 'POST',
        body: JSON.stringify(payload)
      }, orgId);

      if (res.success) {
        setShowFulfillmentModal(false);
        setEventTracking('');
        setEventCarrier('');
        setEventQty('');
        setEventDeliveryDate('');
        setEventNotes('');
        setNotice(`Fulfillment event '${eventType}' recorded and supplier metrics recalculated.`);
        loadPODetail(poId, 'fulfillment');
        loadDashboardData(true);
      } else {
        setError(res.error?.message || 'Failed to record fulfillment event.');
      }
    } catch (err: any) {
      setError(err?.message || 'Error recording fulfillment event.');
    } finally {
      setRecordingEvent(false);
    }
  };

  const handleRecordReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPO) return;
    setRecordingReceipt(true);
    setError(null);
    setNotice(null);

    const poId = selectedPO._id || selectedPO.id || '';
    try {
      const payload = {
        receiptKey: `rcpt-${poId}-${Date.now()}`,
        acceptedQuantity: parseInt(receiptAccepted, 10) || 0,
        damagedQuantity: parseInt(receiptDamaged, 10) || 0,
        missingQuantity: parseInt(receiptMissing, 10) || 0,
        warehouseLocation: receiptWarehouse.trim() || undefined,
        inspectionNotes: receiptNotes.trim() || undefined
      };

      const res = await apiFetch<any>(`/purchase-orders/${poId}/receipts`, {
        method: 'POST',
        body: JSON.stringify(payload)
      }, orgId);

      if (res.success) {
        setShowReceiptModal(false);
        setReceiptAccepted('');
        setReceiptDamaged('0');
        setReceiptMissing('0');
        setReceiptNotes('');
        setNotice(`Verified receipt recorded. Sellable inventory increased strictly by ${payload.acceptedQuantity} accepted units.`);
        loadPODetail(poId, 'receipts');
        loadDashboardData(true);
      } else {
        setError(res.error?.message || 'Failed to record inventory receipt.');
      }
    } catch (err: any) {
      setError(err?.message || 'Error recording inventory receipt.');
    } finally {
      setRecordingReceipt(false);
    }
  };

  const computeLiveCreateTotal = () => {
    const qty = parseInt(createQuantity, 10) || 0;
    const unit = parseFloat(createUnitCost) || 0;
    const ship = parseFloat(createShippingCost) || 0;
    const pkg = parseFloat(createPackagingCost) || 0;
    const duty = parseFloat(createDutyCost) || 0;
    const other = parseFloat(createOtherCost) || 0;
    return (qty * unit + ship + pkg + duty + other).toFixed(2);
  };

  const filteredSupplierProducts = createSupplierId
    ? supplierProducts.filter((sp) => {
        const sid = typeof sp.supplierId === 'object' ? sp.supplierId._id || sp.supplierId.id : sp.supplierId;
        return sid === createSupplierId;
      })
    : supplierProducts;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-text flex items-center space-x-2">
            <ClipboardList className="h-5 w-5 text-primary" />
            <span>Purchase Orders &amp; Fulfillment</span>
          </h1>
          <p className="text-xs text-muted mt-0.5">
            Controlled procurement workflow, approval governance, manual fulfillment tracking, and verified inventory receipts.
          </p>
        </div>

        <div className="flex items-center space-x-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => loadDashboardData(true)}
            disabled={refreshing}
            className="gap-1.5 text-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </Button>
          <Button
            size="sm"
            onClick={() => setShowCreateModal(true)}
            className="gap-1.5 text-xs"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Create Purchase Order</span>
          </Button>
        </div>
      </div>

      {/* Alerts */}
      {error && (
        <div className="rounded-lg border border-danger/40 bg-danger/10 px-4 py-3 text-xs text-danger flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <AlertTriangle className="h-4 w-4 flex-shrink-0" />
            <span>{error}</span>
          </div>
          <Button variant="ghost" size="sm" onClick={() => setError(null)} className="h-6 text-danger">
            Dismiss
          </Button>
        </div>
      )}

      {notice && (
        <div className="rounded-lg border border-success/40 bg-success/10 px-4 py-3 text-xs text-success flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <CheckCircle2 className="h-4 w-4 flex-shrink-0" />
            <span>{notice}</span>
          </div>
          <Button variant="ghost" size="sm" onClick={() => setNotice(null)} className="h-6 text-success">
            Dismiss
          </Button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="border-b border-border/80 flex items-center space-x-1 overflow-x-auto pb-px scrollbar-none">
        {[
          { id: 'dashboard', label: `PO Dashboard (${summary.totalCount})`, icon: ClipboardList },
          { id: 'detail', label: selectedPO ? `Order: ${selectedPO.poNumber}` : 'Order Details', icon: FileText, disabled: !selectedPO },
          { id: 'approvals', label: 'Approval History', icon: ShieldCheck, disabled: !selectedPO },
          { id: 'fulfillment', label: 'Fulfillment Timeline', icon: Truck, disabled: !selectedPO },
          { id: 'receipts', label: 'Delivery & Inventory', icon: Package },
          { id: 'supplier-history', label: 'Supplier Order History', icon: Building2 }
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as ActiveTab)}
              disabled={tab.disabled}
              className={`flex items-center space-x-2 px-3.5 py-2 text-xs font-medium border-b-2 transition-all whitespace-nowrap ${
                isActive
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

      {/* ===================================================================== */}
      {/* 1. PURCHASE ORDER DASHBOARD                                           */}
      {/* ===================================================================== */}
      {activeTab === 'dashboard' && (
        <div className="space-y-6">
          {/* KPI Grid */}
          <div className="grid grid-cols-2 lg:grid-cols-6 gap-3.5">
            <Card>
              <CardContent className="p-4">
                <span className="text-[10px] font-medium text-muted uppercase tracking-wider block">Total POs</span>
                <span className="text-2xl font-bold text-text mt-1 block">{summary.totalCount}</span>
                <span className="text-[10px] text-muted mt-1 block">Organization records</span>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <span className="text-[10px] font-medium text-muted uppercase tracking-wider block">Pending Approval</span>
                <span className="text-2xl font-bold text-warning mt-1 block">{summary.pendingApprovalCount}</span>
                <span className="text-[10px] text-muted mt-1 block">Awaiting sign-off</span>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <span className="text-[10px] font-medium text-muted uppercase tracking-wider block">Approved</span>
                <span className="text-2xl font-bold text-primary mt-1 block">{summary.approvedCount}</span>
                <span className="text-[10px] text-muted mt-1 block">Ready to submit</span>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <span className="text-[10px] font-medium text-muted uppercase tracking-wider block">In Fulfillment</span>
                <span className="text-2xl font-bold text-text mt-1 block">{summary.inFulfillmentCount}</span>
                <span className="text-[10px] text-muted mt-1 block">Submitted / In transit</span>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <span className="text-[10px] font-medium text-muted uppercase tracking-wider block">Fulfilled</span>
                <span className="text-2xl font-bold text-success mt-1 block">{summary.fulfilledCount}</span>
                <span className="text-[10px] text-muted mt-1 block">Verified delivered</span>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <span className="text-[10px] font-medium text-muted uppercase tracking-wider block">Committed Value</span>
                <span className="text-2xl font-bold text-text mt-1 block font-mono">
                  ${summary.totalCommittedValue.toLocaleString()}
                </span>
                <span className="text-[10px] text-muted mt-1 block">Approved &amp; active</span>
              </CardContent>
            </Card>
          </div>

          {/* Search & Filter Toolbar */}
          <div className="flex flex-col sm:flex-row gap-3 items-center justify-between">
            <div className="relative w-full sm:w-72">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted" />
              <Input
                placeholder="Search PO number, SKU, tracking..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-8 text-xs h-9"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                className="bg-surface border border-border text-xs rounded px-2.5 py-1.5 text-text focus:outline-none"
              >
                <option value="ALL">All Statuses</option>
                <option value="DRAFT">Draft</option>
                <option value="PENDING_APPROVAL">Pending Approval</option>
                <option value="APPROVED">Approved</option>
                <option value="SUBMITTED_TO_SUPPLIER">Submitted to Supplier</option>
                <option value="CONFIRMED">Confirmed</option>
                <option value="PARTIALLY_FULFILLED">Partially Fulfilled</option>
                <option value="FULFILLED">Fulfilled</option>
                <option value="CANCELLED">Cancelled</option>
                <option value="REJECTED">Rejected</option>
              </select>

              <select
                value={storeFilter}
                onChange={(e) => {
                  setStoreFilter(e.target.value);
                  setPage(1);
                }}
                className="bg-surface border border-border text-xs rounded px-2.5 py-1.5 text-text focus:outline-none"
              >
                <option value="">All Stores</option>
                {stores.map((st) => (
                  <option key={st.id || st._id} value={st.id || st._id}>
                    {st.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* PO Table */}
          <div className="rounded-lg border border-border/80 bg-surface overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[780px]">
              <thead className="bg-surface/80 text-muted uppercase text-[10px] tracking-wider border-b border-border/80">
                <tr>
                  <th className="px-4 py-3 font-medium">PO Number</th>
                  <th className="px-4 py-3 font-medium">Supplier &amp; Store</th>
                  <th className="px-4 py-3 font-medium">SKU &amp; Qty</th>
                  <th className="px-4 py-3 font-medium">Total Cost</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Receipt Progress</th>
                  <th className="px-4 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-muted">
                      Loading purchase orders...
                    </td>
                  </tr>
                ) : orders.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-muted space-y-2">
                      <p>No purchase orders recorded yet.</p>
                      <p className="text-[11px]">
                        Click &quot;Create Purchase Order&quot; to initiate a controlled, approval-gated draft order.
                      </p>
                    </td>
                  </tr>
                ) : (
                  orders.map((po) => {
                    const poId = po._id || po.id || '';
                    const supName = typeof po.supplierId === 'object' ? po.supplierId?.name : 'Supplier';
                    const stName = typeof po.storeId === 'object' ? po.storeId?.name : 'Store';
                    return (
                      <tr
                        key={poId}
                        onClick={() => loadPODetail(poId, 'detail')}
                        className="hover:bg-background/50 transition-colors cursor-pointer"
                      >
                        <td className="px-4 py-3">
                          <div className="font-mono font-semibold text-text">{po.poNumber}</div>
                          <div className="text-[10px] text-muted">
                            {new Date(po.createdAt).toLocaleDateString()}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-text">{supName}</div>
                          <div className="text-[10px] text-muted">{stName}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-mono text-text">{po.sku}</div>
                          <div className="text-[10px] text-muted">{po.quantity} units</div>
                        </td>
                        <td className="px-4 py-3 font-mono font-bold text-text">
                          {po.currency} {po.totalPurchaseCost.toFixed(2)}
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant={STATUS_BADGE_VARIANT[po.status] || 'outline'} className="text-[10px]">
                            {po.status.replace(/_/g, ' ')}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-muted">
                          {po.receivedAcceptedQuantity} / {po.quantity} accepted
                          {po.receivedDamagedQuantity > 0 && (
                            <span className="text-danger block text-[10px]">
                              {po.receivedDamagedQuantity} damaged
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={(e) => {
                              e.stopPropagation();
                              loadPODetail(poId, 'detail');
                            }}
                            className="h-7 text-xs text-primary"
                          >
                            Inspect
                          </Button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-between text-xs text-muted">
            <span>Showing {orders.length} of {totalOrders} purchase orders</span>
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

      {/* ===================================================================== */}
      {/* 2. PURCHASE ORDER DETAILS SCREEN                                      */}
      {/* ===================================================================== */}
      {activeTab === 'detail' && selectedPO && (
        <div className="space-y-6">
          {loadingDetail ? (
            <div className="rounded-lg border border-border/80 bg-surface p-8 text-center text-xs text-muted">
              Loading purchase order record...
            </div>
          ) : (
            <>
              {/* Top Action Header */}
              <div className="rounded-lg border border-border/80 bg-surface p-5 space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center flex-wrap gap-2">
                      <h2 className="text-lg font-bold font-mono text-text">{selectedPO.poNumber}</h2>
                      <Badge variant={STATUS_BADGE_VARIANT[selectedPO.status] || 'outline'}>
                        {selectedPO.status.replace(/_/g, ' ')}
                      </Badge>
                      <Badge variant="outline" className="font-mono text-[10px]">
                        Fulfillment: {selectedPO.fulfillmentStatus}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted mt-1">
                      SKU: <span className="font-mono text-text">{selectedPO.sku}</span>
                      {' · '}
                      Supplier:{' '}
                      <span className="font-semibold text-text">
                        {typeof selectedPO.supplierId === 'object' ? selectedPO.supplierId?.name : selectedPO.supplierId}
                      </span>
                      {selectedPO.supplierReferenceNumber && (
                        <>
                          {' · '}Ref: <span className="font-mono text-text">{selectedPO.supplierReferenceNumber}</span>
                        </>
                      )}
                    </p>
                  </div>

                  {/* Governance Workflow Controls */}
                  <div className="flex flex-wrap items-center gap-2">
                    {['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED'].includes(selectedPO.status) && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setEditQuantity(String(selectedPO.quantity));
                          setEditUnitCost(String(selectedPO.unitCost));
                          setEditShippingCost(String(selectedPO.shippingCost));
                          setEditReason('');
                          setShowEditModal(true);
                        }}
                        className="h-8 text-xs gap-1"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        <span>Edit Order</span>
                      </Button>
                    )}

                    {(selectedPO.status === 'DRAFT' || selectedPO.status === 'REJECTED') && (
                      <Button
                        size="sm"
                        onClick={handleRequestApproval}
                        className="h-8 text-xs gap-1"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" />
                        <span>Request Approval</span>
                      </Button>
                    )}

                    {selectedPO.status === 'PENDING_APPROVAL' && (
                      <>
                        <Button
                          size="sm"
                          onClick={() => {
                            setReviewAction('APPROVE');
                            setReviewReason('');
                            setShowReviewModal(true);
                          }}
                          className="h-8 text-xs gap-1 bg-success hover:bg-success/90 text-white"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Approve PO</span>
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setReviewAction('REJECT');
                            setReviewReason('');
                            setShowReviewModal(true);
                          }}
                          className="h-8 text-xs gap-1 text-danger border-danger/40"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          <span>Reject</span>
                        </Button>
                      </>
                    )}

                    {selectedPO.status === 'APPROVED' && (
                      <Button
                        size="sm"
                        onClick={() => setShowSubmitModal(true)}
                        className="h-8 text-xs gap-1"
                      >
                        <Send className="h-3.5 w-3.5" />
                        <span>Record Supplier Submission</span>
                      </Button>
                    )}

                    {['SUBMITTED_TO_SUPPLIER', 'CONFIRMED', 'PARTIALLY_FULFILLED'].includes(selectedPO.status) && (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setShowFulfillmentModal(true)}
                          className="h-8 text-xs gap-1"
                        >
                          <Truck className="h-3.5 w-3.5" />
                          <span>Log Fulfillment Event</span>
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => {
                            const remaining =
                              selectedPO.quantity -
                              (selectedPO.receivedAcceptedQuantity +
                                selectedPO.receivedDamagedQuantity +
                                selectedPO.receivedMissingQuantity);
                            setReceiptAccepted(String(Math.max(0, remaining)));
                            setShowReceiptModal(true);
                          }}
                          className="h-8 text-xs gap-1"
                        >
                          <Package className="h-3.5 w-3.5" />
                          <span>Confirm Delivery &amp; Receive</span>
                        </Button>
                      </>
                    )}

                    {!['FULFILLED', 'CANCELLED'].includes(selectedPO.status) && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setShowCancelModal(true)}
                        className="h-8 text-xs text-danger gap-1"
                      >
                        <Ban className="h-3.5 w-3.5" />
                        <span>Cancel</span>
                      </Button>
                    )}
                  </div>
                </div>

                {/* Zero-cost / No Automatic Payment Notice */}
                <div className="rounded bg-background/60 border border-border/60 px-3 py-2 text-[11px] text-muted flex items-center space-x-2">
                  <ShieldCheck className="h-3.5 w-3.5 text-primary flex-shrink-0" />
                  <span>
                    Zero-Cost Governance Policy: Approving a purchase order authorizes internal budget only. No automatic supplier purchase or external payment is executed. Sellable inventory updates strictly after verified physical receipt.
                  </span>
                </div>
              </div>

              {/* Financial Breakdown & Receipt Progress */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-xs uppercase tracking-wider text-muted flex items-center space-x-1.5">
                      <DollarSign className="h-3.5 w-3.5 text-primary" />
                      <span>Purchase Cost Breakdown</span>
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span className="text-muted">Quantity &times; Unit Cost</span>
                      <span className="font-mono text-text">
                        {selectedPO.quantity} &times; {selectedPO.currency} {selectedPO.unitCost.toFixed(2)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted">Shipping Freight</span>
                      <span className="font-mono text-text">
                        {selectedPO.currency} {selectedPO.shippingCost.toFixed(2)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted">Additional Costs (Duty/Pkg/Other)</span>
                      <span className="font-mono text-text">
                        {selectedPO.currency} {(selectedPO.additionalCostsTotal || 0).toFixed(2)}
                      </span>
                    </div>
                    <div className="border-t border-border/60 pt-2 flex justify-between font-bold text-sm">
                      <span className="text-text">Total Purchase Cost</span>
                      <span className="font-mono text-primary">
                        {selectedPO.currency} {selectedPO.totalPurchaseCost.toFixed(2)}
                      </span>
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-xs uppercase tracking-wider text-muted flex items-center space-x-1.5">
                      <Truck className="h-3.5 w-3.5 text-primary" />
                      <span>Logistics &amp; Tracking</span>
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span className="text-muted">Expected Delivery</span>
                      <span className="font-mono text-text">
                        {selectedPO.expectedDeliveryDate
                          ? new Date(selectedPO.expectedDeliveryDate).toLocaleDateString()
                          : 'Not specified'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted">Actual Delivery</span>
                      <span className="font-mono text-text">
                        {selectedPO.actualDeliveryDate
                          ? new Date(selectedPO.actualDeliveryDate).toLocaleDateString()
                          : 'Pending'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted">Shipping Carrier</span>
                      <span className="font-mono text-text">{selectedPO.shippingCarrier || 'Unassigned'}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted">Tracking Number</span>
                      <span className="font-mono text-text">{selectedPO.trackingNumber || 'None recorded'}</span>
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-xs uppercase tracking-wider text-muted flex items-center space-x-1.5">
                      <Box className="h-3.5 w-3.5 text-primary" />
                      <span>Verified Inventory Receipt</span>
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span className="text-muted">Accepted (Added to Sellable)</span>
                      <span className="font-mono font-bold text-success">
                        {selectedPO.receivedAcceptedQuantity} / {selectedPO.quantity}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted">Damaged (Quarantined)</span>
                      <span className="font-mono text-danger">{selectedPO.receivedDamagedQuantity}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted">Missing / Short-Shipped</span>
                      <span className="font-mono text-warning">{selectedPO.receivedMissingQuantity}</span>
                    </div>
                    <div className="border-t border-border/60 pt-2 flex justify-between">
                      <span className="text-muted">Current Store Sellable Stock ({selectedPO.sku})</span>
                      <span className="font-mono font-bold text-text">
                        {selectedPO.currentInventory?.sellableQuantity ?? 0} units
                      </span>
                    </div>
                  </CardContent>
                </Card>
              </div>

              {/* Status History Log */}
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-xs uppercase tracking-wider text-muted flex items-center space-x-1.5">
                    <History className="h-3.5 w-3.5 text-primary" />
                    <span>Order Status History</span>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="divide-y divide-border/60 text-xs">
                    {(selectedPO.statusHistory || []).map((entry, idx) => (
                      <div key={idx} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="space-y-0.5">
                          <div className="flex items-center space-x-2">
                            <Badge variant="outline" className="text-[10px]">
                              {entry.fromStatus ? entry.fromStatus.replace(/_/g, ' ') : 'NEW'} &rarr;{' '}
                              {entry.toStatus.replace(/_/g, ' ')}
                            </Badge>
                            <span className="text-text font-medium">{entry.reason || 'Status transition'}</span>
                          </div>
                          <div className="text-[11px] text-muted">
                            Actor:{' '}
                            {typeof entry.changedBy === 'object'
                              ? entry.changedBy?.name || entry.changedBy?.email
                              : 'User'}
                          </div>
                        </div>
                        <span className="font-mono text-[11px] text-muted">
                          {new Date(entry.changedAt).toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* 3. APPROVAL HISTORY SCREEN                                            */}
      {/* ===================================================================== */}
      {activeTab === 'approvals' && selectedPO && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-text">Purchase Order Approval History</h3>
              <p className="text-xs text-muted">
                Immutable governance records for {selectedPO.poNumber}. Any financial modification invalidates prior approvals.
              </p>
            </div>
          </div>

          {selectedPO.approvalRecord && (
            <div className="rounded-lg border border-success/40 bg-success/5 p-4 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-success flex items-center space-x-1.5">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>Active Valid Approval</span>
                </span>
                <span className="font-mono font-bold text-text">
                  {selectedPO.approvalRecord.currency} {selectedPO.approvalRecord.approvedAmount.toFixed(2)}
                </span>
              </div>
              <p className="text-text">{selectedPO.approvalRecord.reason}</p>
              <div className="text-[11px] text-muted font-mono">
                Approved at: {new Date(selectedPO.approvalRecord.approvedAt).toLocaleString()}
                {selectedPO.approvalRecord.auditLogId && ` · Audit Ref: ${selectedPO.approvalRecord.auditLogId}`}
              </div>
            </div>
          )}

          <div className="rounded-lg border border-border/80 bg-surface overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[680px]">
              <thead className="bg-surface/80 text-muted uppercase text-[10px] tracking-wider border-b border-border/80">
                <tr>
                  <th className="px-4 py-3 font-medium">Action</th>
                  <th className="px-4 py-3 font-medium">Approver</th>
                  <th className="px-4 py-3 font-medium">Approved Amount</th>
                  <th className="px-4 py-3 font-medium">Reason / Invalidation Note</th>
                  <th className="px-4 py-3 font-medium">Audit Reference</th>
                  <th className="px-4 py-3 font-medium">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {(selectedPO.approvalHistory || []).length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-muted">
                      No approval reviews recorded for this purchase order yet.
                    </td>
                  </tr>
                ) : (
                  selectedPO.approvalHistory.map((rec, i) => (
                    <tr key={i}>
                      <td className="px-4 py-3">
                        <Badge
                          variant={
                            rec.action === 'APPROVED'
                              ? 'success'
                              : rec.action === 'INVALIDATED'
                                ? 'warning'
                                : 'danger'
                          }
                          className="text-[10px]"
                        >
                          {rec.action}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-text">
                        {typeof rec.approverId === 'object'
                          ? rec.approverId?.name || rec.approverId?.email
                          : rec.approverId}
                      </td>
                      <td className="px-4 py-3 font-mono font-semibold text-text">
                        {rec.currency} {rec.approvedAmount.toFixed(2)}
                      </td>
                      <td className="px-4 py-3 text-text max-w-xs">
                        <div>{rec.reason}</div>
                        {rec.invalidationReason && (
                          <div className="text-[10px] text-warning mt-0.5">
                            Invalidated: {rec.invalidationReason}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-[10px] text-muted">
                        {rec.auditLogId || 'Recorded'}
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-muted">
                        {new Date(rec.approvedAt).toLocaleString()}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 4. FULFILLMENT TIMELINE SCREEN                                        */}
      {/* ===================================================================== */}
      {activeTab === 'fulfillment' && selectedPO && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-text">Fulfillment Timeline ({selectedPO.poNumber})</h3>
              <p className="text-xs text-muted">
                Manual carrier &amp; shipment milestone tracking. Duplicate event keys are strictly rejected.
              </p>
            </div>
            {['SUBMITTED_TO_SUPPLIER', 'CONFIRMED', 'PARTIALLY_FULFILLED', 'FULFILLED'].includes(selectedPO.status) && (
              <Button size="sm" onClick={() => setShowFulfillmentModal(true)} className="gap-1.5 text-xs">
                <Plus className="h-3.5 w-3.5" />
                <span>Record Event</span>
              </Button>
            )}
          </div>

          {(selectedPO.fulfillmentEvents || []).length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-10 text-center space-y-2 text-xs text-muted">
              <Truck className="h-8 w-8 mx-auto text-muted" />
              <p>No fulfillment events recorded yet.</p>
              <p className="text-[11px]">
                Once the approved purchase order is submitted to the supplier, record confirmation, dispatch, and delivery events here.
              </p>
            </div>
          ) : (
            <div className="rounded-lg border border-border/80 bg-surface divide-y divide-border/60">
              {(selectedPO.fulfillmentEvents || []).map((ev) => (
                <div key={ev._id || ev.eventKey} className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3 text-xs">
                  <div className="space-y-1">
                    <div className="flex items-center flex-wrap gap-2">
                      <Badge
                        variant={
                          ev.eventType === 'DELIVERED'
                            ? 'success'
                            : ev.eventType === 'FAILED_DELIVERY' || ev.eventType === 'DELAYED'
                              ? 'danger'
                              : 'default'
                        }
                        className="text-[10px]"
                      >
                        {ev.eventType.replace(/_/g, ' ')}
                      </Badge>
                      {ev.shippingCarrier && (
                        <span className="font-semibold text-text">{ev.shippingCarrier}</span>
                      )}
                      {ev.trackingNumber && (
                        <span className="font-mono text-primary text-[11px]">#{ev.trackingNumber}</span>
                      )}
                      {ev.quantityFulfilled !== undefined && ev.quantityFulfilled > 0 && (
                        <Badge variant="outline" className="text-[10px]">
                          Qty: {ev.quantityFulfilled}
                        </Badge>
                      )}
                    </div>
                    {ev.notes && <p className="text-text/90">{ev.notes}</p>}
                    <div className="text-[10px] text-muted font-mono">
                      Event Key: {ev.eventKey}
                      {ev.actualDeliveryDate && ` · Delivered: ${new Date(ev.actualDeliveryDate).toLocaleDateString()}`}
                    </div>
                  </div>
                  <div className="text-right text-[11px] font-mono text-muted">
                    <div>{new Date(ev.occurredAt).toLocaleString()}</div>
                    <div className="text-[10px]">
                      By: {typeof ev.recordedBy === 'object' ? ev.recordedBy?.name : 'Operator'}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* 5. DELIVERY CONFIRMATION & INVENTORY RECEIPT SCREEN                   */}
      {/* ===================================================================== */}
      {activeTab === 'receipts' && (
        <div className="space-y-6">
          {selectedPO && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-text">
                    Delivery Confirmation &amp; Physical Receipts ({selectedPO.poNumber})
                  </h3>
                  <p className="text-xs text-muted">
                    Sellable inventory increases strictly on verified physical receipt and exclusively by accepted units.
                  </p>
                </div>
                {['SUBMITTED_TO_SUPPLIER', 'CONFIRMED', 'PARTIALLY_FULFILLED'].includes(selectedPO.status) && (
                  <Button
                    size="sm"
                    onClick={() => {
                      const remaining =
                        selectedPO.quantity -
                        (selectedPO.receivedAcceptedQuantity +
                          selectedPO.receivedDamagedQuantity +
                          selectedPO.receivedMissingQuantity);
                      setReceiptAccepted(String(Math.max(0, remaining)));
                      setShowReceiptModal(true);
                    }}
                    className="gap-1.5 text-xs"
                  >
                    <Package className="h-3.5 w-3.5" />
                    <span>Record Physical Receipt</span>
                  </Button>
                )}
              </div>

              <div className="rounded-lg border border-border/80 bg-surface overflow-x-auto">
                <table className="w-full text-left text-xs min-w-[680px]">
                  <thead className="bg-surface/80 text-muted uppercase text-[10px] tracking-wider border-b border-border/80">
                    <tr>
                      <th className="px-4 py-3 font-medium">Receipt Date</th>
                      <th className="px-4 py-3 font-medium">Accepted</th>
                      <th className="px-4 py-3 font-medium">Damaged</th>
                      <th className="px-4 py-3 font-medium">Missing</th>
                      <th className="px-4 py-3 font-medium">Sellable Stock Impact</th>
                      <th className="px-4 py-3 font-medium">Warehouse &amp; Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {(selectedPO.receipts || []).length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-muted">
                          No physical receipts confirmed for {selectedPO.poNumber} yet.
                        </td>
                      </tr>
                    ) : (
                      (selectedPO.receipts || []).map((rcpt) => (
                        <tr key={rcpt._id || rcpt.receiptKey}>
                          <td className="px-4 py-3 font-mono text-[11px] text-muted">
                            {new Date(rcpt.receivedAt).toLocaleString()}
                          </td>
                          <td className="px-4 py-3 font-mono font-bold text-success">+{rcpt.acceptedQuantity}</td>
                          <td className="px-4 py-3 font-mono text-danger">{rcpt.damagedQuantity}</td>
                          <td className="px-4 py-3 font-mono text-warning">{rcpt.missingQuantity}</td>
                          <td className="px-4 py-3 font-mono text-text">
                            {rcpt.previousSellableQuantity} &rarr; {rcpt.newSellableQuantity}
                          </td>
                          <td className="px-4 py-3 text-muted">
                            <div className="text-text font-medium">{rcpt.warehouseLocation || 'Primary Warehouse'}</div>
                            <div className="text-[11px]">{rcpt.inspectionNotes || 'Verified inspection'}</div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Store Sellable Inventory Ledger */}
          <div className="space-y-3">
            <div>
              <h3 className="text-sm font-semibold text-text">Store Sellable Inventory Ledger</h3>
              <p className="text-xs text-muted">
                Verified inventory balances updated exclusively from confirmed delivery receipts.
              </p>
            </div>
            <div className="rounded-lg border border-border/80 bg-surface overflow-x-auto">
              <table className="w-full text-left text-xs min-w-[600px]">
                <thead className="bg-surface/80 text-muted uppercase text-[10px] tracking-wider border-b border-border/80">
                  <tr>
                    <th className="px-4 py-3 font-medium">SKU</th>
                    <th className="px-4 py-3 font-medium">Store</th>
                    <th className="px-4 py-3 font-medium">Sellable Stock</th>
                    <th className="px-4 py-3 font-medium">Damaged Qty</th>
                    <th className="px-4 py-3 font-medium">Missing Qty</th>
                    <th className="px-4 py-3 font-medium">Last Verified Receipt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {inventorySummary.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-muted">
                        No verified inventory receipts recorded yet. Approving a PO does not populate sellable stock.
                      </td>
                    </tr>
                  ) : (
                    inventorySummary.map((item, idx) => (
                      <tr key={item._id || idx}>
                        <td className="px-4 py-3 font-mono font-semibold text-text">{item.sku}</td>
                        <td className="px-4 py-3 text-muted">
                          {typeof item.storeId === 'object' ? item.storeId?.name : 'Store'}
                        </td>
                        <td className="px-4 py-3 font-mono font-bold text-success">{item.sellableQuantity}</td>
                        <td className="px-4 py-3 font-mono text-danger">{item.damagedQuantity}</td>
                        <td className="px-4 py-3 font-mono text-warning">{item.missingQuantity}</td>
                        <td className="px-4 py-3 font-mono text-[11px] text-muted">
                          {item.lastVerifiedReceiptAt
                            ? new Date(item.lastVerifiedReceiptAt).toLocaleString()
                            : 'N/A'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 6. SUPPLIER ORDER HISTORY SCREEN                                      */}
      {/* ===================================================================== */}
      {activeTab === 'supplier-history' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-text">Supplier Order History &amp; Performance Telemetry</h3>
              <p className="text-xs text-muted">
                Real operational metrics computed deterministically from submitted purchase orders and fulfillment records.
              </p>
            </div>
            <select
              value={historySupplierId}
              onChange={(e) => {
                setHistorySupplierId(e.target.value);
                loadSupplierHistory(e.target.value);
              }}
              className="bg-surface border border-border text-xs rounded px-3 py-1.5 text-text focus:outline-none"
            >
              <option value="">Select Supplier...</option>
              {suppliers.map((s) => (
                <option key={s._id || s.id} value={s._id || s.id}>
                  {s.name} ({s.country})
                </option>
              ))}
            </select>
          </div>

          {!historySupplierId ? (
            <div className="rounded-lg border border-dashed border-border p-10 text-center space-y-2 text-xs text-muted">
              <Building2 className="h-8 w-8 mx-auto text-muted" />
              <p>Select a supplier above to inspect their verified purchase order history and live performance metrics.</p>
            </div>
          ) : loadingHistory ? (
            <div className="rounded-lg border border-border/80 bg-surface p-8 text-center text-xs text-muted">
              Calculating supplier fulfillment telemetry...
            </div>
          ) : supplierHistory && (
            <div className="space-y-5">
              {/* Computed Performance Cards */}
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
                <Card>
                  <CardContent className="p-3.5">
                    <span className="text-[10px] text-muted uppercase block">Orders Placed</span>
                    <span className="text-xl font-bold text-text font-mono">
                      {supplierHistory.performanceMetrics.ordersPlaced}
                    </span>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-3.5">
                    <span className="text-[10px] text-muted uppercase block">Orders Fulfilled</span>
                    <span className="text-xl font-bold text-success font-mono">
                      {supplierHistory.performanceMetrics.ordersFulfilled}
                    </span>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-3.5">
                    <span className="text-[10px] text-muted uppercase block">On-Time Rate</span>
                    <span className="text-xl font-bold text-primary font-mono">
                      {supplierHistory.performanceMetrics.onTimeDeliveryRate !== null
                        ? `${supplierHistory.performanceMetrics.onTimeDeliveryRate}%`
                        : 'N/A'}
                    </span>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-3.5">
                    <span className="text-[10px] text-muted uppercase block">Cancellation Rate</span>
                    <span className="text-xl font-bold text-warning font-mono">
                      {supplierHistory.performanceMetrics.cancellationRate !== null
                        ? `${supplierHistory.performanceMetrics.cancellationRate}%`
                        : 'N/A'}
                    </span>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-3.5">
                    <span className="text-[10px] text-muted uppercase block">Refund Rate</span>
                    <span className="text-xl font-bold text-danger font-mono">
                      {supplierHistory.performanceMetrics.refundRate !== null
                        ? `${supplierHistory.performanceMetrics.refundRate}%`
                        : 'N/A'}
                    </span>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-3.5">
                    <span className="text-[10px] text-muted uppercase block">Avg Fulfillment</span>
                    <span className="text-xl font-bold text-text font-mono">
                      {supplierHistory.performanceMetrics.averageFulfillmentTimeDays !== null
                        ? `${supplierHistory.performanceMetrics.averageFulfillmentTimeDays}d`
                        : 'N/A'}
                    </span>
                  </CardContent>
                </Card>
              </div>

              {/* Historical POs Table */}
              <div className="rounded-lg border border-border/80 bg-surface overflow-x-auto">
                <table className="w-full text-left text-xs min-w-[680px]">
                  <thead className="bg-surface/80 text-muted uppercase text-[10px] tracking-wider border-b border-border/80">
                    <tr>
                      <th className="px-4 py-3 font-medium">PO Number</th>
                      <th className="px-4 py-3 font-medium">SKU</th>
                      <th className="px-4 py-3 font-medium">Quantity</th>
                      <th className="px-4 py-3 font-medium">Total Cost</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      <th className="px-4 py-3 font-medium">Submitted / Delivered</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {(supplierHistory.orders || []).length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-muted">
                          No purchase orders placed with this supplier yet.
                        </td>
                      </tr>
                    ) : (
                      supplierHistory.orders.map((ord: PurchaseOrderItem) => (
                        <tr
                          key={ord._id || ord.id}
                          onClick={() => loadPODetail(ord._id || ord.id || '', 'detail')}
                          className="hover:bg-background/50 cursor-pointer"
                        >
                          <td className="px-4 py-3 font-mono font-semibold text-primary">{ord.poNumber}</td>
                          <td className="px-4 py-3 font-mono text-text">{ord.sku}</td>
                          <td className="px-4 py-3 font-mono">{ord.quantity}</td>
                          <td className="px-4 py-3 font-mono font-bold">
                            {ord.currency} {ord.totalPurchaseCost.toFixed(2)}
                          </td>
                          <td className="px-4 py-3">
                            <Badge variant={STATUS_BADGE_VARIANT[ord.status] || 'outline'} className="text-[10px]">
                              {ord.status.replace(/_/g, ' ')}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 font-mono text-[11px] text-muted">
                            {ord.submittedToSupplierAt
                              ? `Sent ${new Date(ord.submittedToSupplierAt).toLocaleDateString()}`
                              : 'Not submitted'}
                            {ord.actualDeliveryDate &&
                              ` · Delivered ${new Date(ord.actualDeliveryDate).toLocaleDateString()}`}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODALS                                                                */}
      {/* ===================================================================== */}

      {/* 1. Create Purchase Order Modal */}
      <Modal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        title="Create Purchase Order Draft"
        description="Creates an unapproved DRAFT purchase order. Explicit human approval is required before supplier submission."
      >
        <form onSubmit={handleCreatePO} className="space-y-3.5 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-text mb-1">Store *</label>
              <select
                required
                value={createStoreId}
                onChange={(e) => setCreateStoreId(e.target.value)}
                className="w-full bg-surface border border-border rounded px-2.5 py-2 text-text"
              >
                <option value="">Select Store...</option>
                {stores.map((st) => (
                  <option key={st.id || st._id} value={st.id || st._id}>
                    {st.name} ({st.currency || 'USD'})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-text mb-1">Supplier *</label>
              <select
                required
                value={createSupplierId}
                onChange={(e) => setCreateSupplierId(e.target.value)}
                className="w-full bg-surface border border-border rounded px-2.5 py-2 text-text"
              >
                <option value="">Select Supplier...</option>
                {suppliers.map((sup) => (
                  <option key={sup._id || sup.id} value={sup._id || sup.id}>
                    {sup.name} ({sup.verificationStatus})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-text mb-1">Supplier Product Quote *</label>
              <select
                required
                value={createSupplierProductId}
                onChange={(e) => handleSelectSupplierProduct(e.target.value)}
                className="w-full bg-surface border border-border rounded px-2.5 py-2 text-text"
              >
                <option value="">Select Supplier Product...</option>
                {filteredSupplierProducts.map((sp) => (
                  <option key={sp._id || sp.id} value={sp._id || sp.id}>
                    {sp.supplierSku || 'SKU'} — {sp.currency} {sp.productCost ?? 'N/A'}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-text mb-1">Sourcing Decision (Optional)</label>
              <select
                value={createSourcingDecisionId}
                onChange={(e) => setCreateSourcingDecisionId(e.target.value)}
                className="w-full bg-surface border border-border rounded px-2.5 py-2 text-text"
              >
                <option value="">None linked</option>
                {sourcingDecisions
                  .filter((d) => d.status !== 'REJECTED' && d.status !== 'EXPIRED')
                  .map((sd) => (
                    <option key={sd._id || sd.id} value={sd._id || sd.id}>
                      {sd.supplierName} ({sd.status})
                    </option>
                  ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block font-medium text-text mb-1">SKU *</label>
              <Input
                required
                placeholder="SKU-1001"
                value={createSku}
                onChange={(e) => setCreateSku(e.target.value)}
                className="text-xs"
              />
            </div>
            <div>
              <label className="block font-medium text-text mb-1">Variant Color</label>
              <Input
                placeholder="Matte Black"
                value={createVariantColor}
                onChange={(e) => setCreateVariantColor(e.target.value)}
                className="text-xs"
              />
            </div>
            <div>
              <label className="block font-medium text-text mb-1">Variant Size</label>
              <Input
                placeholder="Standard"
                value={createVariantSize}
                onChange={(e) => setCreateVariantSize(e.target.value)}
                className="text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block font-medium text-text mb-1">Quantity *</label>
              <Input
                required
                type="number"
                min="1"
                value={createQuantity}
                onChange={(e) => setCreateQuantity(e.target.value)}
                className="text-xs"
              />
            </div>
            <div>
              <label className="block font-medium text-text mb-1">Unit Cost *</label>
              <Input
                required
                type="number"
                step="0.01"
                min="0"
                value={createUnitCost}
                onChange={(e) => setCreateUnitCost(e.target.value)}
                className="text-xs"
              />
            </div>
            <div>
              <label className="block font-medium text-text mb-1">Shipping Cost</label>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={createShippingCost}
                onChange={(e) => setCreateShippingCost(e.target.value)}
                className="text-xs"
              />
            </div>
            <div>
              <label className="block font-medium text-text mb-1">Currency *</label>
              <select
                value={createCurrency}
                onChange={(e) => setCreateCurrency(e.target.value)}
                className="w-full bg-surface border border-border rounded px-2.5 py-2 text-text"
              >
                {SUPPORTED_CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block font-medium text-text mb-1">Packaging Cost</label>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={createPackagingCost}
                onChange={(e) => setCreatePackagingCost(e.target.value)}
                className="text-xs"
              />
            </div>
            <div>
              <label className="block font-medium text-text mb-1">Duty / Tariff</label>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={createDutyCost}
                onChange={(e) => setCreateDutyCost(e.target.value)}
                className="text-xs"
              />
            </div>
            <div>
              <label className="block font-medium text-text mb-1">Expected Delivery</label>
              <Input
                type="date"
                value={createExpectedDate}
                onChange={(e) => setCreateExpectedDate(e.target.value)}
                className="text-xs"
              />
            </div>
          </div>

          <div className="p-3 rounded bg-surface/60 border border-border/80 flex items-center justify-between">
            <span className="text-muted">Calculated Total Purchase Cost:</span>
            <span className="font-mono font-bold text-sm text-primary">
              {createCurrency} {computeLiveCreateTotal()}
            </span>
          </div>

          <div>
            <label className="block font-medium text-text mb-1">Internal Procurement Notes</label>
            <Input
              placeholder="Packaging instructions, batch requirements..."
              value={createNotes}
              onChange={(e) => setCreateNotes(e.target.value)}
              className="text-xs"
            />
          </div>

          <div className="flex justify-end space-x-2 pt-2 border-t border-border/80">
            <Button type="button" variant="outline" onClick={() => setShowCreateModal(false)} disabled={creatingPO}>
              Cancel
            </Button>
            <Button type="submit" disabled={creatingPO}>
              {creatingPO ? 'Creating...' : 'Create Draft PO'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* 2. Edit PO Modal */}
      <Modal
        isOpen={showEditModal}
        onClose={() => setShowEditModal(false)}
        title="Edit Purchase Order"
        description={
          selectedPO?.status === 'APPROVED'
            ? 'WARNING: Modifying an approved purchase order immediately invalidates its approval and requires fresh re-approval.'
            : 'Adjust order quantity or cost terms before submission.'
        }
      >
        <form onSubmit={handleUpdatePO} className="space-y-3.5 text-xs">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block font-medium text-text mb-1">Quantity *</label>
              <Input
                required
                type="number"
                min="1"
                value={editQuantity}
                onChange={(e) => setEditQuantity(e.target.value)}
                className="text-xs"
              />
            </div>
            <div>
              <label className="block font-medium text-text mb-1">Unit Cost *</label>
              <Input
                required
                type="number"
                step="0.01"
                min="0"
                value={editUnitCost}
                onChange={(e) => setEditUnitCost(e.target.value)}
                className="text-xs"
              />
            </div>
            <div>
              <label className="block font-medium text-text mb-1">Shipping Cost</label>
              <Input
                type="number"
                step="0.01"
                min="0"
                value={editShippingCost}
                onChange={(e) => setEditShippingCost(e.target.value)}
                className="text-xs"
              />
            </div>
          </div>

          <div>
            <label className="block font-medium text-text mb-1">Reason for Modification *</label>
            <Input
              required
              placeholder="e.g. Adjusted batch size after supplier quote revision"
              value={editReason}
              onChange={(e) => setEditReason(e.target.value)}
              className="text-xs"
            />
          </div>

          <div className="flex justify-end space-x-2 pt-2 border-t border-border/80">
            <Button type="button" variant="outline" onClick={() => setShowEditModal(false)} disabled={editingPO}>
              Cancel
            </Button>
            <Button type="submit" disabled={editingPO}>
              {editingPO ? 'Saving...' : 'Save Changes'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* 3. Review Approval Modal */}
      <Modal
        isOpen={showReviewModal}
        onClose={() => setShowReviewModal(false)}
        title={reviewAction === 'APPROVE' ? 'Approve Purchase Order' : 'Reject Purchase Order'}
        description={`Explicit human governance decision for ${selectedPO?.poNumber} (${selectedPO?.currency} ${selectedPO?.totalPurchaseCost.toFixed(2)}).`}
      >
        <form onSubmit={handleReviewPO} className="space-y-4 text-xs">
          <div>
            <label className="block font-medium text-text mb-1">Audited Reason *</label>
            <textarea
              required
              rows={3}
              placeholder="Document budget verification, supplier review, or rejection rationale..."
              value={reviewReason}
              onChange={(e) => setReviewReason(e.target.value)}
              className="w-full bg-surface border border-border rounded p-2 text-text focus:outline-none"
            />
          </div>
          <div className="flex justify-end space-x-2 pt-2 border-t border-border/80">
            <Button type="button" variant="outline" onClick={() => setShowReviewModal(false)} disabled={submittingReview}>
              Cancel
            </Button>
            <Button type="submit" disabled={submittingReview}>
              {submittingReview ? 'Submitting...' : reviewAction === 'APPROVE' ? 'Confirm Approval' : 'Confirm Rejection'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* 4. Record External Supplier Submission Modal */}
      <Modal
        isOpen={showSubmitModal}
        onClose={() => setShowSubmitModal(false)}
        title="Record Manual Supplier Submission"
        description="Log that an authorized human externally submitted this APPROVED PO to the supplier. No automatic payment occurs."
      >
        <form onSubmit={handleSubmitToSupplier} className="space-y-3.5 text-xs">
          <div>
            <label className="block font-medium text-text mb-1">Supplier Reference / Invoice Number *</label>
            <Input
              required
              placeholder="e.g. SUP-INV-2026-8841"
              value={submitRefNumber}
              onChange={(e) => setSubmitRefNumber(e.target.value)}
              className="text-xs"
            />
          </div>
          <div>
            <label className="block font-medium text-text mb-1">External Submission Channel</label>
            <select
              value={submitChannel}
              onChange={(e) => setSubmitChannel(e.target.value as any)}
              className="w-full bg-surface border border-border rounded px-2.5 py-2 text-text"
            >
              <option value="MANUAL_OFFLINE">Manual Offline / Direct Rep</option>
              <option value="EMAIL">Email Purchase Order PDF</option>
              <option value="SUPPLIER_PORTAL">Supplier Web Portal</option>
              <option value="EDI">EDI / ERP Exchange</option>
            </select>
          </div>
          <div>
            <label className="block font-medium text-text mb-1">Confirmation Note</label>
            <Input
              placeholder="Sent to account manager, awaiting proforma confirmation"
              value={submitNote}
              onChange={(e) => setSubmitNote(e.target.value)}
              className="text-xs"
            />
          </div>
          <div className="flex justify-end space-x-2 pt-2 border-t border-border/80">
            <Button type="button" variant="outline" onClick={() => setShowSubmitModal(false)} disabled={submittingExternal}>
              Cancel
            </Button>
            <Button type="submit" disabled={submittingExternal}>
              {submittingExternal ? 'Recording...' : 'Mark Submitted to Supplier'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* 5. Cancel PO Modal */}
      <Modal
        isOpen={showCancelModal}
        onClose={() => setShowCancelModal(false)}
        title="Cancel Purchase Order"
        description="Cancels this purchase order and records reason in the immutable audit trail."
      >
        <form onSubmit={handleCancelPO} className="space-y-3.5 text-xs">
          <div>
            <label className="block font-medium text-text mb-1">Cancellation Reason *</label>
            <Input
              required
              placeholder="e.g. Supplier out of stock or excessive delay"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              className="text-xs"
            />
          </div>
          <div className="flex items-center space-x-2">
            <input
              type="checkbox"
              id="cancelRefunded"
              checked={cancelIsRefunded}
              onChange={(e) => setCancelIsRefunded(e.target.checked)}
            />
            <label htmlFor="cancelRefunded" className="text-text cursor-pointer">
              Order cancellation involved a supplier refund
            </label>
          </div>
          <div className="flex justify-end space-x-2 pt-2 border-t border-border/80">
            <Button type="button" variant="outline" onClick={() => setShowCancelModal(false)} disabled={cancellingPO}>
              Keep Order
            </Button>
            <Button type="submit" disabled={cancellingPO} className="bg-danger text-white">
              {cancellingPO ? 'Cancelling...' : 'Confirm Cancellation'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* 6. Record Fulfillment Event Modal */}
      <Modal
        isOpen={showFulfillmentModal}
        onClose={() => setShowFulfillmentModal(false)}
        title="Record Manual Fulfillment Event"
        description="Log verified supplier shipment progress without fabricated carrier telemetry."
      >
        <form onSubmit={handleRecordFulfillment} className="space-y-3.5 text-xs">
          <div>
            <label className="block font-medium text-text mb-1">Event Type *</label>
            <select
              value={eventType}
              onChange={(e) => setEventType(e.target.value as FulfillmentEventTypeName)}
              className="w-full bg-surface border border-border rounded px-2.5 py-2 text-text"
            >
              <option value="ORDER_CONFIRMED">Order Confirmed by Supplier</option>
              <option value="PROCESSING">Processing / Packing</option>
              <option value="DISPATCHED">Dispatched from Warehouse</option>
              <option value="IN_TRANSIT">In Transit</option>
              <option value="DELAYED">Delayed Delivery</option>
              <option value="PARTIAL_FULFILLMENT">Partial Fulfillment</option>
              <option value="DELIVERED">Delivery Confirmation</option>
              <option value="FAILED_DELIVERY">Failed Delivery</option>
              <option value="REFUNDED">Refund Recorded</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-text mb-1">Shipping Carrier</label>
              <Input
                placeholder="DHL Express / UPS / FedEx"
                value={eventCarrier}
                onChange={(e) => setEventCarrier(e.target.value)}
                className="text-xs"
              />
            </div>
            <div>
              <label className="block font-medium text-text mb-1">Tracking Number</label>
              <Input
                placeholder="1Z999AA10123456784"
                value={eventTracking}
                onChange={(e) => setEventTracking(e.target.value)}
                className="text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-text mb-1">Quantity Fulfilled (Optional)</label>
              <Input
                type="number"
                min="0"
                placeholder="e.g. 25"
                value={eventQty}
                onChange={(e) => setEventQty(e.target.value)}
                className="text-xs"
              />
            </div>
            <div>
              <label className="block font-medium text-text mb-1">Actual Delivery Date</label>
              <Input
                type="date"
                value={eventDeliveryDate}
                onChange={(e) => setEventDeliveryDate(e.target.value)}
                className="text-xs"
              />
            </div>
          </div>

          <div>
            <label className="block font-medium text-text mb-1">Milestone Notes</label>
            <Input
              placeholder="Carrier scan details, customs note, delay cause..."
              value={eventNotes}
              onChange={(e) => setEventNotes(e.target.value)}
              className="text-xs"
            />
          </div>

          <div className="flex justify-end space-x-2 pt-2 border-t border-border/80">
            <Button type="button" variant="outline" onClick={() => setShowFulfillmentModal(false)} disabled={recordingEvent}>
              Cancel
            </Button>
            <Button type="submit" disabled={recordingEvent}>
              {recordingEvent ? 'Saving...' : 'Save Fulfillment Event'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* 7. Delivery Confirmation & Inventory Receipt Modal */}
      <Modal
        isOpen={showReceiptModal}
        onClose={() => setShowReceiptModal(false)}
        title="Confirm Delivery & Receive Inventory"
        description="Record verified physical inspection counts. Only Accepted units increase sellable inventory."
      >
        <form onSubmit={handleRecordReceipt} className="space-y-3.5 text-xs">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block font-medium text-success mb-1">Accepted Qty *</label>
              <Input
                required
                type="number"
                min="0"
                value={receiptAccepted}
                onChange={(e) => setReceiptAccepted(e.target.value)}
                className="text-xs"
              />
            </div>
            <div>
              <label className="block font-medium text-danger mb-1">Damaged Qty</label>
              <Input
                type="number"
                min="0"
                value={receiptDamaged}
                onChange={(e) => setReceiptDamaged(e.target.value)}
                className="text-xs"
              />
            </div>
            <div>
              <label className="block font-medium text-warning mb-1">Missing Qty</label>
              <Input
                type="number"
                min="0"
                value={receiptMissing}
                onChange={(e) => setReceiptMissing(e.target.value)}
                className="text-xs"
              />
            </div>
          </div>

          <div>
            <label className="block font-medium text-text mb-1">Receiving Warehouse</label>
            <Input
              value={receiptWarehouse}
              onChange={(e) => setReceiptWarehouse(e.target.value)}
              className="text-xs"
            />
          </div>

          <div>
            <label className="block font-medium text-text mb-1">Inspection Notes</label>
            <textarea
              rows={2}
              placeholder="Document carton condition, damaged items quarantined, short-ship count..."
              value={receiptNotes}
              onChange={(e) => setReceiptNotes(e.target.value)}
              className="w-full bg-surface border border-border rounded p-2 text-text focus:outline-none"
            />
          </div>

          <div className="flex justify-end space-x-2 pt-2 border-t border-border/80">
            <Button type="button" variant="outline" onClick={() => setShowReceiptModal(false)} disabled={recordingReceipt}>
              Cancel
            </Button>
            <Button type="submit" disabled={recordingReceipt}>
              {recordingReceipt ? 'Recording...' : 'Confirm Physical Receipt'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
