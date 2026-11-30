'use client';

import { useState, useEffect } from 'react';
import { 
  CheckSquare, 
  Check, 
  X, 
  Clock, 
  AlertTriangle, 
  ShieldAlert, 
  RefreshCw, 
  Search, 
  Filter, 
  Eye, 
  ChevronRight,
  ShieldCheck,
  Ban,
  User,
  Store as StoreIcon,
  FileCode,
  Calendar
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { ApprovalRequest } from '@/types';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Modal } from '@/components/ui/modal';
import { Input } from '@/components/ui/input';
import { Alert } from '@/components/ui/alert';

export default function ApprovalsPage() {
  const [requests, setRequests] = useState<ApprovalRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionInProgress, setActionInProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Filters & Search
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [riskFilter, setRiskFilter] = useState('ALL');

  // Pagination & Counts
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [totalCount, setTotalCount] = useState(0);
  const [pendingCount, setPendingCount] = useState(0);

  // Details Drawer / Modal
  const [selectedRequest, setSelectedRequest] = useState<ApprovalRequest | null>(null);

  const loadApprovals = async () => {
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
      ...(riskFilter !== 'ALL' ? { riskLevel: riskFilter } : {})
    });

    const res = await apiFetch<ApprovalRequest[]>(`/approvals?${queryParams.toString()}`, {}, orgId);
    if (res.success && res.data) {
      setRequests(res.data);
      const meta = (res as any).meta;
      if (meta) {
        setTotalCount(meta.total ?? res.data.length);
        setPendingCount(meta.pendingCount ?? 0);
      }
    } else {
      setError(res.error?.message || 'Failed to load approval requests');
    }
    setLoading(false);
  };

  useEffect(() => {
    loadApprovals();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, pageSize, statusFilter, riskFilter]);

  // Debounced Search
  useEffect(() => {
    const timer = setTimeout(() => {
      setPage(1);
      loadApprovals();
    }, 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchTerm]);

  const handleApprove = async (id: string) => {
    setActionInProgress(id);
    setError(null);
    setSuccessMsg(null);

    const orgRaw = localStorage.getItem('elvora_active_org');
    const orgId = orgRaw ? JSON.parse(orgRaw).id : undefined;

    const res = await apiFetch(`/approvals/${id}/approve`, {
      method: 'POST'
    }, orgId);

    setActionInProgress(null);

    if (res.success) {
      setSuccessMsg('Approval request signed off successfully.');
      if (selectedRequest?.id === id) {
        setSelectedRequest(null);
      }
      loadApprovals();
    } else {
      setError(res.error?.message || 'Approval action failed');
    }
  };

  const handleReject = async (id: string) => {
    setActionInProgress(id);
    setError(null);
    setSuccessMsg(null);

    const orgRaw = localStorage.getItem('elvora_active_org');
    const orgId = orgRaw ? JSON.parse(orgRaw).id : undefined;

    const res = await apiFetch(`/approvals/${id}/reject`, {
      method: 'POST'
    }, orgId);

    setActionInProgress(null);

    if (res.success) {
      setSuccessMsg('Approval request rejected.');
      if (selectedRequest?.id === id) {
        setSelectedRequest(null);
      }
      loadApprovals();
    } else {
      setError(res.error?.message || 'Rejection action failed');
    }
  };

  const handleCancel = async (id: string) => {
    setActionInProgress(id);
    setError(null);
    setSuccessMsg(null);

    const orgRaw = localStorage.getItem('elvora_active_org');
    const orgId = orgRaw ? JSON.parse(orgRaw).id : undefined;

    const res = await apiFetch(`/approvals/${id}/cancel`, {
      method: 'POST'
    }, orgId);

    setActionInProgress(null);

    if (res.success) {
      setSuccessMsg('Approval request cancelled.');
      if (selectedRequest?.id === id) {
        setSelectedRequest(null);
      }
      loadApprovals();
    } else {
      setError(res.error?.message || 'Cancellation failed');
    }
  };

  const getRiskBadge = (level: string) => {
    switch (level) {
      case 'CRITICAL':
        return <Badge variant="danger">CRITICAL RISK</Badge>;
      case 'HIGH':
        return <Badge variant="warning">HIGH RISK</Badge>;
      case 'MEDIUM':
        return <Badge variant="warning">MEDIUM RISK</Badge>;
      default:
        return <Badge variant="default">LOW RISK</Badge>;
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'APPROVED':
        return <Badge variant="success">APPROVED</Badge>;
      case 'REJECTED':
        return <Badge variant="danger">REJECTED</Badge>;
      case 'EXPIRED':
        return <Badge variant="danger">EXPIRED</Badge>;
      case 'CANCELLED':
        return <Badge variant="default">CANCELLED</Badge>;
      default:
        return <Badge variant="warning">PENDING</Badge>;
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-text">Approval Center</h1>
          <p className="text-xs text-muted mt-0.5">
            Human-in-the-loop validation queue for high-risk and financial autonomous actions
          </p>
        </div>
        <div className="flex items-center space-x-3">
          <div className="flex items-center space-x-2 bg-amber-50 border border-amber-200 text-amber-800 px-3 py-1.5 rounded-lg text-xs font-medium">
            <Clock className="h-3.5 w-3.5 text-amber-600" />
            <span><strong className="font-bold">{pendingCount}</strong> Pending Review</span>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={loadApprovals}
            disabled={loading}
            className="h-8"
          >
            <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </div>

      {successMsg && (
        <Alert variant="success" title="Success">
          {successMsg}
        </Alert>
      )}

      {error && (
        <Alert variant="danger" title="Review Error">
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
              placeholder="Search action type, resource or ID..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-8 text-xs h-8"
            />
          </div>

          {/* Dropdown Filters */}
          <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto justify-end">
            <div className="flex items-center space-x-1.5">
              <span className="text-[11px] text-muted font-medium">Status:</span>
              <select
                value={statusFilter}
                onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
                className="h-8 rounded-lg border border-border bg-background px-2.5 text-xs text-text focus:border-primary focus:outline-none"
              >
                <option value="ALL">All Statuses</option>
                <option value="PENDING">Pending Review</option>
                <option value="APPROVED">Approved</option>
                <option value="REJECTED">Rejected</option>
                <option value="CANCELLED">Cancelled</option>
                <option value="EXPIRED">Expired</option>
              </select>
            </div>

            <div className="flex items-center space-x-1.5">
              <span className="text-[11px] text-muted font-medium">Risk:</span>
              <select
                value={riskFilter}
                onChange={(e) => { setRiskFilter(e.target.value); setPage(1); }}
                className="h-8 rounded-lg border border-border bg-background px-2.5 text-xs text-text focus:border-primary focus:outline-none"
              >
                <option value="ALL">All Risk Levels</option>
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
                <option value="CRITICAL">Critical</option>
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* Main Table / Requests List */}
      {loading ? (
        <div className="flex h-56 flex-col items-center justify-center space-y-3 rounded-card border border-border bg-surface">
          <RefreshCw className="h-6 w-6 text-primary animate-spin" />
          <span className="text-xs text-muted">Retrieving approval queue...</span>
        </div>
      ) : requests.length === 0 ? (
        <div className="rounded-card border border-border bg-surface p-12 text-center space-y-3">
          <CheckSquare className="mx-auto h-10 w-10 text-muted/40" />
          <h3 className="text-sm font-semibold text-text">No Approval Requests</h3>
          <p className="text-xs text-muted max-w-sm mx-auto">
            {searchTerm || statusFilter !== 'ALL' || riskFilter !== 'ALL'
              ? 'No requests match the selected search or filter criteria.'
              : 'The human-in-the-loop review queue is currently empty. Autonomous actions requiring authorization will appear here.'}
          </p>
          {(searchTerm || statusFilter !== 'ALL' || riskFilter !== 'ALL') && (
            <Button
              onClick={() => { setSearchTerm(''); setStatusFilter('ALL'); setRiskFilter('ALL'); }}
              size="sm"
              className="mt-2"
            >
              Reset Filters
            </Button>
          )}
        </div>
      ) : (
        <div className="rounded-card border border-border bg-surface overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FAF9F5] border-b border-border text-muted">
                <tr>
                  <th className="px-4 py-3 font-medium">Action & Risk</th>
                  <th className="px-4 py-3 font-medium">Resource</th>
                  <th className="px-4 py-3 font-medium">Store Context</th>
                  <th className="px-4 py-3 font-medium">Requested By</th>
                  <th className="px-4 py-3 font-medium">Created / Expires</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium text-right">Review Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {requests.map((r) => {
                  const reqUser = typeof r.requestedBy === 'object' ? r.requestedBy?.name : 'System';
                  const storeName = typeof r.storeId === 'object' ? r.storeId?.name : undefined;
                  const isPending = r.status === 'PENDING';

                  return (
                    <tr key={r.id} className="hover:bg-black/[0.015] transition-colors">
                      <td className="px-4 py-3">
                        <div className="flex items-center space-x-2">
                          <span className="font-semibold text-text">{r.actionType}</span>
                        </div>
                        <div className="mt-1">
                          {getRiskBadge(r.riskLevel)}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-medium text-text">{r.resourceType}</span>
                        <div className="text-[10px] text-muted font-mono truncate max-w-[140px]">{r.resourceId}</div>
                      </td>
                      <td className="px-4 py-3">
                        {storeName ? (
                          <span className="inline-flex items-center text-text font-medium">
                            <StoreIcon className="h-3 w-3 mr-1 text-primary" />
                            {storeName}
                          </span>
                        ) : (
                          <span className="text-muted/70 italic">Organization Scope</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-muted">
                        <span className="text-text font-medium">{reqUser}</span>
                      </td>
                      <td className="px-4 py-3 text-muted text-[11px]">
                        <div>{new Date(r.createdAt).toLocaleDateString()}</div>
                        <div className="text-[10px] text-muted/70 font-mono">
                          Expires: {new Date(r.expiresAt).toLocaleDateString()}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {getStatusBadge(r.status)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end space-x-1.5">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setSelectedRequest(r)}
                            className="h-7 text-[11px] px-2"
                          >
                            <Eye className="h-3 w-3 mr-1" />
                            Details
                          </Button>
                          {isPending && (
                            <>
                              <Button
                                size="sm"
                                onClick={() => handleApprove(r.id)}
                                disabled={actionInProgress === r.id}
                                className="h-7 text-[11px] px-2 bg-emerald-700 hover:bg-emerald-800 text-white"
                              >
                                <Check className="h-3 w-3 mr-1" />
                                Approve
                              </Button>
                              <Button
                                variant="danger"
                                size="sm"
                                onClick={() => handleReject(r.id)}
                                disabled={actionInProgress === r.id}
                                className="h-7 text-[11px] px-2"
                              >
                                <X className="h-3 w-3 mr-1" />
                                Reject
                              </Button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="px-4 py-3 border-t border-border flex items-center justify-between text-xs text-muted">
            <div>
              Showing <span className="font-medium text-text">{requests.length}</span> of{' '}
              <span className="font-medium text-text">{totalCount}</span> approval requests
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
                disabled={requests.length < pageSize}
                className="h-7 text-[11px] px-2"
              >
                Next
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Details & Payload Drawer / Modal */}
      <Modal
        isOpen={!!selectedRequest}
        onClose={() => setSelectedRequest(null)}
        title={`Approval Request: ${selectedRequest?.actionType || ''}`}
        description="Verify cryptographic payload hash and intended state transformation before execution."
      >
        {selectedRequest && (
          <div className="space-y-4 text-xs">
            {/* Meta Attributes */}
            <div className="grid grid-cols-2 gap-3 p-3 rounded-lg border border-border bg-background">
              <div>
                <span className="text-muted block text-[10px] uppercase">Risk Level</span>
                <div className="mt-0.5">{getRiskBadge(selectedRequest.riskLevel)}</div>
              </div>
              <div>
                <span className="text-muted block text-[10px] uppercase">Current Status</span>
                <div className="mt-0.5">{getStatusBadge(selectedRequest.status)}</div>
              </div>
              <div>
                <span className="text-muted block text-[10px] uppercase">Target Resource</span>
                <span className="font-medium text-text">{selectedRequest.resourceType} ({selectedRequest.resourceId})</span>
              </div>
              <div>
                <span className="text-muted block text-[10px] uppercase">Payload Integrity Hash</span>
                <span className="font-mono text-[10px] text-text truncate block" title={selectedRequest.payloadHash}>
                  {selectedRequest.payloadHash}
                </span>
              </div>
            </div>

            {/* Payload Inspection */}
            <div>
              <span className="text-muted font-medium block mb-1">Execution Payload JSON:</span>
              <pre className="p-3 rounded-lg border border-border bg-zinc-950 text-zinc-100 font-mono text-[11px] overflow-x-auto max-h-48">
                {JSON.stringify(selectedRequest.payload, null, 2)}
              </pre>
            </div>

            {/* Reviewer Meta if completed */}
            {selectedRequest.reviewedAt && (
              <div className="p-2.5 rounded border border-border/80 bg-zinc-50 text-[11px] text-muted space-y-1">
                <div>
                  <strong>Reviewed At:</strong> {new Date(selectedRequest.reviewedAt).toLocaleString()}
                </div>
                {selectedRequest.reviewNotes && (
                  <div>
                    <strong>Review Notes:</strong> {selectedRequest.reviewNotes}
                  </div>
                )}
              </div>
            )}

            {/* Actions if pending */}
            <div className="flex justify-between items-center pt-3 border-t border-border">
              {selectedRequest.status === 'PENDING' ? (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleCancel(selectedRequest.id)}
                    disabled={actionInProgress === selectedRequest.id}
                  >
                    Cancel Request
                  </Button>
                  <div className="flex space-x-2">
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={() => handleReject(selectedRequest.id)}
                      disabled={actionInProgress === selectedRequest.id}
                    >
                      <X className="h-3 w-3 mr-1" />
                      Reject
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => handleApprove(selectedRequest.id)}
                      disabled={actionInProgress === selectedRequest.id}
                      className="bg-emerald-700 hover:bg-emerald-800 text-white"
                    >
                      <Check className="h-3 w-3 mr-1" />
                      Approve & Authorize
                    </Button>
                  </div>
                </>
              ) : (
                <div className="w-full flex justify-end">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setSelectedRequest(null)}
                  >
                    Close
                  </Button>
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
