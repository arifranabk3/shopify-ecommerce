'use client';

import { useState, useEffect } from 'react';
import { 
  Activity, 
  RefreshCw, 
  Search, 
  Filter, 
  Calendar, 
  User, 
  Cpu, 
  ShieldAlert, 
  CheckCircle2, 
  XCircle, 
  AlertTriangle,
  Eye,
  Store as StoreIcon,
  ChevronRight
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { ActivityLog } from '@/types';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Modal } from '@/components/ui/modal';
import { Input } from '@/components/ui/input';
import { Alert } from '@/components/ui/alert';

export default function ActivityPage() {
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [actorTypeFilter, setActorTypeFilter] = useState('ALL');
  const [resultFilter, setResultFilter] = useState('ALL');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // Pagination
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [totalLogs, setTotalLogs] = useState(0);

  // Details Modal
  const [selectedLog, setSelectedLog] = useState<ActivityLog | null>(null);

  const loadActivity = async () => {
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
      ...(actorTypeFilter !== 'ALL' ? { actorType: actorTypeFilter } : {}),
      ...(resultFilter !== 'ALL' ? { result: resultFilter } : {}),
      ...(startDate ? { startDate } : {}),
      ...(endDate ? { endDate } : {})
    });

    const res = await apiFetch<ActivityLog[]>(`/activity?${queryParams.toString()}`, {}, orgId);
    if (res.success && res.data) {
      setLogs(res.data);
      const meta = (res as any).meta;
      if (meta && typeof meta.total === 'number') {
        setTotalLogs(meta.total);
      } else {
        setTotalLogs(res.data.length);
      }
    } else {
      setError(res.error?.message || 'Failed to retrieve immutable audit stream');
    }
    setLoading(false);
  };

  useEffect(() => {
    loadActivity();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, pageSize, actorTypeFilter, resultFilter, startDate, endDate]);

  // Debounce search
  useEffect(() => {
    const timer = setTimeout(() => {
      setPage(1);
      loadActivity();
    }, 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchTerm]);

  const getActorBadge = (type: string) => {
    switch (type) {
      case 'AI':
        return (
          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-purple-50 text-purple-700 border border-purple-200">
            <Cpu className="h-3 w-3 mr-1" />
            AI AGENT
          </span>
        );
      case 'USER':
        return (
          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
            <User className="h-3 w-3 mr-1" />
            OPERATOR
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-zinc-100 text-zinc-700 border border-zinc-200">
            SYSTEM
          </span>
        );
    }
  };

  const getResultBadge = (result: string) => {
    switch (result) {
      case 'SUCCESS':
        return (
          <Badge variant="success">SUCCESS</Badge>
        );
      case 'BLOCKED':
        return (
          <Badge variant="warning">BLOCKED</Badge>
        );
      case 'FAILED':
        return (
          <Badge variant="danger">FAILED</Badge>
        );
      default:
        return <Badge variant="default">{result}</Badge>;
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-text">Audit & Activity Trail</h1>
          <p className="text-xs text-muted mt-0.5">
            Append-only, immutable forensic audit logs capturing user, autonomous AI, and system events
          </p>
        </div>
        <div className="flex items-center space-x-2">
          <Button
            variant="outline"
            size="sm"
            onClick={loadActivity}
            disabled={loading}
            className="h-8"
          >
            <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh Log
          </Button>
        </div>
      </div>

      {error && (
        <Alert variant="danger" title="Audit Retrieval Error">
          {error}
        </Alert>
      )}

      {/* Filter and Search Bar */}
      <div className="rounded-card border border-border bg-surface p-4 shadow-sm space-y-3">
        <div className="flex flex-col lg:flex-row items-center justify-between gap-3">
          {/* Search box */}
          <div className="relative w-full lg:w-72">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted" />
            <Input
              type="text"
              placeholder="Search action or resource..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-8 text-xs h-8"
            />
          </div>

          {/* Filter Dropdowns & Date Pickers */}
          <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto justify-end">
            {/* Actor Filter */}
            <div className="flex items-center space-x-1.5">
              <span className="text-[11px] text-muted font-medium">Actor:</span>
              <select
                value={actorTypeFilter}
                onChange={(e) => { setActorTypeFilter(e.target.value); setPage(1); }}
                className="h-8 rounded-lg border border-border bg-background px-2.5 text-xs text-text focus:border-primary focus:outline-none"
              >
                <option value="ALL">All Actors</option>
                <option value="USER">User / Operator</option>
                <option value="AI">Autonomous AI</option>
                <option value="SYSTEM">System Process</option>
              </select>
            </div>

            {/* Result Filter */}
            <div className="flex items-center space-x-1.5">
              <span className="text-[11px] text-muted font-medium">Result:</span>
              <select
                value={resultFilter}
                onChange={(e) => { setResultFilter(e.target.value); setPage(1); }}
                className="h-8 rounded-lg border border-border bg-background px-2.5 text-xs text-text focus:border-primary focus:outline-none"
              >
                <option value="ALL">All Results</option>
                <option value="SUCCESS">Success</option>
                <option value="BLOCKED">Blocked (Policy)</option>
                <option value="FAILED">Failed</option>
              </select>
            </div>

            {/* Date Range */}
            <div className="flex items-center space-x-1 text-xs">
              <span className="text-[11px] text-muted font-medium">From:</span>
              <input
                type="date"
                value={startDate}
                onChange={(e) => { setStartDate(e.target.value); setPage(1); }}
                className="h-8 rounded-lg border border-border bg-background px-2 text-xs text-text focus:border-primary focus:outline-none"
              />
              <span className="text-[11px] text-muted font-medium">To:</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => { setEndDate(e.target.value); setPage(1); }}
                className="h-8 rounded-lg border border-border bg-background px-2 text-xs text-text focus:border-primary focus:outline-none"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Audit Log Table */}
      {loading ? (
        <div className="flex h-56 flex-col items-center justify-center space-y-3 rounded-card border border-border bg-surface">
          <RefreshCw className="h-6 w-6 text-primary animate-spin" />
          <span className="text-xs text-muted">Scanning immutable audit stream...</span>
        </div>
      ) : logs.length === 0 ? (
        <div className="rounded-card border border-border bg-surface p-12 text-center space-y-3">
          <Activity className="mx-auto h-10 w-10 text-muted/40" />
          <h3 className="text-sm font-semibold text-text">No Audit Entries Found</h3>
          <p className="text-xs text-muted max-w-sm mx-auto">
            {searchTerm || actorTypeFilter !== 'ALL' || resultFilter !== 'ALL' || startDate || endDate
              ? 'No activity matches the current filter settings.'
              : 'Audit entries will be recorded in this tamper-evident ledger as workspace actions occur.'}
          </p>
          {(searchTerm || actorTypeFilter !== 'ALL' || resultFilter !== 'ALL' || startDate || endDate) && (
            <Button
              onClick={() => {
                setSearchTerm('');
                setActorTypeFilter('ALL');
                setResultFilter('ALL');
                setStartDate('');
                setEndDate('');
              }}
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
                  <th className="px-4 py-3 font-medium">Timestamp</th>
                  <th className="px-4 py-3 font-medium">Actor</th>
                  <th className="px-4 py-3 font-medium">Action Event</th>
                  <th className="px-4 py-3 font-medium">Resource Target</th>
                  <th className="px-4 py-3 font-medium">Store Context</th>
                  <th className="px-4 py-3 font-medium">Outcome</th>
                  <th className="px-4 py-3 font-medium text-right">Inspection</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {logs.map((log) => {
                  const actorName = typeof log.actorId === 'object' ? log.actorId?.name : undefined;
                  const storeName = typeof log.storeId === 'object' ? log.storeId?.name : undefined;

                  return (
                    <tr key={log.id} className="hover:bg-black/[0.015] transition-colors">
                      <td className="px-4 py-3 font-mono text-[11px] text-muted whitespace-nowrap">
                        {new Date(log.createdAt).toLocaleString()}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="flex items-center space-x-1.5">
                          {getActorBadge(log.actorType)}
                          {actorName && (
                            <span className="text-[11px] text-text font-medium truncate max-w-[120px]">
                              {actorName}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-semibold text-text">{log.action}</span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="text-text font-medium">{log.resourceType}</span>
                        <div className="text-[10px] text-muted font-mono truncate max-w-[140px]">
                          {log.resourceId}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {storeName ? (
                          <span className="inline-flex items-center text-text font-medium">
                            <StoreIcon className="h-3 w-3 mr-1 text-primary" />
                            {storeName}
                          </span>
                        ) : (
                          <span className="text-muted/60 italic text-[11px]">Org Scope</span>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {getResultBadge(log.result)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setSelectedLog(log)}
                          className="h-7 text-[11px] px-2"
                        >
                          <Eye className="h-3 w-3 mr-1" />
                          Inspect
                        </Button>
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
              Showing <span className="font-medium text-text">{logs.length}</span> of{' '}
              <span className="font-medium text-text">{totalLogs}</span> immutable audit records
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
                disabled={logs.length < pageSize}
                className="h-7 text-[11px] px-2"
              >
                Next
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Forensic Details Modal */}
      <Modal
        isOpen={!!selectedLog}
        onClose={() => setSelectedLog(null)}
        title={`Forensic Audit Log: ${selectedLog?.action || ''}`}
        description="Append-only cryptographic record verifying actor identity, resource impact, and system outcome."
      >
        {selectedLog && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 p-3 rounded-lg border border-border bg-background">
              <div>
                <span className="text-muted block text-[10px] uppercase">Recorded Timestamp</span>
                <span className="font-mono text-text">{new Date(selectedLog.createdAt).toISOString()}</span>
              </div>
              <div>
                <span className="text-muted block text-[10px] uppercase">Action Result</span>
                <div className="mt-0.5">{getResultBadge(selectedLog.result)}</div>
              </div>
              <div>
                <span className="text-muted block text-[10px] uppercase">Actor Context</span>
                <div className="mt-0.5 flex items-center space-x-1.5">
                  {getActorBadge(selectedLog.actorType)}
                  <span className="text-text font-mono text-[11px]">
                    {typeof selectedLog.actorId === 'object' ? selectedLog.actorId?.name : (selectedLog.actorId || 'System')}
                  </span>
                </div>
              </div>
              <div>
                <span className="text-muted block text-[10px] uppercase">Origin IP Address</span>
                <span className="font-mono text-text">{selectedLog.ipAddress || 'Internal loopback / worker'}</span>
              </div>
            </div>

            <div>
              <span className="text-muted font-medium block mb-1">Sanitized Metadata & Parameters:</span>
              <pre className="p-3 rounded-lg border border-border bg-zinc-950 text-zinc-100 font-mono text-[11px] overflow-x-auto max-h-48">
                {JSON.stringify(selectedLog.metadata || {}, null, 2)}
              </pre>
            </div>

            <div className="flex justify-end pt-2 border-t border-border">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setSelectedLog(null)}
              >
                Close Audit Entry
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
