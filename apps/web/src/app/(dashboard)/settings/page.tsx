'use client';

import { useState, useEffect } from 'react';
import { apiFetch } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Alert } from '@/components/ui/alert';
import { RefreshCw, Shield, Save } from 'lucide-react';

export default function SettingsPage() {
  const [org, setOrg] = useState<any>(null);
  const [members, setMembers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState('');
  const [timezone, setTimezone] = useState('UTC');
  const [currency, setCurrency] = useState('USD');
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'danger'; text: string } | null>(null);

  const loadSettings = async () => {
    setLoading(true);
    const orgRaw = localStorage.getItem('elvora_active_org');
    const orgId = orgRaw ? JSON.parse(orgRaw).id : undefined;

    if (orgId) {
      const [orgRes, memRes] = await Promise.all([
        apiFetch<any>(`/organizations/${orgId}`, {}, orgId),
        apiFetch<any[]>(`/organizations/${orgId}/members`, {}, orgId)
      ]);
      if (orgRes.success && orgRes.data) {
        setOrg(orgRes.data);
        setName(orgRes.data.name || '');
        setTimezone(orgRes.data.settings?.timezone || 'UTC');
        setCurrency(orgRes.data.settings?.defaultCurrency || 'USD');
      }
      if (memRes.success && memRes.data) {
        setMembers(memRes.data);
      }
    }
    setLoading(false);
  };

  useEffect(() => {
    loadSettings();
  }, []);

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatusMsg(null);

    const orgRaw = localStorage.getItem('elvora_active_org');
    const orgId = orgRaw ? JSON.parse(orgRaw).id : undefined;

    const res = await apiFetch(`/organizations/${orgId}`, {
      method: 'PATCH',
      body: JSON.stringify({
        name,
        settings: {
          timezone,
          defaultCurrency: currency
        }
      })
    }, orgId);

    setSaving(false);

    if (res.success) {
      setStatusMsg({ type: 'success', text: 'Organization profile updated successfully.' });
      loadSettings();
    } else {
      setStatusMsg({ type: 'danger', text: res.error?.message || 'Failed to update organization settings' });
    }
  };

  if (loading) {
    return (
      <div className="flex h-48 flex-col items-center justify-center space-y-2">
        <RefreshCw className="h-5 w-5 text-primary animate-spin" />
        <span className="text-xs text-muted">Loading workspace configuration...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-text">Workspace Settings</h1>
        <p className="text-xs text-muted mt-0.5">
          Tenant identity, regional market defaults, and role memberships
        </p>
      </div>

      {statusMsg && (
        <Alert variant={statusMsg.type} title={statusMsg.type === 'success' ? 'Saved' : 'Error'}>
          {statusMsg.text}
        </Alert>
      )}

      {/* Organization Profile Form */}
      <Card>
        <CardHeader className="p-6 pb-4">
          <CardTitle className="text-sm font-semibold text-text">Organization Profile</CardTitle>
        </CardHeader>
        <CardContent className="p-6 pt-0">
          <form onSubmit={handleUpdate} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-text mb-1">Organization Name</label>
                <Input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-text mb-1">Unique Slug (Read-only)</label>
                <Input
                  disabled
                  value={org?.slug || ''}
                  className="bg-black/5 font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-text mb-1">Default Timezone</label>
                <Input
                  required
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-text mb-1">Default Base Currency</label>
                <Input
                  required
                  maxLength={3}
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value.toUpperCase())}
                />
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <Button type="submit" disabled={saving}>
                <Save className="h-3.5 w-3.5 mr-1.5" />
                {saving ? 'Saving...' : 'Save Settings'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Team Members & Roles */}
      <Card>
        <CardHeader className="p-6 pb-4">
          <CardTitle className="text-sm font-semibold text-text">Team Members & Access Control</CardTitle>
        </CardHeader>
        <CardContent className="p-6 pt-0">
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FAF9F5] border-b border-border text-muted">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Name</th>
                  <th className="px-4 py-2.5 font-medium">Email</th>
                  <th className="px-4 py-2.5 font-medium">Role</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {members.map((m) => (
                  <tr key={m.id} className="hover:bg-background/50 transition-colors">
                    <td className="px-4 py-2.5 font-medium text-text">{m.user?.name}</td>
                    <td className="px-4 py-2.5 text-muted">{m.user?.email}</td>
                    <td className="px-4 py-2.5">
                      <span className="font-semibold text-primary">{m.role}</span>
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge variant="success">
                        {m.status}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
