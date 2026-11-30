'use client';

import { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { 
  ArrowLeft, 
  Store as StoreIcon, 
  Globe, 
  Power, 
  Settings, 
  RefreshCw, 
  ShieldCheck, 
  Sliders, 
  Clock, 
  CheckCircle2, 
  AlertTriangle,
  Edit,
  DollarSign
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { Store } from '@/types';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Modal } from '@/components/ui/modal';
import { Input } from '@/components/ui/input';
import { Alert } from '@/components/ui/alert';

export default function StoreDetailsPage() {
  const params = useParams();
  const router = useRouter();
  const storeId = params.id as string;

  const [store, setStore] = useState<Store | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Status toggle state
  const [updatingStatus, setUpdatingStatus] = useState(false);

  // Edit Modal State
  const [showEditModal, setShowEditModal] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDomain, setEditDomain] = useState('');
  const [editCountryCode, setEditCountryCode] = useState('US');
  const [editCurrency, setEditCurrency] = useState('USD');
  const [editLanguage, setEditLanguage] = useState('en');
  const [submittingEdit, setSubmittingEdit] = useState(false);

  // Settings update state
  const [publishingApproval, setPublishingApproval] = useState(true);
  const [financialApproval, setFinancialApproval] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);

  const loadStoreDetails = async () => {
    setLoading(true);
    setError(null);
    const orgRaw = localStorage.getItem('elvora_active_org');
    const orgId = orgRaw ? JSON.parse(orgRaw).id : undefined;

    if (!orgId) {
      setLoading(false);
      return;
    }

    const res = await apiFetch<Store>(`/stores/${storeId}`, {}, orgId);
    if (res.success && res.data) {
      setStore(res.data);
      setEditName(res.data.name);
      setEditDomain(res.data.domain || '');
      setEditCountryCode(res.data.market?.countryCode || 'US');
      setEditCurrency(res.data.market?.currency || 'USD');
      setEditLanguage(res.data.market?.language || 'en');
      if (res.data.settings) {
        setPublishingApproval(res.data.settings.approvalRequiredForPublishing ?? true);
        setFinancialApproval(res.data.settings.approvalRequiredForFinancialActions ?? true);
      }
    } else {
      setError(res.error?.message || 'Failed to load store details');
    }
    setLoading(false);
  };

  useEffect(() => {
    if (storeId) {
      loadStoreDetails();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeId]);

  const handleToggleStatus = async () => {
    if (!store) return;
    setUpdatingStatus(true);
    setError(null);
    setSuccessMsg(null);

    const orgRaw = localStorage.getItem('elvora_active_org');
    const orgId = orgRaw ? JSON.parse(orgRaw).id : undefined;

    const newStatus = store.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE';

    const res = await apiFetch(`/stores/${store.id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: newStatus })
    }, orgId);

    setUpdatingStatus(false);

    if (res.success) {
      setSuccessMsg(`Store status transitioned to ${newStatus}.`);
      loadStoreDetails();
    } else {
      setError(res.error?.message || 'Failed to update store status');
    }
  };

  const handleUpdateStore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!store) return;
    setSubmittingEdit(true);
    setError(null);
    setSuccessMsg(null);

    const orgRaw = localStorage.getItem('elvora_active_org');
    const orgId = orgRaw ? JSON.parse(orgRaw).id : undefined;

    const res = await apiFetch<Store>(`/stores/${store.id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        name: editName.trim(),
        domain: editDomain.trim() || undefined,
        market: {
          countryCode: editCountryCode.trim().toUpperCase(),
          currency: editCurrency.trim().toUpperCase(),
          language: editLanguage.trim().toLowerCase(),
          timezone: 'UTC'
        }
      })
    }, orgId);

    setSubmittingEdit(false);

    if (res.success) {
      setShowEditModal(false);
      setSuccessMsg('Store information updated successfully.');
      loadStoreDetails();
    } else {
      setError(res.error?.message || 'Failed to update store');
    }
  };

  const handleSaveSettings = async () => {
    if (!store) return;
    setSavingSettings(true);
    setError(null);
    setSuccessMsg(null);

    const orgRaw = localStorage.getItem('elvora_active_org');
    const orgId = orgRaw ? JSON.parse(orgRaw).id : undefined;

    const res = await apiFetch(`/stores/${store.id}/settings`, {
      method: 'PATCH',
      body: JSON.stringify({
        approvalRequiredForPublishing: publishingApproval,
        approvalRequiredForFinancialActions: financialApproval,
        automationMode: 'HYBRID',
        defaultProfitCurrency: store.market?.currency || 'USD'
      })
    }, orgId);

    setSavingSettings(false);

    if (res.success) {
      setSuccessMsg('Store governance & approval policies saved.');
      loadStoreDetails();
    } else {
      setError(res.error?.message || 'Failed to save store settings');
    }
  };

  if (loading) {
    return (
      <div className="flex h-64 flex-col items-center justify-center space-y-3">
        <RefreshCw className="h-6 w-6 text-primary animate-spin" />
        <span className="text-xs text-muted">Retrieving store specifications...</span>
      </div>
    );
  }

  if (error && !store) {
    return (
      <div className="space-y-4">
        <Link href="/stores" className="text-xs text-muted hover:text-text flex items-center">
          <ArrowLeft className="h-3.5 w-3.5 mr-1" /> Back to Store Fleet
        </Link>
        <Alert variant="danger" title="Store Retrieval Error">
          {error}
        </Alert>
      </div>
    );
  }

  if (!store) return null;

  return (
    <div className="space-y-6">
      {/* Navigation breadcrumb & actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <Link href="/stores" className="text-xs text-muted hover:text-text flex items-center mb-1">
            <ArrowLeft className="h-3.5 w-3.5 mr-1" /> Back to Store Fleet
          </Link>
          <div className="flex items-center space-x-3">
            <h1 className="text-2xl font-bold tracking-tight text-text">{store.name}</h1>
            <Badge variant={store.status === 'ACTIVE' ? 'success' : store.status === 'PAUSED' ? 'warning' : 'default'}>
              {store.status}
            </Badge>
          </div>
          <p className="text-xs text-muted font-mono">ID: {store.id} • Slug: {store.slug}</p>
        </div>

        <div className="flex items-center space-x-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowEditModal(true)}
            className="h-8"
          >
            <Edit className="h-3.5 w-3.5 mr-1.5" />
            Edit Profile
          </Button>
          <Button
            variant={store.status === 'ACTIVE' ? 'outline' : 'default'}
            size="sm"
            onClick={handleToggleStatus}
            disabled={updatingStatus}
            className="h-8"
          >
            <Power className="h-3.5 w-3.5 mr-1.5" />
            {store.status === 'ACTIVE' ? 'Pause Store' : 'Activate Store'}
          </Button>
        </div>
      </div>

      {successMsg && (
        <Alert variant="success" title="Success">
          {successMsg}
        </Alert>
      )}

      {error && (
        <Alert variant="danger" title="Error">
          {error}
        </Alert>
      )}

      {/* Grid: Overview Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Core Specs Card */}
        <Card>
          <CardHeader className="p-5 pb-3">
            <CardTitle className="text-xs font-medium text-muted flex items-center justify-between">
              <span>Platform & Network</span>
              <StoreIcon className="h-4 w-4 text-primary" />
            </CardTitle>
          </CardHeader>
          <CardContent className="p-5 pt-0 space-y-3 text-xs">
            <div className="flex justify-between border-b border-border/60 pb-2">
              <span className="text-muted">Target Platform:</span>
              <span className="font-semibold text-text">{store.platform}</span>
            </div>
            <div className="flex justify-between border-b border-border/60 pb-2">
              <span className="text-muted">Custom Domain:</span>
              <span className="font-mono text-text truncate max-w-[170px]">{store.domain || 'Not configured'}</span>
            </div>
            <div className="flex justify-between border-b border-border/60 pb-2">
              <span className="text-muted">External Store ID:</span>
              <span className="font-mono text-text">{store.externalStoreId || 'None (Pending Sync)'}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-muted">Integration Status:</span>
              <span className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                Not Connected
              </span>
            </div>
          </CardContent>
        </Card>

        {/* Regional Market Card */}
        <Card>
          <CardHeader className="p-5 pb-3">
            <CardTitle className="text-xs font-medium text-muted flex items-center justify-between">
              <span>Regional Market Spec</span>
              <Globe className="h-4 w-4 text-primary" />
            </CardTitle>
          </CardHeader>
          <CardContent className="p-5 pt-0 space-y-3 text-xs">
            <div className="flex justify-between border-b border-border/60 pb-2">
              <span className="text-muted">Country Code:</span>
              <span className="font-semibold text-text">{store.market?.countryCode || 'US'}</span>
            </div>
            <div className="flex justify-between border-b border-border/60 pb-2">
              <span className="text-muted">Operational Currency:</span>
              <span className="font-semibold text-primary">{store.market?.currency || 'USD'}</span>
            </div>
            <div className="flex justify-between border-b border-border/60 pb-2">
              <span className="text-muted">Primary Language:</span>
              <span className="uppercase text-text">{store.market?.language || 'en'}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-muted">Timezone:</span>
              <span className="font-mono text-[11px] text-text">{store.market?.timezone || 'UTC'}</span>
            </div>
          </CardContent>
        </Card>

        {/* Audit & Health Card */}
        <Card>
          <CardHeader className="p-5 pb-3">
            <CardTitle className="text-xs font-medium text-muted flex items-center justify-between">
              <span>Security & Audit State</span>
              <ShieldCheck className="h-4 w-4 text-primary" />
            </CardTitle>
          </CardHeader>
          <CardContent className="p-5 pt-0 space-y-3 text-xs">
            <div className="flex justify-between border-b border-border/60 pb-2">
              <span className="text-muted">Registered On:</span>
              <span className="text-text">{new Date(store.createdAt).toLocaleDateString()}</span>
            </div>
            <div className="flex justify-between border-b border-border/60 pb-2">
              <span className="text-muted">Last Updated:</span>
              <span className="text-text">{new Date(store.updatedAt).toLocaleDateString()}</span>
            </div>
            <div className="flex justify-between border-b border-border/60 pb-2">
              <span className="text-muted">Tenant Isolation:</span>
              <span className="text-green-700 font-medium">Verified Active</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-muted">Audit Trail:</span>
              <Link href="/activity" className="text-primary hover:underline text-[11px] font-medium">
                View Store Logs
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Governance & Approval Policy Section */}
      <Card>
        <CardHeader className="p-5 border-b border-border">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-sm font-semibold text-text">Store Governance Policies</CardTitle>
              <p className="text-xs text-muted mt-0.5">
                Configure human-in-the-loop approval thresholds for autonomous AI actions targeting this store
              </p>
            </div>
            <Button
              size="sm"
              onClick={handleSaveSettings}
              disabled={savingSettings}
              className="h-8"
            >
              {savingSettings ? 'Saving...' : 'Save Policies'}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="p-5 space-y-4">
          <div className="flex items-start justify-between p-3 rounded-lg border border-border/70 bg-background/50">
            <div className="space-y-0.5 pr-4">
              <span className="text-xs font-semibold text-text">Require Human Approval for Product Publishing</span>
              <p className="text-[11px] text-muted">
                Any AI-generated catalog updates, pricing changes, or new product creations require explicit operator sign-off before publishing.
              </p>
            </div>
            <input
              type="checkbox"
              checked={publishingApproval}
              onChange={(e) => setPublishingApproval(e.target.checked)}
              className="h-4 w-4 rounded border-border text-primary focus:ring-primary mt-1"
            />
          </div>

          <div className="flex items-start justify-between p-3 rounded-lg border border-border/70 bg-background/50">
            <div className="space-y-0.5 pr-4">
              <span className="text-xs font-semibold text-text">Require Human Approval for Financial & Supplier Actions</span>
              <p className="text-[11px] text-muted">
                Automatic order fulfillment, refund execution, and supplier payments require validation in the Approval Center.
              </p>
            </div>
            <input
              type="checkbox"
              checked={financialApproval}
              onChange={(e) => setFinancialApproval(e.target.checked)}
              className="h-4 w-4 rounded border-border text-primary focus:ring-primary mt-1"
            />
          </div>
        </CardContent>
      </Card>

      {/* Edit Store Modal */}
      <Modal
        isOpen={showEditModal}
        onClose={() => setShowEditModal(false)}
        title="Edit Store Information"
        description="Modify name, primary domain or target geographic market settings."
      >
        <form onSubmit={handleUpdateStore} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-text mb-1">Store Name *</label>
            <Input
              required
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-text mb-1">Store Domain</label>
            <Input
              value={editDomain}
              onChange={(e) => setEditDomain(e.target.value)}
              placeholder="e.g. store.myshopify.com"
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-text mb-1">Country</label>
              <Input
                required
                maxLength={2}
                value={editCountryCode}
                onChange={(e) => setEditCountryCode(e.target.value.toUpperCase())}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-text mb-1">Currency</label>
              <Input
                required
                maxLength={3}
                value={editCurrency}
                onChange={(e) => setEditCurrency(e.target.value.toUpperCase())}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-text mb-1">Language</label>
              <Input
                required
                maxLength={2}
                value={editLanguage}
                onChange={(e) => setEditLanguage(e.target.value.toLowerCase())}
              />
            </div>
          </div>

          <div className="flex justify-end space-x-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowEditModal(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={submittingEdit}
            >
              {submittingEdit ? 'Saving...' : 'Save Profile'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
