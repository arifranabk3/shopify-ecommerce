'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { 
  LayoutDashboard, 
  Store, 
  CheckSquare, 
  Activity, 
  Settings, 
  Sparkles,
  ClipboardList,
  Boxes,
  LogOut,
  ChevronDown,
  Building2,
  Menu,
  X,
  Plus
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { Organization, Store as StoreType } from '@/types';
import { Modal } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();

  const [orgs, setOrgs] = useState<Organization[]>([]);
  const [activeOrg, setActiveOrg] = useState<Organization | null>(null);
  const [stores, setStores] = useState<StoreType[]>([]);
  const [activeStore, setActiveStore] = useState<StoreType | null>(null);
  const [user, setUser] = useState<{ name: string; email: string } | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // New Org Modal state
  const [showOrgModal, setShowOrgModal] = useState(false);
  const [newOrgName, setNewOrgName] = useState('');
  const [creatingOrg, setCreatingOrg] = useState(false);

  const loadOrganizations = async () => {
    const res = await apiFetch<Organization[]>('/organizations');
    if (res.success && res.data && res.data.length > 0) {
      setOrgs(res.data);
      const saved = localStorage.getItem('elvora_active_org');
      const matched = saved ? res.data.find(o => o.id === JSON.parse(saved).id) : null;
      const selected = matched || res.data[0];
      setActiveOrg(selected);
      localStorage.setItem('elvora_active_org', JSON.stringify(selected));
    }
  };

  useEffect(() => {
    const rawUser = localStorage.getItem('elvora_user');
    if (rawUser) {
      setUser(JSON.parse(rawUser));
    }
    loadOrganizations();
  }, []);

  // When active org changes, load its stores
  useEffect(() => {
    if (activeOrg) {
      apiFetch<StoreType[]>('/stores', {}, activeOrg.id).then((res) => {
        if (res.success && res.data) {
          setStores(res.data);
          const savedStore = localStorage.getItem(`elvora_store_${activeOrg.id}`);
          if (savedStore) {
            const found = res.data.find(s => s.id === savedStore);
            setActiveStore(found || (res.data.length > 0 ? res.data[0] : null));
          } else {
            setActiveStore(res.data.length > 0 ? res.data[0] : null);
          }
        }
      });
    }
  }, [activeOrg]);

  const handleOrgChange = (orgId: string) => {
    if (orgId === '__new__') {
      setShowOrgModal(true);
      return;
    }
    const found = orgs.find(o => o.id === orgId);
    if (found) {
      setActiveOrg(found);
      localStorage.setItem('elvora_active_org', JSON.stringify(found));
    }
  };

  const handleStoreChange = (storeId: string) => {
    if (storeId === '__all__') {
      setActiveStore(null);
      if (activeOrg) localStorage.removeItem(`elvora_store_${activeOrg.id}`);
      return;
    }
    const found = stores.find(s => s.id === storeId);
    if (found) {
      setActiveStore(found);
      if (activeOrg) localStorage.setItem(`elvora_store_${activeOrg.id}`, found.id);
    }
  };

  const handleCreateOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingOrg(true);
    const res = await apiFetch<Organization>('/organizations', {
      method: 'POST',
      body: JSON.stringify({ name: newOrgName })
    });
    setCreatingOrg(false);

    if (res.success && res.data) {
      setNewOrgName('');
      setShowOrgModal(false);
      await loadOrganizations();
      setActiveOrg(res.data);
      localStorage.setItem('elvora_active_org', JSON.stringify(res.data));
    } else {
      alert(`Failed to create organization: ${res.error?.message}`);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('elvora_token');
    localStorage.removeItem('elvora_user');
    localStorage.removeItem('elvora_active_org');
    router.push('/login');
  };

  const navItems = [
    { label: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
    { label: 'Stores', href: '/stores', icon: Store },
    { label: 'Product Intelligence', href: '/products', icon: Sparkles },
    { label: 'Purchase Orders', href: '/purchase-orders', icon: ClipboardList },
    { label: 'Inventory', href: '/inventory', icon: Boxes },
    { label: 'Approvals', href: '/approvals', icon: CheckSquare },
    { label: 'Activity', href: '/activity', icon: Activity },
    { label: 'Settings', href: '/settings', icon: Settings },
  ];

  return (
    <div className="flex h-screen bg-background overflow-hidden">
      {/* Mobile Menu Backdrop */}
      {mobileMenuOpen && (
        <div 
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar (Desktop + Mobile Drawer) */}
      <aside className={`fixed inset-y-0 left-0 z-50 w-64 flex flex-col bg-sidebar text-white shadow-xl lg:shadow-none transform transition-transform duration-200 ease-in-out lg:static lg:translate-x-0 ${
        mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
      }`}>
        <div className="flex h-16 items-center justify-between px-6 border-b border-white/[0.08]">
          <div className="flex items-center space-x-3">
            <div className="h-8 w-8 rounded-lg bg-primary flex items-center justify-center font-bold text-xs text-white shadow-[0_2px_8px_rgba(0,0,0,0.15)] ring-1 ring-white/20">
              E
            </div>
            <div>
              <span className="font-semibold text-sm tracking-wide block leading-none text-white">ELVORA OS</span>
              <span className="text-[10px] text-white/50 tracking-wider font-mono block mt-1 uppercase">Commerce Suite</span>
            </div>
          </div>
          <button 
            className="lg:hidden text-white/60 hover:text-white p-1 rounded-md hover:bg-white/5"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close sidebar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Tenant Organization Selector */}
        <div className="px-4 py-3.5 border-b border-white/[0.08] bg-black/10">
          <label className="text-[10px] font-semibold text-white/50 uppercase tracking-widest block mb-1.5 font-mono">
            Tenant Workspace
          </label>
          <div className="relative">
            <select
              aria-label="Select Organization"
              value={activeOrg?.id || ''}
              onChange={(e) => handleOrgChange(e.target.value)}
              className="w-full bg-white/[0.06] border border-white/[0.12] rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary appearance-none cursor-pointer pr-8 font-medium transition-colors"
            >
              {orgs.map(o => (
                <option key={o.id} value={o.id} className="bg-[#1e211c] text-white">
                  {o.name}
                </option>
              ))}
              <option value="__new__" className="bg-[#1e211c] text-primary font-semibold">
                + Create New Organization
              </option>
            </select>
            <ChevronDown className="absolute right-2.5 top-2.5 h-3.5 w-3.5 text-white/50 pointer-events-none" />
          </div>
        </div>

        {/* Navigation Items */}
        <nav className="flex-1 space-y-1 px-3 py-4 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                className={`flex items-center space-x-3 rounded-lg px-3 py-2 text-xs font-medium transition-all duration-150 ${
                  isActive
                    ? 'bg-primary text-white font-medium shadow-sm ring-1 ring-white/10'
                    : 'text-white/70 hover:bg-white/[0.06] hover:text-white'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${isActive ? 'text-white' : 'text-white/50'}`} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        {/* User bar */}
        <div className="p-4 border-t border-white/[0.08] flex items-center justify-between bg-black/20">
          <div className="flex items-center space-x-2.5 overflow-hidden pr-2">
            <div className="h-7 w-7 rounded-full bg-white/10 flex items-center justify-center text-xs font-medium text-white shrink-0">
              {user?.name ? user.name.charAt(0).toUpperCase() : 'O'}
            </div>
            <div className="overflow-hidden">
              <div className="text-xs font-medium text-white truncate">{user?.name || 'Operator'}</div>
              <div className="text-[11px] text-white/50 truncate font-mono">{user?.email || 'Logged in'}</div>
            </div>
          </div>
          <button
            onClick={handleLogout}
            title="Log out"
            className="text-white/50 hover:text-white transition-colors p-1.5 rounded-md hover:bg-white/10"
            aria-label="Log out"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Top Navbar */}
        <header className="h-16 border-b border-border/80 bg-surface flex items-center justify-between px-4 sm:px-8 shrink-0 shadow-[0_1px_2px_rgba(0,0,0,0.02)]">
          <div className="flex items-center space-x-3">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 rounded-lg border border-border text-muted hover:text-text hover:bg-black/[0.02] transition-colors"
              aria-label="Open sidebar"
            >
              <Menu className="h-5 w-5" />
            </button>

            {/* Store Scope Selector */}
            <div className="flex items-center space-x-2">
              <span className="text-xs text-muted font-medium hidden sm:inline">Store Scope:</span>
              <div className="relative">
                <select
                  aria-label="Select Store Scope"
                  value={activeStore ? activeStore.id : '__all__'}
                  onChange={(e) => handleStoreChange(e.target.value)}
                  className="bg-background border border-border/80 rounded-lg pl-3 pr-7 py-1.5 text-xs text-text font-medium focus:outline-none focus:ring-1 focus:ring-primary focus:border-primary appearance-none cursor-pointer hover:border-border transition-colors shadow-sm"
                >
                  <option value="__all__">All Accessible Stores</option>
                  {stores.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.platform})
                    </option>
                  ))}
                </select>
                <ChevronDown className="absolute right-2 top-2.5 h-3.5 w-3.5 text-muted pointer-events-none" />
              </div>
            </div>
          </div>

          <div className="flex items-center space-x-4">
            <div className="text-xs text-muted flex items-center space-x-2 bg-background/80 border border-border/80 px-3 py-1 rounded-full shadow-xs">
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse"></span>
              <span className="hidden sm:inline font-normal">Operating Mode:</span>
              <span className="font-medium text-text">Hybrid AI</span>
            </div>
          </div>
        </header>

        {/* Page Body */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-8 bg-background">
          {children}
        </main>
      </div>

      {/* Create New Org Modal */}
      <Modal
        isOpen={showOrgModal}
        onClose={() => setShowOrgModal(false)}
        title="Create New Organization"
        description="Add an isolated tenant workspace to manage additional store fleets."
      >
        <form onSubmit={handleCreateOrg} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-text mb-1">Organization Name</label>
            <Input
              required
              value={newOrgName}
              onChange={(e) => setNewOrgName(e.target.value)}
              placeholder="e.g. Apex Global Brands"
            />
          </div>
          <div className="flex justify-end space-x-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowOrgModal(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={creatingOrg}
            >
              {creatingOrg ? 'Creating...' : 'Create Workspace'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
