'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { 
  Store, 
  CheckSquare, 
  Activity, 
  ShieldCheck, 
  Server, 
  RefreshCw,
  ArrowRight,
  TrendingUp,
  AlertCircle,
  Sparkles,
  Layers,
  Award
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Alert } from '@/components/ui/alert';

export default function DashboardPage() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [overview, setOverview] = useState<any>(null);
  const [storeSummaries, setStoreSummaries] = useState<any[]>([]);
  const [systemHealth, setSystemHealth] = useState<any>(null);
  const [recentActivity, setRecentActivity] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);

  const loadData = async (isManualRefresh = false) => {
    if (isManualRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);

    const orgRaw = localStorage.getItem('elvora_active_org');
    const orgId = orgRaw ? JSON.parse(orgRaw).id : undefined;

    if (!orgId) {
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      const [ovRes, ssRes, shRes, raRes] = await Promise.all([
        apiFetch<any>('/dashboard/overview', {}, orgId),
        apiFetch<any[]>('/dashboard/store-summary', {}, orgId),
        apiFetch<any>('/dashboard/system-health', {}, orgId),
        apiFetch<any[]>('/dashboard/recent-activity', {}, orgId),
      ]);

      if (ovRes.success) setOverview(ovRes.data);
      if (ssRes.success) setStoreSummaries(ssRes.data || []);
      if (shRes.success) setSystemHealth(shRes.data);
      if (raRes.success) setRecentActivity(raRes.data || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load telemetry from API');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  if (loading) {
    return (
      <div className="flex h-64 flex-col items-center justify-center space-y-3">
        <RefreshCw className="h-6 w-6 text-primary animate-spin" />
        <span className="text-xs text-muted">Retrieving verified live telemetry...</span>
      </div>
    );
  }

  const metrics = overview?.metrics;

  return (
    <div className="space-y-8">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-text">Command Center</h1>
          <p className="text-xs text-muted mt-0.5">
            Fleet operations, active approval queues, and system integrity
          </p>
        </div>
        <div className="flex items-center space-x-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => loadData(true)}
            disabled={refreshing}
            className="h-8"
          >
            <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
          <Link href="/stores">
            <Button size="sm" className="h-8">
              Manage Stores
            </Button>
          </Link>
        </div>
      </div>

      {error && (
        <Alert variant="danger" title="Telemetry Sync Error">
          {error}
        </Alert>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="hover:border-primary/40 transition-all">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2 p-5">
            <CardTitle className="text-xs font-semibold text-muted uppercase tracking-wider">Product Intelligence</CardTitle>
            <div className="p-2 rounded-lg bg-primary/10 text-primary">
              <Sparkles className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent className="p-5 pt-0">
            <div className="text-2xl font-bold tracking-tight text-text">
              {metrics?.productIntelligence?.totalResearched ?? 0}
            </div>
            <div className="flex items-center space-x-1.5 mt-1.5 text-[11px] text-muted">
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-500"></span>
              <span className="font-semibold text-text">{metrics?.productIntelligence?.strongCandidates ?? 0}</span>
              <span>Strong candidates (≥80%)</span>
            </div>
          </CardContent>
        </Card>

        <Card className="hover:border-primary/40 transition-all">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2 p-5">
            <CardTitle className="text-xs font-semibold text-muted uppercase tracking-wider">Store Fleet</CardTitle>
            <div className="p-2 rounded-lg bg-primary/10 text-primary">
              <Store className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent className="p-5 pt-0">
            <div className="text-2xl font-bold tracking-tight text-text">{metrics?.stores?.total ?? 0}</div>
            <div className="flex items-center space-x-1.5 mt-1.5 text-[11px] text-muted">
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-500"></span>
              <span className="font-semibold text-text">{metrics?.stores?.active ?? 0}</span>
              <span>Active in fleet</span>
            </div>
          </CardContent>
        </Card>

        <Card className="hover:border-amber-400/40 transition-all">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2 p-5">
            <CardTitle className="text-xs font-semibold text-muted uppercase tracking-wider">Pending Approvals</CardTitle>
            <div className="p-2 rounded-lg bg-amber-500/10 text-amber-700">
              <CheckSquare className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent className="p-5 pt-0">
            <div className="text-2xl font-bold tracking-tight text-text">{metrics?.approvals?.pending ?? 0}</div>
            <div className="flex items-center space-x-1.5 mt-1.5 text-[11px] text-muted">
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-amber-500"></span>
              <span>Human verification required</span>
            </div>
          </CardContent>
        </Card>

        <Card className="hover:border-primary/40 transition-all">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2 p-5">
            <CardTitle className="text-xs font-semibold text-muted uppercase tracking-wider">Evidence Coverage</CardTitle>
            <div className="p-2 rounded-lg bg-primary/10 text-primary">
              <Award className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent className="p-5 pt-0">
            <div className="text-2xl font-bold tracking-tight text-text">
              {metrics?.productIntelligence?.averageEvidenceCoverage ?? 0}%
            </div>
            <div className="flex items-center space-x-1.5 mt-1.5 text-[11px] text-muted">
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-primary"></span>
              <span>Average verified evidence</span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Main Two Columns */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Left Column (2 Cols): Store Fleet table */}
        <div className="lg:col-span-2 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-text">Store Fleet Summary</h2>
            <Link href="/stores" className="text-xs text-primary hover:underline flex items-center font-medium">
              View All <ArrowRight className="h-3 w-3 ml-1" />
            </Link>
          </div>

          <div className="rounded-card border border-border bg-surface overflow-hidden shadow-sm">
            {storeSummaries.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <Store className="mx-auto h-8 w-8 text-muted/60" />
                <h3 className="text-sm font-medium text-text">No stores registered</h3>
                <p className="text-xs text-muted max-w-sm mx-auto">
                  Register your first store to set up regional pricing, language markets and automated syncing.
                </p>
                <Link href="/stores" className="inline-block pt-1">
                  <Button size="sm">Register Store</Button>
                </Link>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#FAF9F5] border-b border-border text-muted">
                    <tr>
                      <th className="px-4 py-3 font-medium">Store</th>
                      <th className="px-4 py-3 font-medium">Platform</th>
                      <th className="px-4 py-3 font-medium">Market</th>
                      <th className="px-4 py-3 font-medium">Integration</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {storeSummaries.map((s) => (
                      <tr key={s.id} className="hover:bg-background/50 transition-colors">
                        <td className="px-4 py-3 font-medium text-text">{s.name}</td>
                        <td className="px-4 py-3 text-muted">{s.platform}</td>
                        <td className="px-4 py-3 text-muted">{s.market?.countryCode} ({s.market?.currency})</td>
                        <td className="px-4 py-3">
                          {s.integration ? (
                            <Badge variant="success">Connected</Badge>
                          ) : (
                            <span className="text-[11px] text-muted italic">Not Connected</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant={s.status === 'ACTIVE' ? 'success' : 'outline'}>
                            {s.status}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* Right Column (1 Col): System Health */}
        <div className="space-y-4">
          <h2 className="text-sm font-semibold text-text">System Readiness</h2>
          <Card>
            <CardContent className="p-5 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-border">
                <div className="space-y-0.5">
                  <span className="text-xs font-medium text-text block">MongoDB Cluster</span>
                  <span className="text-[11px] text-muted block">Internal Store Records</span>
                </div>
                <Badge variant={systemHealth?.database?.status === 'HEALTHY' ? 'success' : 'danger'}>
                  {systemHealth?.database?.status || 'HEALTHY'}
                </Badge>
              </div>

              <div className="flex items-center justify-between pb-3 border-b border-border">
                <div className="space-y-0.5">
                  <span className="text-xs font-medium text-text block">API Gateway</span>
                  <span className="text-[11px] text-muted block">Port 4000 (/api/v1)</span>
                </div>
                <Badge variant="success">
                  {systemHealth?.api?.status || 'ONLINE'}
                </Badge>
              </div>

              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <span className="text-xs font-medium text-text block">Background Worker</span>
                  <span className="text-[11px] text-muted block">Polling Persistent Queue</span>
                </div>
                <Badge variant="success">
                  {systemHealth?.worker?.status || 'ACTIVE'}
                </Badge>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Recent Activity Section */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-text">Recent Verified Actions</h2>
            <p className="text-xs text-muted">Immutable trail of platform actions</p>
          </div>
          <Link href="/activity" className="text-xs text-primary hover:underline flex items-center font-medium">
            Full Audit Center <ArrowRight className="h-3 w-3 ml-1" />
          </Link>
        </div>

        <div className="rounded-card border border-border bg-surface overflow-hidden shadow-sm">
          {recentActivity.length === 0 ? (
            <div className="p-8 text-center text-xs text-muted">No audit events recorded yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FAF9F5] border-b border-border text-muted">
                  <tr>
                    <th className="px-4 py-3 font-medium">Timestamp</th>
                    <th className="px-4 py-3 font-medium">Action</th>
                    <th className="px-4 py-3 font-medium">Actor</th>
                    <th className="px-4 py-3 font-medium">Resource</th>
                    <th className="px-4 py-3 font-medium">Result</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {recentActivity.map((log) => (
                    <tr key={log.id} className="hover:bg-background/50 transition-colors">
                      <td className="px-4 py-3 text-muted">
                        {new Date(log.createdAt).toLocaleString()}
                      </td>
                      <td className="px-4 py-3 font-medium text-text">{log.action}</td>
                      <td className="px-4 py-3 text-muted">
                        {log.actor?.name || log.actorType}
                      </td>
                      <td className="px-4 py-3 text-muted">{log.resourceType}</td>
                      <td className="px-4 py-3">
                        <Badge variant={log.result === 'SUCCESS' ? 'success' : 'danger'}>
                          {log.result}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
