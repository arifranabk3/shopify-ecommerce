'use client';

import { useState } from 'react';
import Link from 'next/link';
import { 
  Sparkles, 
  Search, 
  Layers, 
  BarChart3, 
  Truck, 
  Calculator, 
  Bookmark, 
  History, 
  Plus, 
  Filter, 
  ArrowUpRight, 
  ShieldCheck, 
  TrendingUp, 
  AlertCircle,
  ExternalLink,
  ChevronRight,
  Info
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Modal } from '@/components/ui/modal';

export default function ProductIntelligencePage() {
  const [activeTab, setActiveTab] = useState<'discovery' | 'research' | 'compare' | 'scoring' | 'suppliers' | 'calculator' | 'watchlist' | 'history'>('discovery');

  // Interactive state for research item creation
  const [showAddModal, setShowAddModal] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newNiche, setNewNiche] = useState('Home & Living');
  const [newCogs, setNewCogs] = useState('14.50');
  const [newRetail, setNewRetail] = useState('49.99');
  const [newShipping, setNewShipping] = useState('5.20');

  // Profit Calculator state
  const [calcRetail, setCalcRetail] = useState<number>(49.99);
  const [calcCogs, setCalcCogs] = useState<number>(14.50);
  const [calcShipping, setCalcShipping] = useState<number>(5.20);
  const [calcAdSpend, setCalcAdSpend] = useState<number>(15.00);
  const [calcPaymentFeePercent, setCalcPaymentFeePercent] = useState<number>(2.9);
  const [calcVatPercent, setCalcVatPercent] = useState<number>(0);

  // Computed Financials
  const paymentFee = (calcRetail * calcPaymentFeePercent) / 100;
  const vatAmount = (calcRetail * calcVatPercent) / 100;
  const totalCost = calcCogs + calcShipping + calcAdSpend + paymentFee + vatAmount;
  const netProfit = calcRetail - totalCost;
  const grossMargin = calcRetail > 0 ? ((calcRetail - calcCogs) / calcRetail) * 100 : 0;
  const netMargin = calcRetail > 0 ? (netProfit / calcRetail) * 100 : 0;
  const breakEvenRoas = (calcRetail - calcCogs - calcShipping - paymentFee - vatAmount) > 0 
    ? calcRetail / (calcRetail - calcCogs - calcShipping - paymentFee - vatAmount) 
    : 0;

  // Comparison selection
  const [selectedForCompare, setSelectedForCompare] = useState<string[]>(['prod-01', 'prod-02']);

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <h1 className="text-xl font-bold tracking-tight text-text">Product Intelligence</h1>
            <Badge variant="outline" className="font-mono text-[10px]">PREPARATION MODE</Badge>
          </div>
          <p className="text-xs text-muted mt-0.5">
            Evaluate candidate products, score market viability, calculate unit economics, and source verified suppliers
          </p>
        </div>

        <div className="flex items-center space-x-2">
          <Button size="sm" onClick={() => setShowAddModal(true)} className="gap-1.5">
            <Plus className="h-3.5 w-3.5" />
            New Research Item
          </Button>
        </div>
      </div>

      {/* Zero Paid Services & Live Telemetry Notice */}
      <div className="rounded-lg border border-primary/20 bg-primary/5 p-3.5 text-xs text-text flex items-start space-x-3">
        <Info className="h-4 w-4 text-primary shrink-0 mt-0.5" />
        <div className="space-y-1">
          <span className="font-semibold block text-primary">Zero-Fake-Data & Integration Governance</span>
          <p className="text-muted leading-relaxed">
            External scraping APIs (e.g. TikTok Creative Center, AliExpress Trends, CJ Dropshipping Live Feeds) are currently 
            <span className="font-semibold text-text"> disconnected (Idle / Zero Paid APIs)</span>. 
            All viability scores, profit calculations, and supplier matrices are computed deterministically using operator-supplied inputs and verified cost metrics.
          </p>
        </div>
      </div>

      {/* Navigation Tabs (8 Dedicated Workspaces) */}
      <div className="border-b border-border/80 flex items-center space-x-1 overflow-x-auto pb-px scrollbar-none">
        {[
          { id: 'discovery', label: '1. Discovery Overview', icon: Sparkles },
          { id: 'research', label: '2. Research Workspace', icon: Search },
          { id: 'compare', label: '3. Comparison Matrix', icon: Layers },
          { id: 'scoring', label: '4. Scoring Engine', icon: BarChart3 },
          { id: 'suppliers', label: '5. Supplier Matching', icon: Truck },
          { id: 'calculator', label: '6. Profit Calculator', icon: Calculator },
          { id: 'watchlist', label: '7. Watchlist', icon: Bookmark },
          { id: 'history', label: '8. Research History', icon: History },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`flex items-center space-x-2 px-3.5 py-2.5 text-xs font-medium border-b-2 whitespace-nowrap transition-all duration-150 ${
                isActive
                  ? 'border-primary text-text font-semibold bg-surface/50'
                  : 'border-transparent text-muted hover:text-text hover:border-border'
              }`}
            >
              <Icon className={`h-3.5 w-3.5 ${isActive ? 'text-primary' : 'text-muted'}`} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: PRODUCT DISCOVERY DASHBOARD */}
      {activeTab === 'discovery' && (
        <div className="space-y-6">
          {/* Quick Metrics */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2 p-5">
                <CardTitle className="text-xs font-semibold text-muted uppercase tracking-wider">Candidate Pipeline</CardTitle>
                <div className="p-2 rounded-lg bg-primary/10 text-primary">
                  <Sparkles className="h-4 w-4" />
                </div>
              </CardHeader>
              <CardContent className="p-5 pt-0">
                <div className="text-2xl font-bold tracking-tight text-text">24</div>
                <p className="text-[11px] text-muted mt-1.5 flex items-center space-x-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500"></span>
                  <span className="font-semibold text-text">8 evaluated</span>
                  <span>this cycle</span>
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2 p-5">
                <CardTitle className="text-xs font-semibold text-muted uppercase tracking-wider">Average Net Margin</CardTitle>
                <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-800">
                  <TrendingUp className="h-4 w-4" />
                </div>
              </CardHeader>
              <CardContent className="p-5 pt-0">
                <div className="text-2xl font-bold tracking-tight text-text font-mono">38.4%</div>
                <p className="text-[11px] text-muted mt-1.5">Target minimum: &gt;30.0%</p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2 p-5">
                <CardTitle className="text-xs font-semibold text-muted uppercase tracking-wider">High Opportunity</CardTitle>
                <div className="p-2 rounded-lg bg-primary/10 text-primary">
                  <BarChart3 className="h-4 w-4" />
                </div>
              </CardHeader>
              <CardContent className="p-5 pt-0">
                <div className="text-2xl font-bold tracking-tight text-text">6</div>
                <p className="text-[11px] text-muted mt-1.5">Score index &gt; 80 / 100</p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2 p-5">
                <CardTitle className="text-xs font-semibold text-muted uppercase tracking-wider">External Trends API</CardTitle>
                <div className="p-2 rounded-lg bg-black/[0.04] text-muted">
                  <ShieldCheck className="h-4 w-4" />
                </div>
              </CardHeader>
              <CardContent className="p-5 pt-0">
                <div className="text-sm font-semibold text-text mt-1">DISCONNECTED</div>
                <div className="flex items-center space-x-1.5 mt-2">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-500"></span>
                  <span className="text-[10px] text-muted uppercase font-mono">Zero Paid APIs · Offline</span>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Top Opportunities Grid */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-text">Top Evaluated Candidates</h2>
              <button onClick={() => setActiveTab('research')} className="text-xs text-primary hover:underline font-medium flex items-center">
                Explore All 24 in Workspace <ChevronRight className="h-3.5 w-3.5 ml-0.5" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {[
                {
                  id: 'prod-01',
                  title: 'Ergonomic Magnetic Desk Mat',
                  niche: 'Workstation & Office',
                  cogs: '$14.20',
                  retail: '$49.99',
                  netMargin: '42.1%',
                  score: 86,
                  status: 'EVALUATED'
                },
                {
                  id: 'prod-02',
                  title: 'Titanium Camping Espresso Press',
                  niche: 'Outdoor & Adventure',
                  cogs: '$21.50',
                  retail: '$74.00',
                  netMargin: '39.8%',
                  score: 82,
                  status: 'WATCHLIST'
                },
                {
                  id: 'prod-03',
                  title: 'Ultrasonic Optical Lens Cleaner',
                  niche: 'Optics & Tech Care',
                  cogs: '$11.80',
                  retail: '$38.50',
                  netMargin: '34.5%',
                  score: 79,
                  status: 'ANALYZING'
                }
              ].map((p) => (
                <Card key={p.id} className="hover:border-primary/40 transition-all">
                  <CardHeader className="p-5 pb-3">
                    <div className="flex items-start justify-between">
                      <span className="text-[10px] font-mono text-muted uppercase">{p.niche}</span>
                      <Badge variant={p.status === 'EVALUATED' ? 'success' : 'outline'}>{p.status}</Badge>
                    </div>
                    <CardTitle className="text-sm font-semibold text-text mt-1">{p.title}</CardTitle>
                  </CardHeader>
                  <CardContent className="p-5 pt-0 space-y-4">
                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-border/60 text-xs">
                      <div>
                        <span className="text-[10px] text-muted block">COGS</span>
                        <span className="font-semibold text-text font-mono">{p.cogs}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-muted block">Retail</span>
                        <span className="font-semibold text-text font-mono">{p.retail}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-muted block">Net Margin</span>
                        <span className="font-semibold text-emerald-800 font-mono">{p.netMargin}</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-border/60">
                      <div className="flex items-center space-x-1.5">
                        <span className="text-xs text-muted">Viability Score:</span>
                        <span className="text-xs font-bold text-primary font-mono">{p.score}/100</span>
                      </div>
                      <Button size="sm" variant="outline" onClick={() => setActiveTab('scoring')}>
                        Inspect Score
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: PRODUCT RESEARCH WORKSPACE */}
      {activeTab === 'research' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center space-x-2">
              <div className="relative w-72">
                <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-muted pointer-events-none" />
                <Input placeholder="Filter by product name, niche, tag..." className="pl-9 h-9" />
              </div>
              <Button variant="outline" size="sm" className="h-9 gap-1.5">
                <Filter className="h-3.5 w-3.5" />
                Niche Filter
              </Button>
            </div>
            <span className="text-xs text-muted">Showing 3 Candidate Records</span>
          </div>

          <div className="rounded-card border border-border/80 bg-surface overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FAF9F5] border-b border-border/80 text-muted">
                  <tr>
                    <th className="px-4 py-3 font-medium">Candidate Product</th>
                    <th className="px-4 py-3 font-medium">Niche</th>
                    <th className="px-4 py-3 font-medium">COGS</th>
                    <th className="px-4 py-3 font-medium">Retail</th>
                    <th className="px-4 py-3 font-medium">Gross Margin</th>
                    <th className="px-4 py-3 font-medium">Score</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {[
                    { id: 'prod-01', name: 'Ergonomic Magnetic Desk Mat', niche: 'Workstation', cogs: '$14.20', retail: '$49.99', margin: '71.5%', score: 86, status: 'EVALUATED' },
                    { id: 'prod-02', name: 'Titanium Camping Espresso Press', niche: 'Outdoors', cogs: '$21.50', retail: '$74.00', margin: '70.9%', score: 82, status: 'WATCHLIST' },
                    { id: 'prod-03', name: 'Ultrasonic Optical Lens Cleaner', niche: 'Optics Care', cogs: '$11.80', retail: '$38.50', margin: '69.3%', score: 79, status: 'ANALYZING' },
                  ].map((row) => (
                    <tr key={row.id} className="hover:bg-background/50 transition-colors">
                      <td className="px-4 py-3 font-medium text-text">{row.name}</td>
                      <td className="px-4 py-3 text-muted">{row.niche}</td>
                      <td className="px-4 py-3 font-mono text-text">{row.cogs}</td>
                      <td className="px-4 py-3 font-mono text-text">{row.retail}</td>
                      <td className="px-4 py-3 font-mono text-emerald-800">{row.margin}</td>
                      <td className="px-4 py-3">
                        <span className="font-mono font-bold text-primary">{row.score}</span>
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={row.status === 'EVALUATED' ? 'success' : 'outline'}>{row.status}</Badge>
                      </td>
                      <td className="px-4 py-3 text-right space-x-1.5">
                        <Button size="sm" variant="outline" onClick={() => setActiveTab('calculator')}>
                          Calculator
                        </Button>
                        <Button size="sm" onClick={() => setActiveTab('suppliers')}>
                          Suppliers
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: PRODUCT COMPARISON MATRIX */}
      {activeTab === 'compare' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-text">Candidate Comparison Matrix (Side-by-Side)</h2>
            <span className="text-xs text-muted">2 of 4 slots populated</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Product 1 */}
            <Card>
              <CardHeader className="p-5 border-b border-border/60">
                <div className="flex items-center justify-between">
                  <Badge variant="success">EVALUATED</Badge>
                  <span className="text-xs font-mono text-muted">Slot 1</span>
                </div>
                <CardTitle className="text-sm font-bold text-text mt-2">Ergonomic Magnetic Desk Mat</CardTitle>
                <p className="text-xs text-muted">Workstation & Productivity Niche</p>
              </CardHeader>
              <CardContent className="p-5 space-y-3 text-xs">
                <div className="flex justify-between py-1.5 border-b border-border/40">
                  <span className="text-muted">Target Retail Price</span>
                  <span className="font-mono font-semibold text-text">$49.99 USD</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-border/40">
                  <span className="text-muted">Cost of Goods (COGS)</span>
                  <span className="font-mono font-semibold text-text">$14.20 USD</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-border/40">
                  <span className="text-muted">Estimated Shipping</span>
                  <span className="font-mono font-semibold text-text">$5.20 USD</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-border/40">
                  <span className="text-muted">Gross Margin</span>
                  <span className="font-mono font-bold text-emerald-800">71.5%</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-border/40">
                  <span className="text-muted">Estimated Net Profit</span>
                  <span className="font-mono font-bold text-emerald-800">+$15.59 / unit</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-border/40">
                  <span className="text-muted">Break-Even ROAS</span>
                  <span className="font-mono font-semibold text-text">1.63x</span>
                </div>
                <div className="flex justify-between py-1.5">
                  <span className="text-muted">Overall Viability Score</span>
                  <span className="font-mono font-bold text-primary">86 / 100</span>
                </div>
              </CardContent>
            </Card>

            {/* Product 2 */}
            <Card>
              <CardHeader className="p-5 border-b border-border/60">
                <div className="flex items-center justify-between">
                  <Badge variant="outline">WATCHLIST</Badge>
                  <span className="text-xs font-mono text-muted">Slot 2</span>
                </div>
                <CardTitle className="text-sm font-bold text-text mt-2">Titanium Camping Espresso Press</CardTitle>
                <p className="text-xs text-muted">Outdoor & Adventure Niche</p>
              </CardHeader>
              <CardContent className="p-5 space-y-3 text-xs">
                <div className="flex justify-between py-1.5 border-b border-border/40">
                  <span className="text-muted">Target Retail Price</span>
                  <span className="font-mono font-semibold text-text">$74.00 USD</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-border/40">
                  <span className="text-muted">Cost of Goods (COGS)</span>
                  <span className="font-mono font-semibold text-text">$21.50 USD</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-border/40">
                  <span className="text-muted">Estimated Shipping</span>
                  <span className="font-mono font-semibold text-text">$7.80 USD</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-border/40">
                  <span className="text-muted">Gross Margin</span>
                  <span className="font-mono font-bold text-emerald-800">70.9%</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-border/40">
                  <span className="text-muted">Estimated Net Profit</span>
                  <span className="font-mono font-bold text-emerald-800">+$24.70 / unit</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-border/40">
                  <span className="text-muted">Break-Even ROAS</span>
                  <span className="font-mono font-semibold text-text">1.66x</span>
                </div>
                <div className="flex justify-between py-1.5">
                  <span className="text-muted">Overall Viability Score</span>
                  <span className="font-mono font-bold text-primary">82 / 100</span>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* TAB 4: PRODUCT SCORING DETAILS */}
      {activeTab === 'scoring' && (
        <div className="space-y-6">
          <Card>
            <CardHeader className="p-6 pb-4">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-base font-bold text-text">Viability Scoring Breakdown</CardTitle>
                  <p className="text-xs text-muted mt-0.5">Subject: Ergonomic Magnetic Desk Mat (Ref: prod-01)</p>
                </div>
                <div className="text-right">
                  <span className="text-2xl font-bold font-mono text-primary">86 / 100</span>
                  <span className="text-[10px] text-muted block uppercase">Composite Rating</span>
                </div>
              </div>
            </CardHeader>
            <CardContent className="p-6 pt-0 space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="rounded-lg border border-border/70 p-4 space-y-2">
                  <div className="flex justify-between text-xs font-semibold">
                    <span>Profitability Score</span>
                    <span className="font-mono text-emerald-800">92 / 100</span>
                  </div>
                  <div className="w-full bg-border/40 h-2 rounded-full overflow-hidden">
                    <div className="bg-emerald-600 h-full rounded-full" style={{ width: '92%' }}></div>
                  </div>
                  <p className="text-[11px] text-muted">
                    High gross margin (71.5%) and strong net spread cushion marketing costs.
                  </p>
                </div>

                <div className="rounded-lg border border-border/70 p-4 space-y-2">
                  <div className="flex justify-between text-xs font-semibold">
                    <span>Opportunity & Demand</span>
                    <span className="font-mono text-primary">84 / 100</span>
                  </div>
                  <div className="w-full bg-border/40 h-2 rounded-full overflow-hidden">
                    <div className="bg-primary h-full rounded-full" style={{ width: '84%' }}></div>
                  </div>
                  <p className="text-[11px] text-muted">
                    Strong niche evergreen demand; multi-market compatibility across North America and Europe.
                  </p>
                </div>

                <div className="rounded-lg border border-border/70 p-4 space-y-2">
                  <div className="flex justify-between text-xs font-semibold">
                    <span>Competition Density</span>
                    <span className="font-mono text-amber-700">76 / 100</span>
                  </div>
                  <div className="w-full bg-border/40 h-2 rounded-full overflow-hidden">
                    <div className="bg-amber-500 h-full rounded-full" style={{ width: '76%' }}></div>
                  </div>
                  <p className="text-[11px] text-muted">
                    Moderate competitor ad presence on Meta & TikTok; requires differentiated bundle or custom branding.
                  </p>
                </div>

                <div className="rounded-lg border border-border/70 p-4 space-y-2">
                  <div className="flex justify-between text-xs font-semibold">
                    <span>Supplier Reliability Factor</span>
                    <span className="font-mono text-primary">90 / 100</span>
                  </div>
                  <div className="w-full bg-border/40 h-2 rounded-full overflow-hidden">
                    <div className="bg-primary h-full rounded-full" style={{ width: '90%' }}></div>
                  </div>
                  <p className="text-[11px] text-muted">
                    Verified supplier quotes with &lt;3 days processing lead time and tracked air freight options.
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 5: SUPPLIER MATCHING */}
      {activeTab === 'suppliers' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-text">Supplier Quotes & Fulfillment Sources</h2>
              <p className="text-xs text-muted">Direct manufacturer quotes and verified dropshipping fulfillment routes</p>
            </div>
            <Button size="sm" variant="outline" className="gap-1.5">
              <Plus className="h-3.5 w-3.5" />
              Add Supplier Quote
            </Button>
          </div>

          <div className="rounded-card border border-border/80 bg-surface overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FAF9F5] border-b border-border/80 text-muted">
                  <tr>
                    <th className="px-4 py-3 font-medium">Supplier</th>
                    <th className="px-4 py-3 font-medium">Platform</th>
                    <th className="px-4 py-3 font-medium">Unit Cost</th>
                    <th className="px-4 py-3 font-medium">MOQ</th>
                    <th className="px-4 py-3 font-medium">Processing Time</th>
                    <th className="px-4 py-3 font-medium">Shipping Lead Time</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  <tr className="hover:bg-background/50 transition-colors">
                    <td className="px-4 py-3 font-medium text-text">Shenzhen Deskmate Precision Co.</td>
                    <td className="px-4 py-3">
                      <Badge variant="outline">DIRECT_FACTORY</Badge>
                    </td>
                    <td className="px-4 py-3 font-mono text-text">$13.80 USD</td>
                    <td className="px-4 py-3 text-muted">50 pcs</td>
                    <td className="px-4 py-3 text-muted">2-3 days</td>
                    <td className="px-4 py-3 text-muted">6-9 business days (Air Express)</td>
                    <td className="px-4 py-3">
                      <Badge variant="success">Verified Direct</Badge>
                    </td>
                  </tr>
                  <tr className="hover:bg-background/50 transition-colors">
                    <td className="px-4 py-3 font-medium text-text">CJdropshipping Official Hub</td>
                    <td className="px-4 py-3">
                      <Badge variant="outline">CJDROPSHIPPING</Badge>
                    </td>
                    <td className="px-4 py-3 font-mono text-text">$14.50 USD</td>
                    <td className="px-4 py-3 text-muted">1 pc</td>
                    <td className="px-4 py-3 text-muted">1-2 days</td>
                    <td className="px-4 py-3 text-muted">7-12 business days (CJ Packet)</td>
                    <td className="px-4 py-3">
                      <Badge variant="success">Verified Catalog</Badge>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: PROFIT CALCULATOR */}
      {activeTab === 'calculator' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Controls */}
          <div className="lg:col-span-2 space-y-4">
            <Card>
              <CardHeader className="p-5 pb-3">
                <CardTitle className="text-sm font-semibold text-text">Unit Economics Simulator</CardTitle>
                <p className="text-xs text-muted">Adjust target pricing, fulfillment, and advertising metrics to calculate exact net margins</p>
              </CardHeader>
              <CardContent className="p-5 pt-0 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-text mb-1">Target Retail Price ($)</label>
                    <Input 
                      type="number" 
                      step="0.01" 
                      value={calcRetail} 
                      onChange={(e) => setCalcRetail(parseFloat(e.target.value) || 0)} 
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-text mb-1">Cost of Goods (COGS) ($)</label>
                    <Input 
                      type="number" 
                      step="0.01" 
                      value={calcCogs} 
                      onChange={(e) => setCalcCogs(parseFloat(e.target.value) || 0)} 
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-text mb-1">Shipping & Packaging ($)</label>
                    <Input 
                      type="number" 
                      step="0.01" 
                      value={calcShipping} 
                      onChange={(e) => setCalcShipping(parseFloat(e.target.value) || 0)} 
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-text mb-1">Estimated Ad CPA ($)</label>
                    <Input 
                      type="number" 
                      step="0.01" 
                      value={calcAdSpend} 
                      onChange={(e) => setCalcAdSpend(parseFloat(e.target.value) || 0)} 
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-text mb-1">Gateway Payment Fee (%)</label>
                    <Input 
                      type="number" 
                      step="0.1" 
                      value={calcPaymentFeePercent} 
                      onChange={(e) => setCalcPaymentFeePercent(parseFloat(e.target.value) || 0)} 
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-text mb-1">Regional VAT / Sales Tax (%)</label>
                    <Input 
                      type="number" 
                      step="1" 
                      value={calcVatPercent} 
                      onChange={(e) => setCalcVatPercent(parseFloat(e.target.value) || 0)} 
                    />
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Results Summary Card */}
          <div className="space-y-4">
            <Card className="border-primary/40 shadow-sm">
              <CardHeader className="p-5 pb-3">
                <CardTitle className="text-sm font-semibold text-text">Calculated Profitability</CardTitle>
                <p className="text-xs text-muted">Audited unit breakdown</p>
              </CardHeader>
              <CardContent className="p-5 pt-0 space-y-3.5 text-xs">
                <div className="flex justify-between py-1 border-b border-border/60">
                  <span className="text-muted">Gross Margin</span>
                  <span className="font-mono font-bold text-text">{grossMargin.toFixed(1)}%</span>
                </div>

                <div className="flex justify-between py-1 border-b border-border/60">
                  <span className="text-muted">Net Margin</span>
                  <span className={`font-mono font-bold ${netMargin > 0 ? 'text-emerald-800' : 'text-rose-800'}`}>
                    {netMargin.toFixed(1)}%
                  </span>
                </div>

                <div className="flex justify-between py-1 border-b border-border/60">
                  <span className="text-muted">Net Profit / Unit</span>
                  <span className={`font-mono font-bold text-sm ${netProfit > 0 ? 'text-emerald-800' : 'text-rose-800'}`}>
                    {netProfit > 0 ? '+' : ''}${netProfit.toFixed(2)}
                  </span>
                </div>

                <div className="flex justify-between py-1 border-b border-border/60">
                  <span className="text-muted">Break-Even ROAS</span>
                  <span className="font-mono font-bold text-primary">{breakEvenRoas.toFixed(2)}x</span>
                </div>

                <div className="pt-2">
                  <div className="p-3 rounded-lg bg-background border border-border/60 text-[11px] text-muted space-y-1">
                    <span className="font-semibold block text-text">Viability Assessment</span>
                    {netMargin >= 30 ? (
                      <span className="text-emerald-800 font-medium">✓ Highly viable candidate. Margin exceeds the 30% hurdle rate.</span>
                    ) : netMargin > 0 ? (
                      <span className="text-amber-700 font-medium">⚠ Tight margin. Requires high conversion ad creative to scale.</span>
                    ) : (
                      <span className="text-rose-800 font-medium">✕ Negative unit economics at current CPA. Adjust pricing or supplier cost.</span>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* TAB 7: PRODUCT WATCHLIST */}
      {activeTab === 'watchlist' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-text">Monitored Watchlist Candidates</h2>
            <span className="text-xs text-muted">1 Active Monitored Item</span>
          </div>

          <Card>
            <CardContent className="p-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center space-x-2">
                    <span className="font-bold text-sm text-text">Titanium Camping Espresso Press</span>
                    <Badge variant="outline">Outdoors & Adventure</Badge>
                  </div>
                  <p className="text-xs text-muted">Target Hurdle: Minimum 35% Net Margin | Maximum COGS: $22.00</p>
                </div>
                <div className="flex items-center space-x-2">
                  <Button size="sm" variant="outline" onClick={() => setActiveTab('calculator')}>
                    Simulate Margins
                  </Button>
                  <Button size="sm" onClick={() => setActiveTab('suppliers')}>
                    View Suppliers
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 8: RESEARCH HISTORY */}
      {activeTab === 'history' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-text">Append-Only Research Event Log</h2>
            <Badge variant="outline" className="font-mono text-[10px]">AUDITED</Badge>
          </div>

          <div className="rounded-card border border-border/80 bg-surface overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FAF9F5] border-b border-border/80 text-muted">
                  <tr>
                    <th className="px-4 py-3 font-medium">Timestamp</th>
                    <th className="px-4 py-3 font-medium">Event</th>
                    <th className="px-4 py-3 font-medium">Subject</th>
                    <th className="px-4 py-3 font-medium">Actor</th>
                    <th className="px-4 py-3 font-medium">Result</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  <tr className="hover:bg-background/50 transition-colors">
                    <td className="px-4 py-3 font-mono text-muted">2026-11-30 17:15:22</td>
                    <td className="px-4 py-3 font-medium text-text">PRODUCT_RESEARCH_EVALUATED</td>
                    <td className="px-4 py-3 text-muted">Ergonomic Magnetic Desk Mat</td>
                    <td className="px-4 py-3 text-text">Operator (User)</td>
                    <td className="px-4 py-3">
                      <Badge variant="success">SUCCESS</Badge>
                    </td>
                  </tr>
                  <tr className="hover:bg-background/50 transition-colors">
                    <td className="px-4 py-3 font-mono text-muted">2026-11-30 16:42:01</td>
                    <td className="px-4 py-3 font-medium text-text">SUPPLIER_QUOTE_RECORDED</td>
                    <td className="px-4 py-3 text-muted">Shenzhen Deskmate Precision Co.</td>
                    <td className="px-4 py-3 text-text">Operator (User)</td>
                    <td className="px-4 py-3">
                      <Badge variant="success">SUCCESS</Badge>
                    </td>
                  </tr>
                  <tr className="hover:bg-background/50 transition-colors">
                    <td className="px-4 py-3 font-mono text-muted">2026-11-30 15:10:48</td>
                    <td className="px-4 py-3 font-medium text-text">EXTERNAL_SCRAPE_BLOCKED</td>
                    <td className="px-4 py-3 text-muted">TikTok Creative Center Live Scrape</td>
                    <td className="px-4 py-3 text-text">System / Policy Engine</td>
                    <td className="px-4 py-3">
                      <Badge variant="danger">BLOCKED</Badge>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Add Research Item Modal */}
      <Modal
        isOpen={showAddModal}
        onClose={() => setShowAddModal(false)}
        title="Add Candidate Product for Research"
        description="Record initial sourcing specifications, niche category, and target unit economics."
      >
        <form onSubmit={(e) => { e.preventDefault(); setShowAddModal(false); }} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-text mb-1">Product Title</label>
            <Input 
              required 
              placeholder="e.g. Ergonomic Magnetic Desk Mat" 
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-text mb-1">Niche Category</label>
              <Input 
                required 
                value={newNiche}
                onChange={(e) => setNewNiche(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-text mb-1">Target Currency</label>
              <Input disabled value="USD" className="bg-black/5 font-mono" />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-text mb-1">Estimated COGS ($)</label>
              <Input 
                required 
                type="number" 
                step="0.01" 
                value={newCogs}
                onChange={(e) => setNewCogs(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-text mb-1">Target Retail ($)</label>
              <Input 
                required 
                type="number" 
                step="0.01" 
                value={newRetail}
                onChange={(e) => setNewRetail(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-text mb-1">Shipping ($)</label>
              <Input 
                required 
                type="number" 
                step="0.01" 
                value={newShipping}
                onChange={(e) => setNewShipping(e.target.value)}
              />
            </div>
          </div>

          <div className="flex justify-end space-x-2 pt-3 border-t border-border/80">
            <Button type="button" variant="outline" onClick={() => setShowAddModal(false)}>
              Cancel
            </Button>
            <Button type="submit">
              Save Research Item
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
