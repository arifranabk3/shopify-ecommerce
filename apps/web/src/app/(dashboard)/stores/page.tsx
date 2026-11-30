'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { 
  Plus, 
  Store as StoreIcon, 
  Globe, 
  RefreshCw, 
  Power, 
  Search, 
  Filter, 
  ChevronRight, 
  ExternalLink,
  Edit,
  LayoutGrid,
  List as ListIcon,
  Archive,
  ArrowUpDown,
  Building,
  DollarSign
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { Store } from '@/types';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Modal } from '@/components/ui/modal';
import { Input } from '@/components/ui/input';
import { Alert } from '@/components/ui/alert';

export default function StoresPage() {
  const [stores, setStores] = useState<Store[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionInProgress, setActionInProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // View state: grid vs table
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('table');

  // Filters & Search
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [platformFilter, setPlatformFilter] = useState<string>('ALL');
  const [countryFilter, setCountryFilter] = useState<string>('ALL');

  // Pagination
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [totalStores, setTotalStores] = useState(0);

  // Modals
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingStore, setEditingStore] = useState<Store | null>(null);

  // Form fields for Add
  const [addName, setAddName] = useState('');
  const [addDomain, setAddDomain] = useState('');
  const [addCountryCode, setAddCountryCode] = useState('US');
  const [addCurrency, setAddCurrency] = useState('USD');
  const [addLanguage, setAddLanguage] = useState('en');
  const [submittingAdd, setSubmittingAdd] = useState(false);

  // Form fields for Edit
  const [editName, setEditName] = useState('');
  const [editDomain, setEditDomain] = useState('');
  const [editCountryCode, setEditCountryCode] = useState('US');
  const [editCurrency, setEditCurrency] = useState('USD');
  const [editLanguage, setEditLanguage] = useState('en');
  const [submittingEdit, setSubmittingEdit] = useState(false);

  const loadStores = async () => {
    setLoading(true);
    setError(null);
    const orgRaw = localStorage.getItem('elvora_active_org');
    const orgId = orgRaw ? JSON.parse(orgRaw).id : undefined;

    if (!orgId) {
      setLoading(false);
      return;
    }

    const queryParams = new URLSearchParams({
      page: page.toString(),
      limit: pageSize.toString(),
      ...(searchTerm.trim() ? { search: searchTerm.trim() } : {}),
      ...(statusFilter !== 'ALL' ? { status: statusFilter } : {}),
      ...(platformFilter !== 'ALL' ? { platform: platformFilter } : {}),
      ...(countryFilter !== 'ALL' ? { country: countryFilter } : {})
    });

    const res = await apiFetch<Store[]>(`/stores?${queryParams.toString()}`, {}, orgId);
    if (res.success && res.data) {
      setStores(res.data);
      const meta = (res as any).meta;
      if (meta && typeof meta.total === 'number') {
        setTotalStores(meta.total);
      } else {
        setTotalStores(res.data.length);
      }
    } else {
      setError(res.error?.message || 'Failed to load store fleet');
    }
    setLoading(false);
  };

  useEffect(() => {
    loadStores();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, pageSize, statusFilter, platformFilter, countryFilter]);

  // Debounced search trigger
  useEffect(() => {
    const timer = setTimeout(() => {
      setPage(1);
      loadStores();
    }, 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchTerm]);

  const uniqueCountries = useMemo(() => {
    const list = new Set<string>();
    stores.forEach(s => {
      if (s.market?.countryCode) list.add(s.market.countryCode);
    });
    return Array.from(list);
  }, [stores]);

  const handleCreateStore = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setSubmittingAdd(true);

    const orgRaw = localStorage.getItem('elvora_active_org');
    const orgId = orgRaw ? JSON.parse(orgRaw).id : undefined;

    const res = await apiFetch<Store>('/stores', {
      method: 'POST',
      body: JSON.stringify({
        name: addName.trim(),
        domain: addDomain.trim() || undefined,
        platform: 'SHOPIFY',
        market: {
          countryCode: addCountryCode.trim().toUpperCase(),
          currency: addCurrency.trim().toUpperCase(),
          language: addLanguage.trim().toLowerCase(),
          timezone: 'UTC'
        }
      })
    }, orgId);

    setSubmittingAdd(false);

    if (!res.success) {
      setError(res.error?.message || 'Failed to register store');
      return;
    }

    setAddName('');
    setAddDomain('');
    setShowAddModal(false);
    setSuccessMsg(`Store "${res.data?.name}" registered successfully.`);
    loadStores();
  };

  const handleOpenEdit = (store: Store) => {
    setEditingStore(store);
    setEditName(store.name);
    setEditDomain(store.domain || '');
    setEditCountryCode(store.market?.countryCode || 'US');
    setEditCurrency(store.market?.currency || 'USD');
    setEditLanguage(store.market?.language || 'en');
    setShowEditModal(true);
    setError(null);
  };

  const handleUpdateStore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStore) return;

    setError(null);
    setSuccessMsg(null);
    setSubmittingEdit(true);

    const orgRaw = localStorage.getItem('elvora_active_org');
    const orgId = orgRaw ? JSON.parse(orgRaw).id : undefined;

    const res = await apiFetch<Store>(`/stores/${editingStore.id}`, {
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

    if (!res.success) {
      setError(res.error?.message || 'Failed to update store');
      return;
    }

    setShowEditModal(false);
    setEditingStore(null);
    setSuccessMsg(`Store "${res.data?.name}" updated successfully.`);
    loadStores();
  };

  const handleStatusChange = async (store: Store, newStatus: 'ACTIVE' | 'PAUSED' | 'ARCHIVED') => {
    setActionInProgress(store.id);
    setError(null);
    setSuccessMsg(null);

    const orgRaw = localStorage.getItem('elvora_active_org');
    const orgId = orgRaw ? JSON.parse(orgRaw).id : undefined;

    const res = await apiFetch(`/stores/${store.id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: newStatus })
    }, orgId);

    setActionInProgress(null);

    if (res.success) {
      setSuccessMsg(`Store "${store.name}" status updated to ${newStatus}.`);
      loadStores();
    } else {
      setError(res.error?.message || 'Failed to update store status');
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-text">Store Fleet Management</h1>
          <p className="text-xs text-muted mt-0.5">
            Multi-store governance, currency configurations, and platform integration controls
          </p>
        </div>
        <div className="flex items-center space-x-2">
          <Button
            variant="outline"
            size="sm"
            onClick={loadStores}
            disabled={loading}
            className="h-8"
          >
            <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
          <Button
            onClick={() => { setShowAddModal(true); setError(null); }}
            size="sm"
            className="h-8"
          >
            <Plus className="h-3.5 w-3.5 mr-1.5" />
            Add Store
          </Button>
        </div>
      </div>

      {successMsg && (
        <Alert variant="success" title="Action Completed">
          {successMsg}
        </Alert>
      )}

      {error && (
        <Alert variant="danger" title="Store Error">
          {error}
        </Alert>
      )}

      {/* Filter and Search Bar */}
      <div className="rounded-card border border-border bg-surface p-4 shadow-sm space-y-3">
        <div className="flex flex-col md:flex-row items-center justify-between gap-3">
          {/* Search box */}
          <div className="relative w-full md:w-80">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted" />
            <Input
              type="text"
              placeholder="Search store by name, slug or domain..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-8 text-xs h-8"
            />
          </div>

          {/* Filters & View Switcher */}
          <div className="flex flex-wrap items-center gap-2 w-full md:w-auto justify-end">
            {/* Status Filter */}
            <div className="flex items-center space-x-1">
              <span className="text-[11px] text-muted font-medium">Status:</span>
              <select
                value={statusFilter}
                onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
                className="h-8 rounded-lg border border-border bg-background px-2.5 text-xs text-text focus:border-primary focus:outline-none"
              >
                <option value="ALL">All Statuses</option>
                <option value="ACTIVE">Active</option>
                <option value="PAUSED">Paused</option>
                <option value="ARCHIVED">Archived</option>
              </select>
            </div>

            {/* Platform Filter */}
            <div className="flex items-center space-x-1">
              <span className="text-[11px] text-muted font-medium">Platform:</span>
              <select
                value={platformFilter}
                onChange={(e) => { setPlatformFilter(e.target.value); setPage(1); }}
                className="h-8 rounded-lg border border-border bg-background px-2.5 text-xs text-text focus:border-primary focus:outline-none"
              >
                <option value="ALL">All Platforms</option>
                <option value="SHOPIFY">Shopify</option>
                <option value="OTHER">Other</option>
              </select>
            </div>

            {/* Country Filter */}
            <div className="flex items-center space-x-1">
              <span className="text-[11px] text-muted font-medium">Country:</span>
              <select
                value={countryFilter}
                onChange={(e) => { setCountryFilter(e.target.value); setPage(1); }}
                className="h-8 rounded-lg border border-border bg-background px-2.5 text-xs text-text focus:border-primary focus:outline-none"
              >
                <option value="ALL">All Countries</option>
                <option value="US">US (United States)</option>
                <option value="GB">GB (United Kingdom)</option>
                <option value="CA">CA (Canada)</option>
                <option value="AU">AU (Australia)</option>
                <option value="DE">DE (Germany)</option>
                <option value="FR">FR (France)</option>
                {uniqueCountries.filter(c => !['US','GB','CA','AU','DE','FR'].includes(c)).map(c => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            {/* View switcher buttons */}
            <div className="flex items-center border border-border rounded-lg overflow-hidden ml-1">
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`p-1.5 transition-colors ${viewMode === 'table' ? 'bg-sidebar text-white' : 'bg-surface text-muted hover:text-text'}`}
                title="Table View"
              >
                <ListIcon className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={`p-1.5 transition-colors ${viewMode === 'grid' ? 'bg-sidebar text-white' : 'bg-surface text-muted hover:text-text'}`}
                title="Grid View"
              >
                <LayoutGrid className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      {loading ? (
        <div className="flex h-56 flex-col items-center justify-center space-y-3 rounded-card border border-border bg-surface">
          <RefreshCw className="h-6 w-6 text-primary animate-spin" />
          <span className="text-xs text-muted">Retrieving store fleet records...</span>
        </div>
      ) : stores.length === 0 ? (
        <div className="rounded-card border border-border bg-surface p-12 text-center space-y-3">
          <StoreIcon className="mx-auto h-10 w-10 text-muted/40" />
          <h3 className="text-sm font-semibold text-text">No Stores Found</h3>
          <p className="text-xs text-muted max-w-sm mx-auto">
            {searchTerm || statusFilter !== 'ALL' || platformFilter !== 'ALL' || countryFilter !== 'ALL'
              ? 'No stores match the active filter criteria. Try resetting search or filter options.'
              : 'You have not registered any store records in this workspace yet. Add your first regional store.'}
          </p>
          <Button
            onClick={() => {
              if (searchTerm || statusFilter !== 'ALL' || platformFilter !== 'ALL' || countryFilter !== 'ALL') {
                setSearchTerm('');
                setStatusFilter('ALL');
                setPlatformFilter('ALL');
                setCountryFilter('ALL');
              } else {
                setShowAddModal(true);
              }
            }}
            size="sm"
            className="mt-2"
          >
            {searchTerm || statusFilter !== 'ALL' || platformFilter !== 'ALL' || countryFilter !== 'ALL'
              ? 'Reset All Filters'
              : 'Add Store Now'}
          </Button>
        </div>
      ) : viewMode === 'table' ? (
        /* Table View */
        <div className="rounded-card border border-border bg-surface overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FAF9F5] border-b border-border text-muted">
                <tr>
                  <th className="px-4 py-3 font-medium">Store & Slug</th>
                  <th className="px-4 py-3 font-medium">Platform</th>
                  <th className="px-4 py-3 font-medium">Domain</th>
                  <th className="px-4 py-3 font-medium">Market / Currency</th>
                  <th className="px-4 py-3 font-medium">Integration</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {stores.map((s) => (
                  <tr key={s.id} className="hover:bg-black/[0.015] transition-colors">
                    <td className="px-4 py-3">
                      <Link href={`/stores/${s.id}`} className="font-semibold text-text hover:text-primary transition-colors flex items-center">
                        {s.name}
                        <ChevronRight className="h-3 w-3 ml-1 text-muted/60" />
                      </Link>
                      <span className="text-[10px] text-muted font-mono">{s.slug}</span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-zinc-100 text-zinc-800 border border-zinc-200">
                        {s.platform}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-muted">
                      {s.domain ? (
                        <span className="text-text">{s.domain}</span>
                      ) : (
                        <span className="italic text-muted/60">Not set</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center space-x-1 font-medium text-text">
                        <span>{s.market?.countryCode || 'US'}</span>
                        <span className="text-muted">/</span>
                        <span className="text-primary font-semibold">{s.market?.currency || 'USD'}</span>
                      </div>
                      <span className="text-[10px] text-muted uppercase">{s.market?.language || 'en'}</span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center text-[11px] text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                        <span className="h-1.5 w-1.5 rounded-full bg-amber-500 mr-1.5"></span>
                        Not Connected
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={s.status === 'ACTIVE' ? 'success' : s.status === 'PAUSED' ? 'warning' : 'default'}>
                        {s.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end space-x-1.5">
                        <Link href={`/stores/${s.id}`}>
                          <Button variant="outline" size="sm" className="h-7 text-[11px] px-2">
                            View
                          </Button>
                        </Link>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleOpenEdit(s)}
                          className="h-7 text-[11px] px-2"
                        >
                          <Edit className="h-3 w-3 mr-1" />
                          Edit
                        </Button>
                        <Button
                          variant={s.status === 'ACTIVE' ? 'outline' : 'default'}
                          size="sm"
                          onClick={() => handleStatusChange(s, s.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE')}
                          disabled={actionInProgress === s.id}
                          className="h-7 text-[11px] px-2"
                        >
                          <Power className="h-3 w-3 mr-1" />
                          {s.status === 'ACTIVE' ? 'Pause' : 'Activate'}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination Bar */}
          <div className="px-4 py-3 border-t border-border flex items-center justify-between text-xs text-muted">
            <div>
              Showing <span className="font-medium text-text">{stores.length}</span> of{' '}
              <span className="font-medium text-text">{totalStores}</span> stores
            </div>
            <div className="flex items-center space-x-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage(p => Math.max(1, p - 1))}
                disabled={page <= 1}
                className="h-7 text-[11px] px-2"
              >
                Previous
              </Button>
              <span className="text-[11px] font-medium text-text px-1">Page {page}</span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage(p => p + 1)}
                disabled={stores.length < pageSize}
                className="h-7 text-[11px] px-2"
              >
                Next
              </Button>
            </div>
          </div>
        </div>
      ) : (
        /* Grid View */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {stores.map((s) => (
            <div 
              key={s.id} 
              className="rounded-card border border-border bg-surface p-5 shadow-sm space-y-4 hover:border-primary/50 transition-colors flex flex-col justify-between"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <Link href={`/stores/${s.id}`} className="font-semibold text-sm text-text hover:text-primary transition-colors truncate max-w-[180px]">
                    {s.name}
                  </Link>
                  <Badge variant={s.status === 'ACTIVE' ? 'success' : s.status === 'PAUSED' ? 'warning' : 'default'}>
                    {s.status}
                  </Badge>
                </div>
                
                <div className="space-y-2 text-xs text-muted pt-1">
                  <div className="flex items-center justify-between pb-1.5 border-b border-border/50">
                    <span>Platform:</span>
                    <span className="font-medium text-text">{s.platform}</span>
                  </div>
                  <div className="flex items-center justify-between pb-1.5 border-b border-border/50">
                    <span>Domain:</span>
                    <span className="font-mono text-[11px] text-text truncate max-w-[160px]">
                      {s.domain || 'Not configured'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between pb-1.5 border-b border-border/50">
                    <span>Regional Market:</span>
                    <span className="font-medium text-text">
                      {s.market?.countryCode} / {s.market?.currency} ({s.market?.language?.toUpperCase()})
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Integration:</span>
                    <span className="text-[11px] text-amber-700 italic">Not Connected</span>
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-border flex items-center justify-between">
                <Link href={`/stores/${s.id}`}>
                  <Button variant="outline" size="sm" className="h-7 text-[11px] px-2.5">
                    View Details
                  </Button>
                </Link>
                <div className="flex items-center space-x-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleOpenEdit(s)}
                    className="h-7 text-[11px] px-2"
                  >
                    <Edit className="h-3 w-3 mr-1" />
                    Edit
                  </Button>
                  <Button
                    variant={s.status === 'ACTIVE' ? 'outline' : 'default'}
                    size="sm"
                    onClick={() => handleStatusChange(s, s.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE')}
                    disabled={actionInProgress === s.id}
                    className="h-7 text-[11px] px-2.5"
                  >
                    <Power className="h-3 w-3 mr-1" />
                    {s.status === 'ACTIVE' ? 'Pause' : 'Activate'}
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add Store Modal */}
      <Modal
        isOpen={showAddModal}
        onClose={() => setShowAddModal(false)}
        title="Register Store Record"
        description="Add a regional storefront to this organization's active commerce fleet."
      >
        <form onSubmit={handleCreateStore} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-text mb-1">Store Name *</label>
            <Input
              required
              value={addName}
              onChange={(e) => setAddName(e.target.value)}
              placeholder="e.g. Apex Apparel US"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-text mb-1">Store Domain (Optional)</label>
            <Input
              value={addDomain}
              onChange={(e) => setAddDomain(e.target.value)}
              placeholder="e.g. apex-apparel-us.myshopify.com"
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-text mb-1">Country (ISO 2)</label>
              <Input
                required
                maxLength={2}
                value={addCountryCode}
                onChange={(e) => setAddCountryCode(e.target.value.toUpperCase())}
                placeholder="US"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-text mb-1">Currency (ISO 3)</label>
              <Input
                required
                maxLength={3}
                value={addCurrency}
                onChange={(e) => setAddCurrency(e.target.value.toUpperCase())}
                placeholder="USD"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-text mb-1">Language</label>
              <Input
                required
                maxLength={2}
                value={addLanguage}
                onChange={(e) => setAddLanguage(e.target.value.toLowerCase())}
                placeholder="en"
              />
            </div>
          </div>

          <div className="flex justify-end space-x-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowAddModal(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={submittingAdd}
            >
              {submittingAdd ? 'Registering...' : 'Register Store'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Edit Store Modal */}
      <Modal
        isOpen={showEditModal}
        onClose={() => { setShowEditModal(false); setEditingStore(null); }}
        title={`Edit Store: ${editingStore?.name || ''}`}
        description="Update domain, regional market, or localized currency attributes."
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
              onClick={() => { setShowEditModal(false); setEditingStore(null); }}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={submittingEdit}
            >
              {submittingEdit ? 'Saving...' : 'Save Changes'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
