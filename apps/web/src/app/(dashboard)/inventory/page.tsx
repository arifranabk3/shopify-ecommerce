'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  Boxes,
  Building2,
  Package,
  History,
  PackageCheck,
  ArrowLeftRight,
  AlertTriangle,
  BarChart3,
  Plus,
  RefreshCw,
  Search,
  CheckCircle2,
  XCircle,
  Truck,
  ShieldAlert,
  SlidersHorizontal,
  MapPin
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Modal } from '@/components/ui/modal';
import { apiFetch } from '@/lib/api';
import {
  WarehouseItem,
  InventoryStockItem,
  InventoryMovementItem,
  WarehouseTransferItem,
  PurchaseOrderItem,
  Store as StoreType
} from '@/types';

type ActiveTab =
  | 'dashboard'
  | 'availability'
  | 'reservations'
  | 'valuation'
  | 'warehouses'
  | 'warehouseDetail'
  | 'stock'
  | 'movements'
  | 'receiving'
  | 'transfers'
  | 'alerts'
  | 'slowMoving'
  | 'recommendations'
  | 'discrepancies'
  | 'reports';

export default function InventoryWarehousePage() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [orgId, setOrgId] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Core Data States
  const [stores, setStores] = useState<StoreType[]>([]);
  const [dashboardData, setDashboardData] = useState<any>(null);
  const [warehouses, setWarehouses] = useState<WarehouseItem[]>([]);
  const [selectedWarehouseDetail, setSelectedWarehouseDetail] = useState<any>(null);
  const [stockItems, setStockItems] = useState<InventoryStockItem[]>([]);
  const [movements, setMovements] = useState<InventoryMovementItem[]>([]);
  const [transfers, setTransfers] = useState<WarehouseTransferItem[]>([]);
  const [receivablePOs, setReceivablePOs] = useState<PurchaseOrderItem[]>([]);
  const [lowStockAlerts, setLowStockAlerts] = useState<any>(null);
  const [reportsData, setReportsData] = useState<any>(null);
  const [availabilityList, setAvailabilityList] = useState<any[]>([]);
  const [reservationsList, setReservationsList] = useState<any[]>([]);
  const [valuationData, setValuationData] = useState<any>(null);
  const [intelligenceData, setIntelligenceData] = useState<any>(null);
  const [reorderRecs, setReorderRecs] = useState<any>(null);

  // Reservation Modal State
  const [showReserveModal, setShowReserveModal] = useState(false);
  const [resvItemId, setResvItemId] = useState('');
  const [resvOrderRef, setResvOrderRef] = useState('');
  const [resvQty, setResvQty] = useState('1');
  const [resvNotes, setResvNotes] = useState('');
  const [savingResv, setSavingResv] = useState(false);

  // Filters
  const [stockSearch, setStockSearch] = useState('');
  const [stockStatusFilter, setStockStatusFilter] = useState('ALL');
  const [stockWarehouseFilter, setStockWarehouseFilter] = useState('ALL');
  const [movementTypeFilter, setMovementTypeFilter] = useState('ALL');

  // Modals
  const [showCreateWarehouseModal, setShowCreateWarehouseModal] = useState(false);
  const [whCode, setWhCode] = useState('');
  const [whName, setWhName] = useState('');
  const [whCountry, setWhCountry] = useState('US');
  const [whCity, setWhCity] = useState('');
  const [whAddress, setWhAddress] = useState('');
  const [whType, setWhType] = useState('OWN_WAREHOUSE');
  const [whCapacity, setWhCapacity] = useState('');
  const [whManagerName, setWhManagerName] = useState('');
  const [savingWarehouse, setSavingWarehouse] = useState(false);

  const [showRegisterSkuModal, setShowRegisterSkuModal] = useState(false);
  const [skuStoreId, setSkuStoreId] = useState('');
  const [skuWarehouseId, setSkuWarehouseId] = useState('');
  const [skuCode, setSkuCode] = useState('');
  const [skuVariant, setSkuVariant] = useState('');
  const [skuThreshold, setSkuThreshold] = useState('10');
  const [skuUnitCost, setSkuUnitCost] = useState('0');
  const [skuCurrency, setSkuCurrency] = useState('USD');
  const [savingSku, setSavingSku] = useState(false);

  const [showAdjustModal, setShowAdjustModal] = useState(false);
  const [adjustItem, setAdjustItem] = useState<InventoryStockItem | null>(null);
  const [adjustType, setAdjustType] = useState<'MANUAL_ADJUSTMENT' | 'DAMAGED'>('MANUAL_ADJUSTMENT');
  const [adjustDelta, setAdjustDelta] = useState('0');
  const [adjustReason, setAdjustReason] = useState('');
  const [savingAdjust, setSavingAdjust] = useState(false);

  // Goods Receiving Form
  const [rcvPoId, setRcvPoId] = useState('');
  const [rcvWarehouseId, setRcvWarehouseId] = useState('');
  const [rcvAccepted, setRcvAccepted] = useState('0');
  const [rcvDamaged, setRcvDamaged] = useState('0');
  const [rcvMissing, setRcvMissing] = useState('0');
  const [rcvNotes, setRcvNotes] = useState('');
  const [submittingReceipt, setSubmittingReceipt] = useState(false);

  // Transfer Create & Receive Modals
  const [showCreateTransferModal, setShowCreateTransferModal] = useState(false);
  const [trfStoreId, setTrfStoreId] = useState('');
  const [trfSourceWhId, setTrfSourceWhId] = useState('');
  const [trfDestWhId, setTrfDestWhId] = useState('');
  const [trfSku, setTrfSku] = useState('');
  const [trfQty, setTrfQty] = useState('1');
  const [trfReason, setTrfReason] = useState('');
  const [savingTransfer, setSavingTransfer] = useState(false);

  const [showReceiveTransferModal, setShowReceiveTransferModal] = useState(false);
  const [activeTransfer, setActiveTransfer] = useState<WarehouseTransferItem | null>(null);
  const [trfRcvAccepted, setTrfRcvAccepted] = useState('0');
  const [trfRcvDamaged, setTrfRcvDamaged] = useState('0');
  const [trfRcvMissing, setTrfRcvMissing] = useState('0');
  const [trfRcvNotes, setTrfRcvNotes] = useState('');
  const [receivingTransfer, setReceivingTransfer] = useState(false);

  useEffect(() => {
    const rawOrg = localStorage.getItem('elvora_active_org');
    if (rawOrg) {
      const parsed = JSON.parse(rawOrg);
      setOrgId(parsed.id);
    } else {
      setLoading(false);
    }
  }, []);

  const loadAll = useCallback(
    async (isRefresh = false) => {
      if (!orgId) return;
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);

      try {
        const [
          storesRes,
          dashRes,
          whRes,
          itemsRes,
          movRes,
          trfRes,
          poRes,
          alertsRes,
          repRes,
          availRes,
          resvRes,
          valRes,
          intelRes,
          recRes
        ] = await Promise.all([
          apiFetch<StoreType[]>('/stores', {}, orgId),
          apiFetch<any>('/inventory/dashboard', {}, orgId),
          apiFetch<WarehouseItem[]>('/inventory/warehouses', {}, orgId),
          apiFetch<InventoryStockItem[]>('/inventory/items', {}, orgId),
          apiFetch<InventoryMovementItem[]>('/inventory/movements?limit=50', {}, orgId),
          apiFetch<WarehouseTransferItem[]>('/inventory/transfers', {}, orgId),
          apiFetch<any>('/purchase-orders?limit=50', {}, orgId),
          apiFetch<any>('/inventory/alerts/low-stock', {}, orgId),
          apiFetch<any>('/inventory/reports', {}, orgId),
          apiFetch<any[]>('/inventory/availability', {}, orgId),
          apiFetch<any[]>('/inventory/reservations', {}, orgId),
          apiFetch<any>('/inventory/valuation', {}, orgId),
          apiFetch<any>('/inventory/intelligence', {}, orgId),
          apiFetch<any>('/inventory/reorder-recommendations', {}, orgId)
        ]);

        if (storesRes.success && storesRes.data) {
          setStores(storesRes.data);
          if (storesRes.data.length > 0 && !skuStoreId) {
            setSkuStoreId(storesRes.data[0].id);
            setTrfStoreId(storesRes.data[0].id);
          }
        }
        if (dashRes.success && dashRes.data) setDashboardData(dashRes.data);
        if (whRes.success && whRes.data) {
          setWarehouses(whRes.data);
          const activeWh = whRes.data.filter((w) => w.status === 'ACTIVE');
          if (activeWh.length > 0 && !skuWarehouseId) {
            setSkuWarehouseId(activeWh[0]._id);
            setRcvWarehouseId(activeWh[0]._id);
            setTrfSourceWhId(activeWh[0]._id);
            if (activeWh.length > 1) setTrfDestWhId(activeWh[1]._id);
          }
        }
        if (itemsRes.success && itemsRes.data) setStockItems(itemsRes.data);
        if (movRes.success && movRes.data) setMovements(movRes.data);
        if (trfRes.success && trfRes.data) setTransfers(trfRes.data);
        if (poRes.success && poRes.data) {
          const allPos: PurchaseOrderItem[] = Array.isArray(poRes.data) ? poRes.data : poRes.data.items || [];
          setReceivablePOs(
            allPos.filter((po) =>
              ['SUBMITTED_TO_SUPPLIER', 'CONFIRMED', 'PARTIALLY_FULFILLED'].includes(po.status)
            )
          );
        }
        if (alertsRes.success && alertsRes.data) setLowStockAlerts(alertsRes.data);
        if (repRes.success && repRes.data) setReportsData(repRes.data);
        if (availRes.success && availRes.data) setAvailabilityList(availRes.data);
        if (resvRes.success && resvRes.data) setReservationsList(resvRes.data);
        if (valRes.success && valRes.data) setValuationData(valRes.data);
        if (intelRes.success && intelRes.data) setIntelligenceData(intelRes.data);
        if (recRes.success && recRes.data) setReorderRecs(recRes.data);
      } catch (err: any) {
        setError(err?.message || 'Failed to load inventory telemetry.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [orgId, skuStoreId, skuWarehouseId]
  );

  useEffect(() => {
    if (orgId) loadAll();
  }, [orgId, loadAll]);

  const openWarehouseDetail = async (whId: string) => {
    if (!orgId) return;
    setError(null);
    const res = await apiFetch<any>(`/inventory/warehouses/${whId}`, {}, orgId);
    if (res.success && res.data) {
      setSelectedWarehouseDetail(res.data);
      setActiveTab('warehouseDetail');
    } else {
      setError(res.error?.message || 'Failed to load warehouse details');
    }
  };

  const handleCreateWarehouse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orgId) return;
    setSavingWarehouse(true);
    setError(null);
    const res = await apiFetch<WarehouseItem>(
      '/inventory/warehouses',
      {
        method: 'POST',
        body: JSON.stringify({
          code: whCode.trim().toUpperCase(),
          name: whName.trim(),
          country: whCountry.trim().toUpperCase(),
          city: whCity.trim(),
          address: whAddress.trim() || undefined,
          warehouseType: whType,
          capacity: whCapacity ? parseInt(whCapacity, 10) : null,
          managerName: whManagerName.trim() || undefined
        })
      },
      orgId
    );
    setSavingWarehouse(false);
    if (res.success) {
      setShowCreateWarehouseModal(false);
      setWhCode('');
      setWhName('');
      setWhCity('');
      setWhAddress('');
      setWhCapacity('');
      setWhManagerName('');
      setSuccessMsg('Warehouse created successfully.');
      loadAll(true);
    } else {
      setError(res.error?.message || 'Failed to create warehouse.');
    }
  };

  const handleToggleWarehouseStatus = async (wh: WarehouseItem) => {
    if (!orgId) return;
    const nextStatus = wh.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    const res = await apiFetch(
      `/inventory/warehouses/${wh._id}`,
      { method: 'PATCH', body: JSON.stringify({ status: nextStatus }) },
      orgId
    );
    if (res.success) {
      setSuccessMsg(`Warehouse ${wh.name} marked ${nextStatus}.`);
      loadAll(true);
    } else {
      setError(res.error?.message || 'Failed to update warehouse status.');
    }
  };

  const handleRegisterSku = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orgId) return;
    setSavingSku(true);
    setError(null);
    const res = await apiFetch(
      '/inventory/items',
      {
        method: 'POST',
        body: JSON.stringify({
          storeId: skuStoreId,
          warehouseId: skuWarehouseId,
          sku: skuCode.trim(),
          productVariantId: skuVariant.trim() || undefined,
          reorderThreshold: parseInt(skuThreshold, 10) || 10,
          unitCost: parseFloat(skuUnitCost) || 0,
          currency: skuCurrency
        })
      },
      orgId
    );
    setSavingSku(false);
    if (res.success) {
      setShowRegisterSkuModal(false);
      setSkuCode('');
      setSkuVariant('');
      setSuccessMsg('SKU registered at 0 available units (awaiting verified goods receipt).');
      loadAll(true);
    } else {
      setError(res.error?.message || 'Failed to register SKU.');
    }
  };

  const handleManualAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orgId || !adjustItem) return;
    setSavingAdjust(true);
    setError(null);
    const res = await apiFetch(
      '/inventory/adjust',
      {
        method: 'POST',
        body: JSON.stringify({
          inventoryItemId: adjustItem._id,
          movementKey: `ADJ-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          movementType: adjustType,
          quantityDelta: parseInt(adjustDelta, 10),
          reason: adjustReason.trim()
        })
      },
      orgId
    );
    setSavingAdjust(false);
    if (res.success) {
      setShowAdjustModal(false);
      setAdjustDelta('0');
      setAdjustReason('');
      setSuccessMsg('Authorized inventory adjustment recorded in immutable ledger.');
      loadAll(true);
    } else {
      setError(res.error?.message || 'Manual adjustment failed or unauthorized.');
    }
  };

  const handleReceivePO = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orgId || !rcvPoId) return;
    setSubmittingReceipt(true);
    setError(null);
    const res = await apiFetch(
      '/inventory/receive-po',
      {
        method: 'POST',
        body: JSON.stringify({
          purchaseOrderId: rcvPoId,
          warehouseId: rcvWarehouseId || undefined,
          receiptKey: `RCV-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          acceptedQuantity: parseInt(rcvAccepted, 10) || 0,
          damagedQuantity: parseInt(rcvDamaged, 10) || 0,
          missingQuantity: parseInt(rcvMissing, 10) || 0,
          inspectionNotes: rcvNotes.trim() || undefined
        })
      },
      orgId
    );
    setSubmittingReceipt(false);
    if (res.success) {
      setRcvAccepted('0');
      setRcvDamaged('0');
      setRcvMissing('0');
      setRcvNotes('');
      setSuccessMsg('Verified goods receipt recorded. Only accepted quantity added to available stock.');
      loadAll(true);
    } else {
      setError(res.error?.message || 'Failed to record goods receipt.');
    }
  };

  const handleCreateTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orgId) return;
    setSavingTransfer(true);
    setError(null);
    const res = await apiFetch(
      '/inventory/transfers',
      {
        method: 'POST',
        body: JSON.stringify({
          storeId: trfStoreId,
          sourceWarehouseId: trfSourceWhId,
          destinationWarehouseId: trfDestWhId,
          sku: trfSku.trim(),
          quantity: parseInt(trfQty, 10) || 1,
          reason: trfReason.trim(),
          submitForApproval: true,
          idempotencyKey: `TRF-REQ-${Date.now()}`
        })
      },
      orgId
    );
    setSavingTransfer(false);
    if (res.success) {
      setShowCreateTransferModal(false);
      setTrfSku('');
      setTrfQty('1');
      setTrfReason('');
      setSuccessMsg('Warehouse transfer submitted for management approval.');
      loadAll(true);
    } else {
      setError(res.error?.message || 'Failed to create warehouse transfer.');
    }
  };

  const handleReviewTransfer = async (transferId: string, action: 'APPROVE' | 'REJECT') => {
    if (!orgId) return;
    const res = await apiFetch(
      `/inventory/transfers/${transferId}/review`,
      {
        method: 'POST',
        body: JSON.stringify({
          action,
          reason: action === 'APPROVE' ? 'Approved transfer by authorized manager' : 'Rejected transfer request'
        })
      },
      orgId
    );
    if (res.success) {
      setSuccessMsg(`Transfer ${action === 'APPROVE' ? 'approved' : 'rejected'}.`);
      loadAll(true);
    } else {
      setError(res.error?.message || 'Failed to review transfer.');
    }
  };

  const handleDispatchTransfer = async (transferId: string) => {
    if (!orgId) return;
    const res = await apiFetch(
      `/inventory/transfers/${transferId}/dispatch`,
      {
        method: 'POST',
        body: JSON.stringify({ notes: 'Dispatched from source warehouse' })
      },
      orgId
    );
    if (res.success) {
      setSuccessMsg('Transfer dispatched. Destination stock marked IN_TRANSIT (not yet available).');
      loadAll(true);
    } else {
      setError(res.error?.message || 'Failed to dispatch transfer.');
    }
  };

  const handleReceiveTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orgId || !activeTransfer) return;
    setReceivingTransfer(true);
    setError(null);
    const res = await apiFetch(
      `/inventory/transfers/${activeTransfer._id}/receive`,
      {
        method: 'POST',
        body: JSON.stringify({
          receiptKey: `TRF-RCV-${Date.now()}`,
          acceptedQuantity: parseInt(trfRcvAccepted, 10) || 0,
          damagedQuantity: parseInt(trfRcvDamaged, 10) || 0,
          missingQuantity: parseInt(trfRcvMissing, 10) || 0,
          notes: trfRcvNotes.trim() || undefined
        })
      },
      orgId
    );
    setReceivingTransfer(false);
    if (res.success) {
      setShowReceiveTransferModal(false);
      setActiveTransfer(null);
      setSuccessMsg('Transfer receipt confirmed. Destination available inventory updated.');
      loadAll(true);
    } else {
      setError(res.error?.message || 'Failed to confirm transfer receipt.');
    }
  };

  const handleCreateReservation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orgId || !resvItemId) return;
    setSavingResv(true);
    setError(null);
    const res = await apiFetch(
      '/inventory/reservations',
      {
        method: 'POST',
        body: JSON.stringify({
          inventoryItemId: resvItemId,
          orderReference: resvOrderRef.trim(),
          reservationKey: `RESV-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          quantity: parseInt(resvQty, 10) || 1,
          notes: resvNotes.trim() || undefined
        })
      },
      orgId
    );
    setSavingResv(false);
    if (res.success) {
      setShowReserveModal(false);
      setResvOrderRef('');
      setResvQty('1');
      setResvNotes('');
      setSuccessMsg('Stock reserved atomically.');
      loadAll(true);
    } else {
      setError(res.error?.message || 'Failed to reserve stock.');
    }
  };

  const handleReservationAction = async (resvId: string, action: 'fulfill' | 'release' | 'cancel') => {
    if (!orgId) return;
    const key = `${action.toUpperCase()}-${Date.now()}`;
    const body =
      action === 'fulfill'
        ? { fulfillmentKey: key, notes: 'Fulfilled reservation' }
        : { actionKey: key, reason: `Reservation ${action}ed by operator` };
    const res = await apiFetch(`/inventory/reservations/${resvId}/${action}`, { method: 'POST', body: JSON.stringify(body) }, orgId);
    if (res.success) {
      setSuccessMsg(`Reservation ${action}ed.`);
      loadAll(true);
    } else {
      setError(res.error?.message || `Failed to ${action} reservation.`);
    }
  };

  const getStatusBadgeVariant = (status: string): 'success' | 'warning' | 'danger' | 'outline' | 'default' => {
    if (status === 'IN_STOCK' || status === 'ACTIVE' || status === 'RECEIVED' || status === 'APPROVED') return 'success';
    if (status === 'LOW_STOCK' || status === 'PENDING_APPROVAL' || status === 'DISPATCHED' || status === 'IN_TRANSIT' || status === 'RESERVED')
      return 'warning';
    if (status === 'OUT_OF_STOCK' || status === 'DAMAGED' || status === 'REJECTED' || status === 'CANCELLED' || status === 'INACTIVE')
      return 'danger';
    return 'outline';
  };

  const filteredStock = stockItems.filter((it) => {
    const whId = typeof it.warehouseId === 'object' && it.warehouseId ? it.warehouseId._id : it.warehouseId;
    if (stockWarehouseFilter !== 'ALL' && whId !== stockWarehouseFilter) return false;
    if (stockStatusFilter !== 'ALL' && it.stockStatus !== stockStatusFilter) return false;
    if (stockSearch.trim()) {
      const q = stockSearch.trim().toLowerCase();
      if (!it.sku.toLowerCase().includes(q) && !(it.productVariantId || '').toLowerCase().includes(q)) return false;
    }
    return true;
  });

  const filteredMovements = movements.filter((m) =>
    movementTypeFilter === 'ALL' ? true : m.movementType === movementTypeFilter
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-text flex items-center gap-2">
            <Boxes className="h-5 w-5 text-primary" />
            <span>Inventory &amp; Warehouse Management</span>
          </h1>
          <p className="text-xs text-muted mt-0.5">
            Multi-warehouse physical stock ledger, immutable movement history, verified PO receiving, and controlled transfers.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Button variant="outline" size="sm" onClick={() => loadAll(true)} disabled={refreshing} className="gap-1.5 text-xs">
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
          <Button variant="outline" size="sm" onClick={() => setShowRegisterSkuModal(true)} className="gap-1.5 text-xs">
            <Package className="h-3.5 w-3.5" />
            Register SKU
          </Button>
          <Button size="sm" onClick={() => setShowCreateWarehouseModal(true)} className="gap-1.5 text-xs">
            <Plus className="h-3.5 w-3.5" />
            Add Warehouse
          </Button>
        </div>
      </div>

      {/* Feedback Banners */}
      {error && (
        <div className="rounded-lg border border-danger/30 bg-danger/10 p-3 flex items-center justify-between text-xs text-danger">
          <span>{error}</span>
          <Button variant="ghost" size="sm" onClick={() => setError(null)} className="h-6 text-danger">
            Dismiss
          </Button>
        </div>
      )}
      {successMsg && (
        <div className="rounded-lg border border-success/30 bg-success/10 p-3 flex items-center justify-between text-xs text-success">
          <span>{successMsg}</span>
          <Button variant="ghost" size="sm" onClick={() => setSuccessMsg(null)} className="h-6 text-success">
            Dismiss
          </Button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="border-b border-border/80 flex items-center space-x-1 overflow-x-auto pb-px scrollbar-none">
        {[
          { id: 'dashboard', label: 'Stock Overview', icon: BarChart3 },
          { id: 'availability', label: `Stock Availability (${availabilityList.length})`, icon: Boxes },
          { id: 'reservations', label: `Reservations (${reservationsList.length})`, icon: PackageCheck },
          { id: 'valuation', label: 'Inventory Valuation', icon: SlidersHorizontal },
          { id: 'alerts', label: `Low Stock Alerts (${lowStockAlerts?.totalAlerts || 0})`, icon: AlertTriangle },
          { id: 'slowMoving', label: `Slow-Moving (${intelligenceData?.slowMovingItems?.length || 0})`, icon: History },
          { id: 'recommendations', label: `Reorder Recs (${reorderRecs?.totalRecommendations || 0})`, icon: Plus },
          { id: 'discrepancies', label: 'Discrepancies', icon: ShieldAlert },
          { id: 'warehouses', label: `Warehouses (${warehouses.length})`, icon: Building2 },
          {
            id: 'warehouseDetail',
            label: selectedWarehouseDetail ? `WH: ${selectedWarehouseDetail.warehouse?.code}` : 'Warehouse Details',
            icon: MapPin,
            disabled: !selectedWarehouseDetail
          },
          { id: 'stock', label: `Stock Listing (${stockItems.length})`, icon: Package },
          { id: 'movements', label: `Movements (${movements.length})`, icon: History },
          { id: 'receiving', label: `Goods Receiving (${receivablePOs.length})`, icon: PackageCheck },
          { id: 'transfers', label: `Transfers (${transfers.length})`, icon: ArrowLeftRight },
          { id: 'reports', label: 'Inventory Reports', icon: SlidersHorizontal }
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as ActiveTab)}
              disabled={tab.disabled}
              className={`flex items-center space-x-1.5 px-3 py-2 text-xs font-medium border-b-2 transition-all whitespace-nowrap ${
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

      {/* ========================================================================= */}
      {/* 1. INVENTORY DASHBOARD                                                    */}
      {/* ========================================================================= */}
      {activeTab === 'dashboard' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3.5">
            <Card>
              <CardContent className="p-4">
                <span className="text-[10px] font-medium text-muted uppercase tracking-wider block">Active Warehouses</span>
                <span className="text-2xl font-bold text-text mt-1 block">{dashboardData?.warehouses?.active ?? 0}</span>
                <span className="text-[10px] text-muted mt-1 block">{dashboardData?.warehouses?.total ?? 0} total facilities</span>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <span className="text-[10px] font-medium text-muted uppercase tracking-wider block">Available Stock</span>
                <span className="text-2xl font-bold text-success mt-1 block">{dashboardData?.inventory?.totalAvailableUnits ?? 0}</span>
                <span className="text-[10px] text-muted mt-1 block">Verified received units</span>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <span className="text-[10px] font-medium text-muted uppercase tracking-wider block">Reserved Units</span>
                <span className="text-2xl font-bold text-primary mt-1 block">{dashboardData?.inventory?.totalReservedUnits ?? 0}</span>
                <span className="text-[10px] text-muted mt-1 block">Allocated to orders</span>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <span className="text-[10px] font-medium text-muted uppercase tracking-wider block">Incoming / Transit</span>
                <span className="text-2xl font-bold text-warning mt-1 block">
                  {(dashboardData?.inventory?.totalIncomingUnits ?? 0) + (dashboardData?.inventory?.totalInTransitUnits ?? 0)}
                </span>
                <span className="text-[10px] text-muted mt-1 block">Not yet sellable</span>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <span className="text-[10px] font-medium text-muted uppercase tracking-wider block">Damaged Units</span>
                <span className="text-2xl font-bold text-danger mt-1 block">{dashboardData?.inventory?.totalDamagedUnits ?? 0}</span>
                <span className="text-[10px] text-muted mt-1 block">Quarantined stock</span>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <span className="text-[10px] font-medium text-muted uppercase tracking-wider block">Low / Out Alerts</span>
                <span className="text-2xl font-bold text-danger mt-1 block">{lowStockAlerts?.totalAlerts ?? 0}</span>
                <span className="text-[10px] text-muted mt-1 block">Advisory suggestions</span>
              </CardContent>
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <Card className="lg:col-span-2">
              <CardHeader className="pb-3">
                <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted flex items-center justify-between">
                  <span>Recent Immutable Stock Movements</span>
                  <Button variant="ghost" size="sm" onClick={() => setActiveTab('movements')} className="h-6 text-xs text-primary">
                    View Full Ledger
                  </Button>
                </CardTitle>
              </CardHeader>
              <CardContent>
                {loading ? (
                  <p className="text-xs text-muted py-6 text-center">Loading inventory ledger...</p>
                ) : movements.length === 0 ? (
                  <div className="border border-dashed border-border rounded-lg p-8 text-center text-xs text-muted space-y-2">
                    <p>No inventory movements recorded yet.</p>
                    <p>Available inventory increases only after verified goods receipt from an approved, submitted Purchase Order.</p>
                  </div>
                ) : (
                  <div className="divide-y divide-border/60 text-xs">
                    {movements.slice(0, 6).map((m) => (
                      <div key={m._id} className="py-2.5 flex items-center justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-semibold text-text">{m.sku}</span>
                            <Badge variant="outline" className="text-[9px]">{m.movementType}</Badge>
                          </div>
                          <p className="text-[11px] text-muted mt-0.5">{m.reason}</p>
                        </div>
                        <div className="text-right font-mono">
                          <div className={m.quantity >= 0 ? 'text-success font-bold' : 'text-danger font-bold'}>
                            {m.quantity >= 0 ? `+${m.quantity}` : m.quantity}
                          </div>
                          <div className="text-[10px] text-muted">
                            {m.previousQuantity} &rarr; {m.newQuantity}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted">
                  Stock Control Integrity Rules
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 text-xs text-muted">
                <div className="p-2.5 rounded bg-surface/60 border border-border/60">
                  <span className="font-semibold text-text block">Verified Receipt Gate</span>
                  <p className="text-[11px] mt-0.5">
                    Approved POs and dispatched shipments never increase available stock until physical receipt is verified.
                  </p>
                </div>
                <div className="p-2.5 rounded bg-surface/60 border border-border/60">
                  <span className="font-semibold text-text block">Immutable Ledger</span>
                  <p className="text-[11px] mt-0.5">
                    Every quantity change appends an immutable movement record with previous/new balances and deduplicated keys.
                  </p>
                </div>
                <div className="p-2.5 rounded bg-surface/60 border border-border/60">
                  <span className="font-semibold text-text block">Zero Automatic Purchasing</span>
                  <p className="text-[11px] mt-0.5">
                    Low-stock alerts and reorder suggestions are advisory only and require explicit human Purchase Order approval.
                  </p>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 2. WAREHOUSE DIRECTORY                                                    */}
      {/* ========================================================================= */}
      {activeTab === 'warehouses' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-text">Warehouse Directory</h3>
              <p className="text-xs text-muted">Manage multi-location facilities, capacity, managers, and store assignments.</p>
            </div>
            <Button size="sm" onClick={() => setShowCreateWarehouseModal(true)} className="gap-1.5 text-xs">
              <Plus className="h-3.5 w-3.5" />
              New Warehouse
            </Button>
          </div>

          <div className="rounded-lg border border-border/80 bg-surface overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[720px]">
              <thead className="bg-surface/80 text-muted uppercase text-[10px] tracking-wider border-b border-border/80">
                <tr>
                  <th className="px-4 py-3 font-medium">Code &amp; Name</th>
                  <th className="px-4 py-3 font-medium">Location</th>
                  <th className="px-4 py-3 font-medium">Type</th>
                  <th className="px-4 py-3 font-medium">Stock Units</th>
                  <th className="px-4 py-3 font-medium">Capacity</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {warehouses.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-muted">
                      No warehouses configured yet. Click &quot;New Warehouse&quot; to register your first fulfillment facility.
                    </td>
                  </tr>
                ) : (
                  warehouses.map((wh) => (
                    <tr key={wh._id} className="hover:bg-background/50 transition-colors">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-text">{wh.name}</div>
                        <div className="text-[10px] font-mono text-muted">{wh.code}</div>
                      </td>
                      <td className="px-4 py-3 text-muted">
                        {wh.city}, {wh.country}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant="outline" className="text-[10px]">{wh.warehouseType.replace(/_/g, ' ')}</Badge>
                      </td>
                      <td className="px-4 py-3 font-mono">
                        <span className="font-bold text-text">{wh.stockSummary?.availableUnits ?? 0}</span>
                        <span className="text-muted text-[10px] ml-1">({wh.stockSummary?.skuCount ?? 0} SKUs)</span>
                      </td>
                      <td className="px-4 py-3 font-mono text-muted">
                        {wh.capacity ? wh.capacity.toLocaleString() : 'Unlimited'}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={getStatusBadgeVariant(wh.status)} className="text-[10px]">{wh.status}</Badge>
                      </td>
                      <td className="px-4 py-3 text-right space-x-1">
                        <Button size="sm" variant="ghost" onClick={() => openWarehouseDetail(wh._id)} className="h-7 text-xs text-primary">
                          Details
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => handleToggleWarehouseStatus(wh)} className="h-7 text-[11px]">
                          {wh.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                        </Button>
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
      {/* 3. WAREHOUSE DETAILS                                                      */}
      {/* ========================================================================= */}
      {activeTab === 'warehouseDetail' && selectedWarehouseDetail && (
        <div className="space-y-5">
          <Card>
            <CardContent className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold text-text">{selectedWarehouseDetail.warehouse.name}</h3>
                  <Badge variant="outline" className="font-mono text-[10px]">{selectedWarehouseDetail.warehouse.code}</Badge>
                  <Badge variant={getStatusBadgeVariant(selectedWarehouseDetail.warehouse.status)} className="text-[10px]">
                    {selectedWarehouseDetail.warehouse.status}
                  </Badge>
                </div>
                <p className="text-xs text-muted mt-1">
                  {selectedWarehouseDetail.warehouse.city}, {selectedWarehouseDetail.warehouse.country} &middot;{' '}
                  {selectedWarehouseDetail.warehouse.warehouseType.replace(/_/g, ' ')} &middot; Manager:{' '}
                  {selectedWarehouseDetail.warehouse.managerName || 'Unassigned'}
                </p>
              </div>
              <div className="flex gap-4 text-xs font-mono">
                <div>
                  <span className="text-muted block text-[10px]">AVAILABLE</span>
                  <span className="font-bold text-success text-base">
                    {selectedWarehouseDetail.valuation?.totalAvailableUnits ?? 0}
                  </span>
                </div>
                <div>
                  <span className="text-muted block text-[10px]">IN TRANSIT</span>
                  <span className="font-bold text-warning text-base">
                    {selectedWarehouseDetail.valuation?.totalInTransitUnits ?? 0}
                  </span>
                </div>
                <div>
                  <span className="text-muted block text-[10px]">DAMAGED</span>
                  <span className="font-bold text-danger text-base">
                    {selectedWarehouseDetail.valuation?.totalDamagedUnits ?? 0}
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>

          <div className="rounded-lg border border-border/80 bg-surface overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[650px]">
              <thead className="bg-surface/80 text-muted uppercase text-[10px] tracking-wider border-b border-border/80">
                <tr>
                  <th className="px-4 py-3 font-medium">SKU</th>
                  <th className="px-4 py-3 font-medium">Available</th>
                  <th className="px-4 py-3 font-medium">Reserved</th>
                  <th className="px-4 py-3 font-medium">In Transit</th>
                  <th className="px-4 py-3 font-medium">Damaged</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {selectedWarehouseDetail.items?.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-6 text-center text-muted">
                      No SKUs currently stored in this warehouse.
                    </td>
                  </tr>
                ) : (
                  selectedWarehouseDetail.items?.map((it: InventoryStockItem) => (
                    <tr key={it._id}>
                      <td className="px-4 py-3 font-mono font-semibold text-text">{it.sku}</td>
                      <td className="px-4 py-3 font-mono font-bold text-success">{it.availableQuantity}</td>
                      <td className="px-4 py-3 font-mono text-text">{it.reservedQuantity}</td>
                      <td className="px-4 py-3 font-mono text-warning">{it.inTransitQuantity}</td>
                      <td className="px-4 py-3 font-mono text-danger">{it.damagedQuantity}</td>
                      <td className="px-4 py-3">
                        <Badge variant={getStatusBadgeVariant(it.stockStatus)} className="text-[10px]">{it.stockStatus}</Badge>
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
      {/* 4. STOCK LISTING                                                          */}
      {/* ========================================================================= */}
      {activeTab === 'stock' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3 items-center justify-between">
            <div className="relative w-full sm:w-72">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted" />
              <Input
                placeholder="Search SKU or variant..."
                value={stockSearch}
                onChange={(e) => setStockSearch(e.target.value)}
                className="pl-8 text-xs h-9"
              />
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto flex-wrap">
              <select
                value={stockWarehouseFilter}
                onChange={(e) => setStockWarehouseFilter(e.target.value)}
                className="bg-surface border border-border text-xs rounded px-2.5 py-1.5 text-text"
              >
                <option value="ALL">All Warehouses</option>
                {warehouses.map((w) => (
                  <option key={w._id} value={w._id}>
                    {w.name} ({w.code})
                  </option>
                ))}
              </select>

              <select
                value={stockStatusFilter}
                onChange={(e) => setStockStatusFilter(e.target.value)}
                className="bg-surface border border-border text-xs rounded px-2.5 py-1.5 text-text"
              >
                <option value="ALL">All Statuses</option>
                <option value="IN_STOCK">IN_STOCK</option>
                <option value="LOW_STOCK">LOW_STOCK</option>
                <option value="OUT_OF_STOCK">OUT_OF_STOCK</option>
                <option value="RESERVED">RESERVED</option>
                <option value="IN_TRANSIT">IN_TRANSIT</option>
                <option value="DAMAGED">DAMAGED</option>
              </select>
            </div>
          </div>

          <div className="rounded-lg border border-border/80 bg-surface overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[820px]">
              <thead className="bg-surface/80 text-muted uppercase text-[10px] tracking-wider border-b border-border/80">
                <tr>
                  <th className="px-4 py-3 font-medium">SKU &amp; Variant</th>
                  <th className="px-4 py-3 font-medium">Warehouse</th>
                  <th className="px-4 py-3 font-medium">Available</th>
                  <th className="px-4 py-3 font-medium">Reserved</th>
                  <th className="px-4 py-3 font-medium">Incoming / Transit</th>
                  <th className="px-4 py-3 font-medium">Damaged</th>
                  <th className="px-4 py-3 font-medium">Threshold</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium text-right">Adjust</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {filteredStock.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-8 text-center text-muted">
                      No inventory records match the selected filters.
                    </td>
                  </tr>
                ) : (
                  filteredStock.map((it) => (
                    <tr key={it._id} className="hover:bg-background/50 transition-colors">
                      <td className="px-4 py-3">
                        <div className="font-mono font-semibold text-text">{it.sku}</div>
                        {it.productVariantId && <div className="text-[10px] text-muted">{it.productVariantId}</div>}
                      </td>
                      <td className="px-4 py-3 text-muted">
                        {typeof it.warehouseId === 'object' && it.warehouseId ? `${it.warehouseId.name} (${it.warehouseId.code})` : 'Store Default'}
                      </td>
                      <td className="px-4 py-3 font-mono font-bold text-success">{it.availableQuantity}</td>
                      <td className="px-4 py-3 font-mono text-text">{it.reservedQuantity}</td>
                      <td className="px-4 py-3 font-mono text-warning">
                        {it.incomingQuantity} / {it.inTransitQuantity}
                      </td>
                      <td className="px-4 py-3 font-mono text-danger">{it.damagedQuantity}</td>
                      <td className="px-4 py-3 font-mono text-muted">{it.reorderThreshold}</td>
                      <td className="px-4 py-3">
                        <Badge variant={getStatusBadgeVariant(it.stockStatus)} className="text-[10px]">
                          {it.stockStatus}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setAdjustItem(it);
                            setShowAdjustModal(true);
                          }}
                          className="h-7 text-[11px]"
                        >
                          Adjust
                        </Button>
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
      {/* 5. STOCK MOVEMENT HISTORY (IMMUTABLE LEDGER)                              */}
      {/* ========================================================================= */}
      {activeTab === 'movements' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <h3 className="text-sm font-semibold text-text">Immutable Inventory Movement Ledger</h3>
              <p className="text-xs text-muted">Append-only audit trail of every stock change across all warehouses.</p>
            </div>
            <select
              value={movementTypeFilter}
              onChange={(e) => setMovementTypeFilter(e.target.value)}
              className="bg-surface border border-border text-xs rounded px-2.5 py-1.5 text-text"
            >
              <option value="ALL">All Movement Types</option>
              <option value="PURCHASE_RECEIVED">PURCHASE_RECEIVED</option>
              <option value="CUSTOMER_ORDER_RESERVED">CUSTOMER_ORDER_RESERVED</option>
              <option value="ORDER_FULFILLED">ORDER_FULFILLED</option>
              <option value="ORDER_CANCELLED">ORDER_CANCELLED</option>
              <option value="RETURN_RECEIVED">RETURN_RECEIVED</option>
              <option value="DAMAGED">DAMAGED</option>
              <option value="MANUAL_ADJUSTMENT">MANUAL_ADJUSTMENT</option>
              <option value="WAREHOUSE_TRANSFER">WAREHOUSE_TRANSFER</option>
            </select>
          </div>

          <div className="rounded-lg border border-border/80 bg-surface overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[800px]">
              <thead className="bg-surface/80 text-muted uppercase text-[10px] tracking-wider border-b border-border/80">
                <tr>
                  <th className="px-4 py-3 font-medium">Timestamp</th>
                  <th className="px-4 py-3 font-medium">Type</th>
                  <th className="px-4 py-3 font-medium">SKU</th>
                  <th className="px-4 py-3 font-medium">Warehouse</th>
                  <th className="px-4 py-3 font-medium">Delta</th>
                  <th className="px-4 py-3 font-medium">Balance</th>
                  <th className="px-4 py-3 font-medium">Reason &amp; Actor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {filteredMovements.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-muted">
                      No movement records logged yet.
                    </td>
                  </tr>
                ) : (
                  filteredMovements.map((m) => (
                    <tr key={m._id} className="hover:bg-background/50">
                      <td className="px-4 py-3 font-mono text-[11px] text-muted whitespace-nowrap">
                        {new Date(m.occurredAt).toLocaleString()}
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant="outline" className="text-[9px]">{m.movementType}</Badge>
                      </td>
                      <td className="px-4 py-3 font-mono font-semibold text-text">{m.sku}</td>
                      <td className="px-4 py-3 text-muted">
                        {typeof m.warehouseId === 'object' && m.warehouseId ? m.warehouseId.name : 'Store Default'}
                      </td>
                      <td className={`px-4 py-3 font-mono font-bold ${m.quantity >= 0 ? 'text-success' : 'text-danger'}`}>
                        {m.quantity >= 0 ? `+${m.quantity}` : m.quantity}
                      </td>
                      <td className="px-4 py-3 font-mono text-muted">
                        {m.previousQuantity} &rarr; <span className="text-text font-semibold">{m.newQuantity}</span>
                      </td>
                      <td className="px-4 py-3 max-w-xs">
                        <div className="text-text truncate">{m.reason}</div>
                        <div className="text-[10px] text-muted">
                          By: {typeof m.performedBy === 'object' ? m.performedBy?.name || m.performedBy?.email : 'Operator'}
                        </div>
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
      {/* 6. GOODS RECEIVING (PHASE 2.8 PO INTEGRATION)                             */}
      {/* ========================================================================= */}
      {activeTab === 'receiving' && (
        <div className="max-w-2xl mx-auto space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <PackageCheck className="h-4 w-4 text-primary" />
                <span>Verified Goods Receiving (Purchase Order Integration)</span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleReceivePO} className="space-y-4">
                <div className="p-3 rounded bg-primary/5 border border-primary/20 text-xs text-text">
                  Only <strong>accepted</strong> physical units increase available warehouse inventory. Damaged and missing units are tracked separately for supplier claims.
                </div>

                <div>
                  <label className="block text-xs font-medium text-text mb-1">Active Submitted Purchase Order *</label>
                  <select
                    required
                    value={rcvPoId}
                    onChange={(e) => setRcvPoId(e.target.value)}
                    className="w-full bg-surface border border-border text-xs rounded px-2.5 py-2 text-text"
                  >
                    <option value="">Select Purchase Order ready for receipt...</option>
                    {receivablePOs.map((po) => {
                      const accounted = po.receivedAcceptedQuantity + po.receivedDamagedQuantity + po.receivedMissingQuantity;
                      const rem = Math.max(0, po.quantity - accounted);
                      return (
                        <option key={po._id} value={po._id}>
                          {po.poNumber} &mdash; SKU: {po.sku} ({rem} of {po.quantity} remaining) [{po.status}]
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-text mb-1">Receiving Warehouse</label>
                  <select
                    value={rcvWarehouseId}
                    onChange={(e) => setRcvWarehouseId(e.target.value)}
                    className="w-full bg-surface border border-border text-xs rounded px-2.5 py-2 text-text"
                  >
                    <option value="">Store Default Ledger</option>
                    {warehouses
                      .filter((w) => w.status === 'ACTIVE')
                      .map((w) => (
                        <option key={w._id} value={w._id}>
                          {w.name} ({w.code} &mdash; {w.city}, {w.country})
                        </option>
                      ))}
                  </select>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-success mb-1">Accepted Qty *</label>
                    <Input type="number" min="0" required value={rcvAccepted} onChange={(e) => setRcvAccepted(e.target.value)} className="text-xs" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-danger mb-1">Damaged Qty</label>
                    <Input type="number" min="0" value={rcvDamaged} onChange={(e) => setRcvDamaged(e.target.value)} className="text-xs" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-warning mb-1">Missing Qty</label>
                    <Input type="number" min="0" value={rcvMissing} onChange={(e) => setRcvMissing(e.target.value)} className="text-xs" />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-text mb-1">Inspection Notes</label>
                  <Input
                    placeholder="Packaging condition, batch verification notes..."
                    value={rcvNotes}
                    onChange={(e) => setRcvNotes(e.target.value)}
                    className="text-xs"
                  />
                </div>

                <Button type="submit" disabled={submittingReceipt || !rcvPoId} className="w-full text-xs">
                  {submittingReceipt ? 'Recording Verified Receipt...' : 'Confirm Physical Goods Receipt'}
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 7. WAREHOUSE TRANSFERS                                                    */}
      {/* ========================================================================= */}
      {activeTab === 'transfers' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-text">Warehouse Transfers</h3>
              <p className="text-xs text-muted">
                Approval-gated stock transfers. Destination inventory increases only upon confirmed receipt.
              </p>
            </div>
            <Button size="sm" onClick={() => setShowCreateTransferModal(true)} className="gap-1.5 text-xs">
              <Plus className="h-3.5 w-3.5" />
              Initiate Transfer
            </Button>
          </div>

          <div className="rounded-lg border border-border/80 bg-surface overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[780px]">
              <thead className="bg-surface/80 text-muted uppercase text-[10px] tracking-wider border-b border-border/80">
                <tr>
                  <th className="px-4 py-3 font-medium">Transfer #</th>
                  <th className="px-4 py-3 font-medium">Route</th>
                  <th className="px-4 py-3 font-medium">SKU &amp; Qty</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Receipt Outcome</th>
                  <th className="px-4 py-3 font-medium text-right">Workflow Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {transfers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-muted">
                      No warehouse transfers recorded yet.
                    </td>
                  </tr>
                ) : (
                  transfers.map((trf) => {
                    const srcName = typeof trf.sourceWarehouseId === 'object' ? trf.sourceWarehouseId.name : trf.sourceWarehouseId;
                    const dstName = typeof trf.destinationWarehouseId === 'object' ? trf.destinationWarehouseId.name : trf.destinationWarehouseId;
                    return (
                      <tr key={trf._id} className="hover:bg-background/50">
                        <td className="px-4 py-3 font-mono font-semibold text-text">{trf.transferNumber}</td>
                        <td className="px-4 py-3 text-muted">
                          {srcName} &rarr; <span className="text-text font-medium">{dstName}</span>
                        </td>
                        <td className="px-4 py-3 font-mono">
                          <span className="font-semibold text-text">{trf.sku}</span> &times; {trf.quantity}
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant={getStatusBadgeVariant(trf.status)} className="text-[10px]">{trf.status}</Badge>
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-muted">
                          {trf.status === 'RECEIVED'
                            ? `${trf.acceptedQuantity} acc / ${trf.damagedQuantity} dmg / ${trf.missingQuantity} miss`
                            : 'Pending receipt'}
                        </td>
                        <td className="px-4 py-3 text-right space-x-1">
                          {trf.status === 'PENDING_APPROVAL' && (
                            <>
                              <Button size="sm" variant="outline" onClick={() => handleReviewTransfer(trf._id, 'APPROVE')} className="h-7 text-[11px] text-success">
                                <CheckCircle2 className="h-3 w-3 mr-1" /> Approve
                              </Button>
                              <Button size="sm" variant="outline" onClick={() => handleReviewTransfer(trf._id, 'REJECT')} className="h-7 text-[11px] text-danger">
                                <XCircle className="h-3 w-3 mr-1" /> Reject
                              </Button>
                            </>
                          )}
                          {trf.status === 'APPROVED' && (
                            <Button size="sm" variant="outline" onClick={() => handleDispatchTransfer(trf._id)} className="h-7 text-[11px] text-primary">
                              <Truck className="h-3 w-3 mr-1" /> Dispatch
                            </Button>
                          )}
                          {trf.status === 'DISPATCHED' && (
                            <Button
                              size="sm"
                              onClick={() => {
                                setActiveTransfer(trf);
                                setTrfRcvAccepted(String(trf.quantity));
                                setTrfRcvDamaged('0');
                                setTrfRcvMissing('0');
                                setShowReceiveTransferModal(true);
                              }}
                              className="h-7 text-[11px]"
                            >
                              Confirm Receipt
                            </Button>
                          )}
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
      {/* 8. LOW STOCK ALERTS & REORDER SUGGESTIONS                                 */}
      {/* ========================================================================= */}
      {activeTab === 'alerts' && (
        <div className="space-y-4">
          <div className="p-3 rounded-lg border border-warning/30 bg-warning/10 flex items-center gap-2 text-xs text-text">
            <ShieldAlert className="h-4 w-4 text-warning flex-shrink-0" />
            <span>
              {lowStockAlerts?.disclaimer ||
                'Advisory reorder suggestions only. No purchase orders are created automatically.'}
            </span>
          </div>

          <div className="rounded-lg border border-border/80 bg-surface overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[750px]">
              <thead className="bg-surface/80 text-muted uppercase text-[10px] tracking-wider border-b border-border/80">
                <tr>
                  <th className="px-4 py-3 font-medium">Urgency</th>
                  <th className="px-4 py-3 font-medium">SKU</th>
                  <th className="px-4 py-3 font-medium">Warehouse</th>
                  <th className="px-4 py-3 font-medium">Available / Threshold</th>
                  <th className="px-4 py-3 font-medium">Incoming + Transit</th>
                  <th className="px-4 py-3 font-medium">Suggested Reorder Qty</th>
                  <th className="px-4 py-3 font-medium">Advisory Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {!lowStockAlerts || lowStockAlerts.suggestions?.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-muted">
                      No low-stock or out-of-stock alerts at this time.
                    </td>
                  </tr>
                ) : (
                  lowStockAlerts.suggestions.map((s: any) => (
                    <tr key={s.inventoryItemId}>
                      <td className="px-4 py-3">
                        <Badge variant={s.urgency === 'CRITICAL' ? 'danger' : 'warning'} className="text-[10px]">
                          {s.urgency}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 font-mono font-semibold text-text">{s.sku}</td>
                      <td className="px-4 py-3 text-muted">{s.warehouseName}</td>
                      <td className="px-4 py-3 font-mono">
                        <span className="font-bold text-danger">{s.availableQuantity}</span> / {s.reorderThreshold}
                      </td>
                      <td className="px-4 py-3 font-mono text-warning">{s.incomingQuantity + s.inTransitQuantity}</td>
                      <td className="px-4 py-3 font-mono font-bold text-primary">{s.suggestedReorderQuantity} units</td>
                      <td className="px-4 py-3 text-muted text-[11px]">{s.reason}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 9. INVENTORY REPORTS (VALUATION, AGING, WAREHOUSE SUMMARY, DISCREPANCY)   */}
      {/* ========================================================================= */}
      {activeTab === 'reports' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted">
                  Inventory Valuation by Currency
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {reportsData && Object.keys(reportsData.valuation?.valuationByCurrency || {}).length > 0 ? (
                  Object.entries(reportsData.valuation.valuationByCurrency).map(([curr, val]: [string, any]) => (
                    <div key={curr} className="p-3 rounded bg-surface/60 border border-border/60 space-y-1 font-mono">
                      <div className="flex justify-between font-bold text-text">
                        <span>{curr} Available Stock Value:</span>
                        <span className="text-success">{curr} {val.availableValue.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between text-muted text-[11px]">
                        <span>Reserved Value:</span>
                        <span>{curr} {val.reservedValue.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between text-muted text-[11px]">
                        <span>In-Transit Value:</span>
                        <span>{curr} {val.inTransitValue.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between text-danger text-[11px]">
                        <span>Damaged Loss Value:</span>
                        <span>{curr} {val.damagedValue.toFixed(2)}</span>
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="text-muted py-4 text-center">No valued stock recorded yet.</p>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted">
                  Stock Aging Breakdown
                </CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-2.5 text-xs">
                {[
                  { label: '0-30 Days (Fresh)', data: reportsData?.aging?.buckets?.fresh_0_30_days, cls: 'text-success' },
                  { label: '31-60 Days (Aging)', data: reportsData?.aging?.buckets?.aging_31_60_days, cls: 'text-text' },
                  { label: '61-90 Days (Slow)', data: reportsData?.aging?.buckets?.slow_61_90_days, cls: 'text-warning' },
                  { label: '90+ Days (Stale)', data: reportsData?.aging?.buckets?.stale_over_90_days, cls: 'text-danger' }
                ].map((b) => (
                  <div key={b.label} className="p-2.5 rounded bg-surface/60 border border-border/60">
                    <span className="text-[10px] text-muted block">{b.label}</span>
                    <span className={`text-base font-bold font-mono ${b.cls}`}>{b.data?.units ?? 0} units</span>
                    <span className="text-[10px] text-muted block">{b.data?.itemCount ?? 0} SKUs</span>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted">
                Inventory Discrepancy Summary
              </CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded bg-surface/60 border border-border/60">
                <span className="text-[10px] text-muted uppercase block">Damaged Units on Receipts</span>
                <span className="text-xl font-bold font-mono text-danger mt-1 block">
                  {reportsData?.discrepancies?.totalDamagedOnReceipts ?? 0}
                </span>
              </div>
              <div className="p-3 rounded bg-surface/60 border border-border/60">
                <span className="text-[10px] text-muted uppercase block">Missing Units on Receipts</span>
                <span className="text-xl font-bold font-mono text-warning mt-1 block">
                  {reportsData?.discrepancies?.totalMissingOnReceipts ?? 0}
                </span>
              </div>
              <div className="p-3 rounded bg-surface/60 border border-border/60">
                <span className="text-[10px] text-muted uppercase block">Net Manual Adjustment Delta</span>
                <span className="text-xl font-bold font-mono text-text mt-1 block">
                  {reportsData?.discrepancies?.netManualAdjustmentDelta ?? 0}
                </span>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* ========================================================================= */}
      {/* PHASE 2.10 VIEWS: AVAILABILITY, RESERVATIONS, VALUATION, SLOW-MOVING, RECS, DISCREPANCIES */}
      {/* ========================================================================= */}
      {activeTab === 'availability' && (
        <div className="space-y-4">
          <div className="p-3 rounded-lg border border-primary/20 bg-primary/5 text-xs text-text">
            <strong>Availability Formula:</strong> Available Stock = Physical Stock &minus; Reserved Stock &minus; Damaged Stock. Incoming and In-Transit stock are excluded.
          </div>
          <div className="rounded-lg border border-border/80 bg-surface overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[760px]">
              <thead className="bg-surface/80 text-muted uppercase text-[10px] tracking-wider border-b border-border/80">
                <tr>
                  <th className="px-4 py-3 font-medium">SKU</th>
                  <th className="px-4 py-3 font-medium">Warehouse</th>
                  <th className="px-4 py-3 font-medium">Physical</th>
                  <th className="px-4 py-3 font-medium">Reserved</th>
                  <th className="px-4 py-3 font-medium">Damaged</th>
                  <th className="px-4 py-3 font-medium">Available</th>
                  <th className="px-4 py-3 font-medium">Incoming</th>
                  <th className="px-4 py-3 font-medium">In-Transit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {availabilityList.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-muted">No stock records available.</td>
                  </tr>
                ) : (
                  availabilityList.map((row) => (
                    <tr key={row.inventoryItemId} className="hover:bg-background/50">
                      <td className="px-4 py-3 font-mono font-semibold text-text">{row.sku}</td>
                      <td className="px-4 py-3 text-muted">{row.warehouseId?.name || 'Store Default'}</td>
                      <td className="px-4 py-3 font-mono text-text">{row.physicalStock}</td>
                      <td className="px-4 py-3 font-mono text-primary">{row.reservedStock}</td>
                      <td className="px-4 py-3 font-mono text-danger">{row.damagedStock}</td>
                      <td className="px-4 py-3 font-mono font-bold text-success">{row.availableStock}</td>
                      <td className="px-4 py-3 font-mono text-warning">{row.incomingStock}</td>
                      <td className="px-4 py-3 font-mono text-warning">{row.inTransitStock}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'reservations' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-text">Stock Reservation Management</h3>
              <p className="text-xs text-muted">Atomic order reservations preventing overselling.</p>
            </div>
            <Button size="sm" onClick={() => setShowReserveModal(true)} className="gap-1.5 text-xs">
              <Plus className="h-3.5 w-3.5" />
              Reserve Stock
            </Button>
          </div>
          <div className="rounded-lg border border-border/80 bg-surface overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[780px]">
              <thead className="bg-surface/80 text-muted uppercase text-[10px] tracking-wider border-b border-border/80">
                <tr>
                  <th className="px-4 py-3 font-medium">Order Ref</th>
                  <th className="px-4 py-3 font-medium">SKU</th>
                  <th className="px-4 py-3 font-medium">Warehouse</th>
                  <th className="px-4 py-3 font-medium">Reserved / Fulfilled</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {reservationsList.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-muted">No stock reservations recorded.</td>
                  </tr>
                ) : (
                  reservationsList.map((r) => (
                    <tr key={r._id} className="hover:bg-background/50">
                      <td className="px-4 py-3 font-mono font-semibold text-text">{r.orderReference}</td>
                      <td className="px-4 py-3 font-mono text-text">{r.sku}</td>
                      <td className="px-4 py-3 text-muted">{r.warehouseId?.name || 'Store Default'}</td>
                      <td className="px-4 py-3 font-mono">
                        {r.quantity} / <span className="text-success">{r.fulfilledQuantity}</span>
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={getStatusBadgeVariant(r.status)} className="text-[10px]">{r.status}</Badge>
                      </td>
                      <td className="px-4 py-3 text-right space-x-1">
                        {['ACTIVE', 'PARTIALLY_FULFILLED'].includes(r.status) && (
                          <>
                            <Button size="sm" variant="outline" onClick={() => handleReservationAction(r._id, 'fulfill')} className="h-7 text-[11px] text-success">
                              Fulfill
                            </Button>
                            <Button size="sm" variant="outline" onClick={() => handleReservationAction(r._id, 'release')} className="h-7 text-[11px]">
                              Release
                            </Button>
                            <Button size="sm" variant="outline" onClick={() => handleReservationAction(r._id, 'cancel')} className="h-7 text-[11px] text-danger">
                              Cancel
                            </Button>
                          </>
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

      {activeTab === 'valuation' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted">Warehouse-Level Valuation</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {valuationData?.byWarehouse?.length > 0 ? (
                valuationData.byWarehouse.map((w: any) => (
                  <div key={`${w.warehouseId}-${w.currency}`} className="p-3 rounded bg-surface/60 border border-border/60 flex justify-between items-center">
                    <div>
                      <div className="font-semibold text-text">{w.warehouseName}</div>
                      <div className="text-[11px] text-muted">{w.skuCount} SKUs &middot; {w.quantityOnHand} units on hand</div>
                    </div>
                    <div className="font-mono font-bold text-success">{w.currency} {w.totalInventoryValue.toFixed(2)}</div>
                  </div>
                ))
              ) : (
                <p className="text-muted py-4 text-center">No warehouse valuation data.</p>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted">Store-Level Valuation</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {valuationData?.byStore?.length > 0 ? (
                valuationData.byStore.map((s: any) => (
                  <div key={`${s.storeId}-${s.currency}`} className="p-3 rounded bg-surface/60 border border-border/60 flex justify-between items-center">
                    <div>
                      <div className="font-semibold text-text">{s.storeName}</div>
                      <div className="text-[11px] text-muted">{s.skuCount} SKUs &middot; {s.quantityOnHand} units on hand</div>
                    </div>
                    <div className="font-mono font-bold text-primary">{s.currency} {s.totalInventoryValue.toFixed(2)}</div>
                  </div>
                ))
              ) : (
                <p className="text-muted py-4 text-center">No store valuation data.</p>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {activeTab === 'slowMoving' && (
        <div className="rounded-lg border border-border/80 bg-surface overflow-x-auto">
          <table className="w-full text-left text-xs min-w-[720px]">
            <thead className="bg-surface/80 text-muted uppercase text-[10px] tracking-wider border-b border-border/80">
              <tr>
                <th className="px-4 py-3 font-medium">SKU</th>
                <th className="px-4 py-3 font-medium">Warehouse</th>
                <th className="px-4 py-3 font-medium">Available</th>
                <th className="px-4 py-3 font-medium">Age (Days)</th>
                <th className="px-4 py-3 font-medium">30d Sales</th>
                <th className="px-4 py-3 font-medium">Turnover</th>
                <th className="px-4 py-3 font-medium">Classification</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {!intelligenceData?.slowMovingItems?.length ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-muted">No slow-moving or dead stock detected.</td>
                </tr>
              ) : (
                intelligenceData.slowMovingItems.map((it: any) => (
                  <tr key={it.inventoryItemId}>
                    <td className="px-4 py-3 font-mono font-semibold text-text">{it.sku}</td>
                    <td className="px-4 py-3 text-muted">{it.warehouseName}</td>
                    <td className="px-4 py-3 font-mono text-text">{it.availableStock}</td>
                    <td className="px-4 py-3 font-mono text-muted">{it.ageDays ?? 'UNVERIFIED'}</td>
                    <td className="px-4 py-3 font-mono text-muted">{it.unitsFulfilledLast30Days}</td>
                    <td className="px-4 py-3 font-mono text-muted">
                      {it.inventoryTurnover !== null ? it.inventoryTurnover : 'INSUFFICIENT SALES HISTORY'}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={it.classification === 'DEAD_STOCK' ? 'danger' : 'warning'} className="text-[10px]">
                        {it.classification}
                      </Badge>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === 'recommendations' && (
        <div className="space-y-4">
          <div className="p-3 rounded-lg border border-warning/30 bg-warning/10 flex items-center gap-2 text-xs text-text">
            <ShieldAlert className="h-4 w-4 text-warning flex-shrink-0" />
            <span>{reorderRecs?.disclaimer || 'Draft reorder recommendations only. Purchase Orders are never created automatically.'}</span>
          </div>
          <div className="rounded-lg border border-border/80 bg-surface overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[780px]">
              <thead className="bg-surface/80 text-muted uppercase text-[10px] tracking-wider border-b border-border/80">
                <tr>
                  <th className="px-4 py-3 font-medium">Urgency</th>
                  <th className="px-4 py-3 font-medium">Product / SKU</th>
                  <th className="px-4 py-3 font-medium">Preferred Warehouse</th>
                  <th className="px-4 py-3 font-medium">Suggested Qty</th>
                  <th className="px-4 py-3 font-medium">Expected Landed Cost</th>
                  <th className="px-4 py-3 font-medium">Confidence</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {!reorderRecs?.recommendations?.length ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-muted">No reorder recommendations at this time.</td>
                  </tr>
                ) : (
                  reorderRecs.recommendations.map((rec: any) => (
                    <tr key={rec.inventoryItemId}>
                      <td className="px-4 py-3">
                        <Badge variant={rec.urgency === 'CRITICAL' ? 'danger' : 'warning'} className="text-[10px]">{rec.urgency}</Badge>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-text">{rec.productToReorder}</div>
                        <div className="text-[10px] font-mono text-muted">{rec.sku}</div>
                      </td>
                      <td className="px-4 py-3 text-muted">{rec.preferredWarehouseName}</td>
                      <td className="px-4 py-3 font-mono font-bold text-primary">{rec.suggestedQuantity} units</td>
                      <td className="px-4 py-3 font-mono text-text">
                        {rec.expectedLandedCost !== null ? `${rec.currency} ${rec.expectedLandedCost.toFixed(2)}` : 'UNKNOWN'}
                      </td>
                      <td className="px-4 py-3 font-mono text-text">{rec.evidenceConfidence}%</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'discrepancies' && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <Card>
            <CardContent className="p-4">
              <span className="text-[10px] text-muted uppercase block">Damaged Units on Receipts</span>
              <span className="text-2xl font-bold font-mono text-danger mt-1 block">
                {reportsData?.discrepancies?.totalDamagedOnReceipts ?? 0}
              </span>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <span className="text-[10px] text-muted uppercase block">Missing Units on Receipts</span>
              <span className="text-2xl font-bold font-mono text-warning mt-1 block">
                {reportsData?.discrepancies?.totalMissingOnReceipts ?? 0}
              </span>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <span className="text-[10px] text-muted uppercase block">Net Manual Adjustment Delta</span>
              <span className="text-2xl font-bold font-mono text-text mt-1 block">
                {reportsData?.discrepancies?.netManualAdjustmentDelta ?? 0}
              </span>
            </CardContent>
          </Card>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODALS                                                                    */}
      {/* ========================================================================= */}

      {/* Create Warehouse Modal */}
      <Modal
        isOpen={showCreateWarehouseModal}
        onClose={() => setShowCreateWarehouseModal(false)}
        title="Register Warehouse"
        description="Add a new fulfillment warehouse or 3PL facility for your organization."
      >
        <form onSubmit={handleCreateWarehouse} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-text mb-1">Warehouse Code *</label>
              <Input required placeholder="WH-US-EAST" value={whCode} onChange={(e) => setWhCode(e.target.value)} className="text-xs" />
            </div>
            <div>
              <label className="block text-xs font-medium text-text mb-1">Warehouse Type</label>
              <select value={whType} onChange={(e) => setWhType(e.target.value)} className="w-full bg-surface border border-border text-xs rounded px-2.5 py-2 text-text">
                <option value="OWN_WAREHOUSE">Own Warehouse</option>
                <option value="THIRD_PARTY_3PL">Third Party 3PL</option>
                <option value="FULFILLMENT_CENTER">Fulfillment Center</option>
                <option value="SUPPLIER_WAREHOUSE">Supplier Warehouse</option>
                <option value="RETAIL_BACKROOM">Retail Backroom</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-text mb-1">Warehouse Name *</label>
            <Input required placeholder="New Jersey East Fulfillment Hub" value={whName} onChange={(e) => setWhName(e.target.value)} className="text-xs" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-text mb-1">City *</label>
              <Input required placeholder="Newark" value={whCity} onChange={(e) => setWhCity(e.target.value)} className="text-xs" />
            </div>
            <div>
              <label className="block text-xs font-medium text-text mb-1">Country Code *</label>
              <Input required maxLength={3} placeholder="US" value={whCountry} onChange={(e) => setWhCountry(e.target.value)} className="text-xs" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-text mb-1">Capacity (Optional Units)</label>
              <Input type="number" min="0" placeholder="50000" value={whCapacity} onChange={(e) => setWhCapacity(e.target.value)} className="text-xs" />
            </div>
            <div>
              <label className="block text-xs font-medium text-text mb-1">Warehouse Manager</label>
              <Input placeholder="Alex Rivera" value={whManagerName} onChange={(e) => setWhManagerName(e.target.value)} className="text-xs" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-text mb-1">Street Address</label>
            <Input placeholder="100 Logistics Way" value={whAddress} onChange={(e) => setWhAddress(e.target.value)} className="text-xs" />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-border/80">
            <Button type="button" variant="outline" onClick={() => setShowCreateWarehouseModal(false)}>Cancel</Button>
            <Button type="submit" disabled={savingWarehouse}>{savingWarehouse ? 'Saving...' : 'Create Warehouse'}</Button>
          </div>
        </form>
      </Modal>

      {/* Register SKU Modal */}
      <Modal
        isOpen={showRegisterSkuModal}
        onClose={() => setShowRegisterSkuModal(false)}
        title="Register SKU in Warehouse"
        description="Initializes a zero-balance SKU ledger entry. Stock increases only upon verified receipt."
      >
        <form onSubmit={handleRegisterSku} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-text mb-1">Store *</label>
              <select required value={skuStoreId} onChange={(e) => setSkuStoreId(e.target.value)} className="w-full bg-surface border border-border text-xs rounded px-2.5 py-2 text-text">
                {stores.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-text mb-1">Warehouse *</label>
              <select required value={skuWarehouseId} onChange={(e) => setSkuWarehouseId(e.target.value)} className="w-full bg-surface border border-border text-xs rounded px-2.5 py-2 text-text">
                {warehouses.filter((w) => w.status === 'ACTIVE').map((w) => (
                  <option key={w._id} value={w._id}>{w.name} ({w.code})</option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-text mb-1">SKU *</label>
              <Input required placeholder="LAMP-PRO-BLK" value={skuCode} onChange={(e) => setSkuCode(e.target.value)} className="text-xs" />
            </div>
            <div>
              <label className="block text-xs font-medium text-text mb-1">Variant ID</label>
              <Input placeholder="BLK-PRO" value={skuVariant} onChange={(e) => setSkuVariant(e.target.value)} className="text-xs" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-text mb-1">Reorder Threshold</label>
              <Input type="number" min="0" value={skuThreshold} onChange={(e) => setSkuThreshold(e.target.value)} className="text-xs" />
            </div>
            <div>
              <label className="block text-xs font-medium text-text mb-1">Unit Cost</label>
              <Input type="number" step="0.01" min="0" value={skuUnitCost} onChange={(e) => setSkuUnitCost(e.target.value)} className="text-xs" />
            </div>
            <div>
              <label className="block text-xs font-medium text-text mb-1">Currency</label>
              <Input value={skuCurrency} onChange={(e) => setSkuCurrency(e.target.value)} className="text-xs" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-border/80">
            <Button type="button" variant="outline" onClick={() => setShowRegisterSkuModal(false)}>Cancel</Button>
            <Button type="submit" disabled={savingSku}>{savingSku ? 'Registering...' : 'Register SKU'}</Button>
          </div>
        </form>
      </Modal>

      {/* Manual Adjustment Modal */}
      <Modal
        isOpen={showAdjustModal}
        onClose={() => setShowAdjustModal(false)}
        title={`Authorized Stock Adjustment: ${adjustItem?.sku || ''}`}
        description="Requires OWNER, ADMIN, or MANAGER authorization. Appends an immutable movement entry."
      >
        <form onSubmit={handleManualAdjust} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-text mb-1">Adjustment Type</label>
            <select value={adjustType} onChange={(e) => setAdjustType(e.target.value as any)} className="w-full bg-surface border border-border text-xs rounded px-2.5 py-2 text-text">
              <option value="MANUAL_ADJUSTMENT">MANUAL_ADJUSTMENT (Cycle count +/-)</option>
              <option value="DAMAGED">DAMAGED (Quarantine units from available)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-text mb-1">Quantity Delta (non-zero integer) *</label>
            <Input type="number" required value={adjustDelta} onChange={(e) => setAdjustDelta(e.target.value)} className="text-xs" />
          </div>
          <div>
            <label className="block text-xs font-medium text-text mb-1">Audited Reason *</label>
            <Input required placeholder="Cycle count audit discrepancy #44" value={adjustReason} onChange={(e) => setAdjustReason(e.target.value)} className="text-xs" />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-border/80">
            <Button type="button" variant="outline" onClick={() => setShowAdjustModal(false)}>Cancel</Button>
            <Button type="submit" disabled={savingAdjust}>{savingAdjust ? 'Applying...' : 'Apply Adjustment'}</Button>
          </div>
        </form>
      </Modal>

      {/* Initiate Warehouse Transfer Modal */}
      <Modal
        isOpen={showCreateTransferModal}
        onClose={() => setShowCreateTransferModal(false)}
        title="Initiate Warehouse Transfer"
        description="Submits an inter-warehouse transfer request for approval. Destination stock stays 0 until receipt confirmation."
      >
        <form onSubmit={handleCreateTransfer} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-text mb-1">Store *</label>
            <select required value={trfStoreId} onChange={(e) => setTrfStoreId(e.target.value)} className="w-full bg-surface border border-border text-xs rounded px-2.5 py-2 text-text">
              {stores.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-text mb-1">Source Warehouse *</label>
              <select required value={trfSourceWhId} onChange={(e) => setTrfSourceWhId(e.target.value)} className="w-full bg-surface border border-border text-xs rounded px-2.5 py-2 text-text">
                {warehouses.filter((w) => w.status === 'ACTIVE').map((w) => (
                  <option key={w._id} value={w._id}>{w.name} ({w.code})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-text mb-1">Destination Warehouse *</label>
              <select required value={trfDestWhId} onChange={(e) => setTrfDestWhId(e.target.value)} className="w-full bg-surface border border-border text-xs rounded px-2.5 py-2 text-text">
                {warehouses.filter((w) => w.status === 'ACTIVE').map((w) => (
                  <option key={w._id} value={w._id}>{w.name} ({w.code})</option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-text mb-1">SKU *</label>
              <Input required placeholder="LAMP-PRO-BLK" value={trfSku} onChange={(e) => setTrfSku(e.target.value)} className="text-xs" />
            </div>
            <div>
              <label className="block text-xs font-medium text-text mb-1">Quantity *</label>
              <Input type="number" min="1" required value={trfQty} onChange={(e) => setTrfQty(e.target.value)} className="text-xs" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-text mb-1">Transfer Reason *</label>
            <Input required placeholder="Regional stock rebalancing for West Coast demand" value={trfReason} onChange={(e) => setTrfReason(e.target.value)} className="text-xs" />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-border/80">
            <Button type="button" variant="outline" onClick={() => setShowCreateTransferModal(false)}>Cancel</Button>
            <Button type="submit" disabled={savingTransfer}>{savingTransfer ? 'Submitting...' : 'Submit Transfer Request'}</Button>
          </div>
        </form>
      </Modal>

      {/* Confirm Transfer Receipt Modal */}
      <Modal
        isOpen={showReceiveTransferModal}
        onClose={() => setShowReceiveTransferModal(false)}
        title={`Confirm Receipt: ${activeTransfer?.transferNumber || ''}`}
        description={`Verify received condition for ${activeTransfer?.quantity || 0} units of ${activeTransfer?.sku || ''}.`}
      >
        <form onSubmit={handleReceiveTransfer} className="space-y-3">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-success mb-1">Accepted *</label>
              <Input type="number" min="0" required value={trfRcvAccepted} onChange={(e) => setTrfRcvAccepted(e.target.value)} className="text-xs" />
            </div>
            <div>
              <label className="block text-xs font-medium text-danger mb-1">Damaged</label>
              <Input type="number" min="0" value={trfRcvDamaged} onChange={(e) => setTrfRcvDamaged(e.target.value)} className="text-xs" />
            </div>
            <div>
              <label className="block text-xs font-medium text-warning mb-1">Missing</label>
              <Input type="number" min="0" value={trfRcvMissing} onChange={(e) => setTrfRcvMissing(e.target.value)} className="text-xs" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-text mb-1">Notes</label>
            <Input placeholder="Receiving dock confirmation notes..." value={trfRcvNotes} onChange={(e) => setTrfRcvNotes(e.target.value)} className="text-xs" />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-border/80">
            <Button type="button" variant="outline" onClick={() => setShowReceiveTransferModal(false)}>Cancel</Button>
            <Button type="submit" disabled={receivingTransfer}>{receivingTransfer ? 'Confirming...' : 'Confirm Receipt'}</Button>
          </div>
        </form>
      </Modal>

      {/* Reserve Stock Modal */}
      <Modal
        isOpen={showReserveModal}
        onClose={() => setShowReserveModal(false)}
        title="Reserve Stock for Customer Order"
        description="Atomically reserves available stock to prevent overselling."
      >
        <form onSubmit={handleCreateReservation} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-text mb-1">Inventory Item *</label>
            <select required value={resvItemId} onChange={(e) => setResvItemId(e.target.value)} className="w-full bg-surface border border-border text-xs rounded px-2.5 py-2 text-text">
              <option value="">Select SKU...</option>
              {stockItems.map((it) => (
                <option key={it._id} value={it._id}>
                  {it.sku} (Available: {it.availableQuantity})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-text mb-1">Order Reference *</label>
              <Input required placeholder="ORD-10045" value={resvOrderRef} onChange={(e) => setResvOrderRef(e.target.value)} className="text-xs" />
            </div>
            <div>
              <label className="block text-xs font-medium text-text mb-1">Quantity *</label>
              <Input type="number" min="1" required value={resvQty} onChange={(e) => setResvQty(e.target.value)} className="text-xs" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-text mb-1">Notes</label>
            <Input placeholder="Optional reservation notes..." value={resvNotes} onChange={(e) => setResvNotes(e.target.value)} className="text-xs" />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-border/80">
            <Button type="button" variant="outline" onClick={() => setShowReserveModal(false)}>Cancel</Button>
            <Button type="submit" disabled={savingResv}>{savingResv ? 'Reserving...' : 'Reserve Stock'}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
