import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Database,
  Landmark,
  ListFilter,
  Moon,
  RefreshCw,
  Sun,
  Users,
} from 'lucide-react';
import type {
  DashboardPayload,
  EnrichedTrade,
  ReturnWindow,
  SizingMode,
} from '../shared/types';
import { OverviewView } from './components/OverviewView';
import { TradeFeedView } from './components/TradeFeedView';
import { MembersView } from './components/MembersView';
import { SourcesView } from './components/SourcesView';
import { TradeDetailModal } from './components/TradeDetailModal';

type TabId = 'overview' | 'feed' | 'members' | 'sources';

const TABS: { id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: 'Analytics & Graphs', icon: Activity },
  { id: 'feed', label: 'Live Trade Feed', icon: ListFilter },
  { id: 'members', label: 'Member Portfolios', icon: Users },
  { id: 'sources', label: 'Sources & Methodology', icon: Database },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('overview');
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState<boolean>(false);
  const [sseConnected, setSseConnected] = useState<boolean>(false);

  // Global transparent methodology controls
  const [sizing, setSizing] = useState<SizingMode>('midpoint');
  const [returnWindow, setReturnWindow] = useState<ReturnWindow>('trade-date');
  const [selectedTrade, setSelectedTrade] = useState<EnrichedTrade | null>(null);
  const [selectedMemberName, setSelectedMemberName] = useState<string | null>(null);

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('capitol_theme');
      return saved ? saved === 'dark' : true;
    } catch {
      return true;
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      localStorage.setItem('capitol_theme', darkMode ? 'dark' : 'light');
    } catch {
      // Ignore
    }
  }, [darkMode]);

  const fetchDashboard = useCallback(async () => {
    try {
      setError(null);
      const resp = await fetch('/api/dashboard');
      if (!resp.ok) throw new Error(`API returned HTTP ${resp.status}`);
      const json = (await resp.json()) as DashboardPayload;
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach CapitolLedger API');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchDashboard();
  }, [fetchDashboard]);

  // Subscribe to real-time SSE quote & disclosure stream
  useEffect(() => {
    const es = new EventSource('/api/stream');
    es.addEventListener('connected', () => setSseConnected(true));
    es.addEventListener('dashboard-update', (ev) => {
      try {
        const updated = JSON.parse((ev as MessageEvent).data) as DashboardPayload;
        setData(updated);
      } catch {
        // Ignore malformed tick
      }
    });
    es.onerror = () => setSseConnected(false);
    return () => {
      es.close();
    };
  }, []);

  const handleSyncNow = async () => {
    setSyncing(true);
    try {
      const resp = await fetch('/api/sync', { method: 'POST' });
      if (!resp.ok) throw new Error(`Sync failed (${resp.status})`);
      const json = (await resp.json()) as DashboardPayload;
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sync failed');
    } finally {
      setSyncing(false);
    }
  };

  const handleSaveFmpKey = async (apiKey: string) => {
    const resp = await fetch('/api/settings/fmp-key', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey }),
    });
    if (!resp.ok) throw new Error('Failed to save API key');
    await fetchDashboard();
  };

  const handleJumpToMember = (memberName: string) => {
    setSelectedMemberName(memberName);
    setActiveTab('members');
  };

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Sticky Header */}
      <header
        className="sticky top-0 z-30 border-b backdrop-blur-md"
        style={{
          backgroundColor: 'color-mix(in srgb, var(--bg-surface) 92%, transparent)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          {/* Brand */}
          <button
            onClick={() => setActiveTab('overview')}
            className="flex items-center gap-2.5 text-left cursor-pointer shrink-0"
          >
            <div
              className="w-9 h-9 rounded-lg flex items-center justify-center text-white"
              style={{ backgroundColor: 'var(--accent-blue)' }}
            >
              <Landmark className="w-5 h-5" />
            </div>
            <div>
              <div className="font-display text-lg font-bold leading-none tracking-tight">
                CapitolLedger
              </div>
              <div className="text-[11px] font-mono-num mt-0.5 flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
                <span
                  className={`w-1.5 h-1.5 rounded-full ${sseConnected ? 'live-dot' : ''}`}
                  style={{ backgroundColor: sseConnected ? 'var(--gain)' : 'var(--amber)' }}
                />
                {sseConnected ? 'LIVE STREAM' : 'CONNECTING'}
              </div>
            </div>
          </button>

          {/* Navigation */}
          <nav className="hidden lg:flex items-center gap-1" aria-label="Main navigation">
            {TABS.map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  onClick={() => setActiveTab(t.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium cursor-pointer transition-colors"
                  style={{
                    backgroundColor: active ? 'var(--accent-blue-soft)' : 'transparent',
                    color: active ? 'var(--accent-blue)' : 'var(--text-secondary)',
                  }}
                >
                  <Icon className="w-4 h-4" />
                  {t.label}
                </button>
              );
            })}
          </nav>

          {/* Right Action Controls */}
          <div className="flex items-center gap-2 shrink-0">
            {data && (
              <span
                className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-mono-num px-2.5 py-1 rounded-md border"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-subtle)',
                  color:
                    data.meta.dataSource === 'verified-fallback'
                      ? 'var(--amber)'
                      : 'var(--gain)',
                }}
                title="Current Congressional disclosure source"
              >
                {data.meta.dataSource === 'house-clerk-live'
                  ? 'House Clerk Live'
                  : data.meta.dataSource === 'fmp-live'
                  ? 'FMP Live'
                  : data.meta.dataSource === 'mixed-live'
                  ? 'Live + Reference'
                  : 'Reference Filings'}
              </span>
            )}

            <button
              onClick={handleSyncNow}
              disabled={syncing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer disabled:opacity-50"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-strong)',
                color: 'var(--text-primary)',
              }}
              title="Re-fetch latest official STOCK Act filings and live market prices"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Sync</span>
            </button>

            <button
              onClick={() => setDarkMode((d) => !d)}
              className="p-2 rounded-lg border cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
              aria-label="Toggle color theme"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Mobile Nav Strip */}
        <div
          className="lg:hidden border-t px-3 py-1.5 flex items-center gap-1 overflow-x-auto"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setActiveTab(t.id)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer"
                style={{
                  backgroundColor: active ? 'var(--accent-blue-soft)' : 'transparent',
                  color: active ? 'var(--accent-blue)' : 'var(--text-secondary)',
                }}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      </header>

      {/* Sub-header Global Estimation Controls Bar */}
      <div
        className="border-b"
        style={{
          backgroundColor: 'var(--bg-elevated)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div style={{ color: 'var(--text-secondary)' }}>
            US STOCK Act PTR disclosures (30–45 day statutory filing window) paired with{' '}
            <strong style={{ color: 'var(--text-primary)' }}>
              {data?.meta.quoteSource === 'yahoo-live' ? 'live Yahoo Finance quotes' : 'market quotes'}
            </strong>
            .
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Return Window Toggle */}
            <div className="flex items-center gap-1.5">
              <span style={{ color: 'var(--text-muted)' }}>Window:</span>
              <div
                className="inline-flex rounded-md border p-0.5 font-mono-num text-[11px]"
                style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
              >
                <button
                  onClick={() => setReturnWindow('trade-date')}
                  className="px-2 py-0.5 rounded cursor-pointer"
                  style={{
                    backgroundColor: returnWindow === 'trade-date' ? 'var(--accent-blue-soft)' : 'transparent',
                    color: returnWindow === 'trade-date' ? 'var(--accent-blue)' : 'var(--text-muted)',
                  }}
                >
                  Trade Date
                </button>
                <button
                  onClick={() => setReturnWindow('disclosure-date')}
                  className="px-2 py-0.5 rounded cursor-pointer"
                  style={{
                    backgroundColor: returnWindow === 'disclosure-date' ? 'var(--accent-blue-soft)' : 'transparent',
                    color: returnWindow === 'disclosure-date' ? 'var(--accent-blue)' : 'var(--text-muted)',
                  }}
                >
                  Filing Date
                </button>
              </div>
            </div>

            {/* Sizing Method Toggle */}
            <div className="flex items-center gap-1.5">
              <span style={{ color: 'var(--text-muted)' }}>Range Sizing:</span>
              <div
                className="inline-flex rounded-md border p-0.5 font-mono-num text-[11px]"
                style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
              >
                <button
                  onClick={() => setSizing('midpoint')}
                  className="px-2 py-0.5 rounded cursor-pointer"
                  style={{
                    backgroundColor: sizing === 'midpoint' ? 'var(--accent-blue-soft)' : 'transparent',
                    color: sizing === 'midpoint' ? 'var(--accent-blue)' : 'var(--text-muted)',
                  }}
                >
                  Midpoint
                </button>
                <button
                  onClick={() => setSizing('lower-bound')}
                  className="px-2 py-0.5 rounded cursor-pointer"
                  style={{
                    backgroundColor: sizing === 'lower-bound' ? 'var(--accent-blue-soft)' : 'transparent',
                    color: sizing === 'lower-bound' ? 'var(--accent-blue)' : 'var(--text-muted)',
                  }}
                >
                  Lower Bound
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6">
        {loading && !data && (
          <div
            className="rounded-xl border p-12 text-center space-y-3"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <RefreshCw className="w-7 h-7 animate-spin mx-auto" style={{ color: 'var(--accent-blue)' }} />
            <div className="font-display text-lg font-semibold">
              Fetching Official STOCK Act Disclosures &amp; Live Market Quotes...
            </div>
            <p className="text-xs max-w-md mx-auto" style={{ color: 'var(--text-muted)' }}>
              Downloading the latest House Clerk XML/PDF index and syncing real-time stock prices and S&amp;P 500
              benchmark data.
            </p>
          </div>
        )}

        {error && !data && (
          <div
            className="rounded-xl border p-8 text-center space-y-3"
            style={{
              backgroundColor: 'var(--loss-soft)',
              borderColor: 'var(--loss)',
            }}
          >
            <div className="font-semibold text-sm" style={{ color: 'var(--loss)' }}>
              Could not load data: {error}
            </div>
            <button
              onClick={() => void fetchDashboard()}
              className="px-4 py-2 rounded-lg text-xs font-semibold text-white cursor-pointer"
              style={{ backgroundColor: 'var(--accent-blue)' }}
            >
              Retry Connection
            </button>
          </div>
        )}

        {data && (
          <>
            {activeTab === 'overview' && (
              <OverviewView
                data={data}
                sizing={sizing}
                returnWindow={returnWindow}
                onSelectTrade={setSelectedTrade}
                onSelectMember={handleJumpToMember}
              />
            )}

            {activeTab === 'feed' && (
              <TradeFeedView
                trades={data.trades}
                sizing={sizing}
                returnWindow={returnWindow}
                onSelectTrade={setSelectedTrade}
                onSelectMember={handleJumpToMember}
              />
            )}

            {activeTab === 'members' && (
              <MembersView
                members={data.members}
                trades={data.trades}
                sizing={sizing}
                returnWindow={returnWindow}
                selectedMemberName={selectedMemberName}
                onSelectMemberName={setSelectedMemberName}
                onSelectTrade={setSelectedTrade}
              />
            )}

            {activeTab === 'sources' && (
              <SourcesView
                meta={data.meta}
                tradeCount={data.trades.length}
                sseConnected={sseConnected}
                syncing={syncing}
                onSyncNow={handleSyncNow}
                onSaveFmpKey={handleSaveFmpKey}
              />
            )}
          </>
        )}
      </main>

      {/* Trade Price Timeline Modal */}
      <TradeDetailModal
        trade={selectedTrade}
        sizing={sizing}
        returnWindow={returnWindow}
        onClose={() => setSelectedTrade(null)}
      />

      <footer
        className="border-t py-4 text-center text-xs"
        style={{
          borderColor: 'var(--border-subtle)',
          color: 'var(--text-muted)',
        }}
      >
        CapitolLedger • Public STOCK Act PTR Disclosures &amp; Live Market Analytics • Estimates only, not financial advice.
      </footer>
    </div>
  );
}
