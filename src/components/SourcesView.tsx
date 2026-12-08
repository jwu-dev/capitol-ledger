import React, { useState } from 'react';
import {
  CheckCircle2,
  Database,
  ExternalLink,
  Info,
  KeyRound,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import type { DashboardPayload } from '../../shared/types';

interface SourcesViewProps {
  meta: DashboardPayload['meta'];
  tradeCount: number;
  sseConnected: boolean;
  syncing: boolean;
  onSyncNow: () => void;
  onSaveFmpKey: (apiKey: string) => Promise<void>;
}

export const SourcesView: React.FC<SourcesViewProps> = ({
  meta,
  tradeCount,
  sseConnected,
  syncing,
  onSyncNow,
  onSaveFmpKey,
}) => {
  const [fmpInput, setFmpInput] = useState<string>('');
  const [savingKey, setSavingKey] = useState<boolean>(false);
  const [keyMessage, setKeyMessage] = useState<string | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingKey(true);
    setKeyMessage(null);
    try {
      await onSaveFmpKey(fmpInput);
      setKeyMessage(
        fmpInput.trim()
          ? 'FMP connector updated and live Senate/House endpoints synced.'
          : 'Cleared FMP API key; using direct official House Clerk PTR feed.'
      );
      setFmpInput('');
    } catch {
      setKeyMessage('Failed to update API key.');
    } finally {
      setSavingKey(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Pipeline Status Card */}
      <section
        className="rounded-xl border p-6 space-y-4"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-bold flex items-center gap-2">
              <Database className="w-5 h-5" style={{ color: 'var(--accent-blue)' }} />
              Live Data Pipeline &amp; STOCK Act Methodology
            </h1>
            <p className="text-xs sm:text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
              Transparent status of government disclosure feeds, real-time market quotes, and estimated P&amp;L math.
            </p>
          </div>
          <button
            onClick={onSyncNow}
            disabled={syncing}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold text-white cursor-pointer disabled:opacity-50"
            style={{ backgroundColor: 'var(--accent-blue)' }}
          >
            <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Syncing Disclosures...' : 'Sync Official Filings Now'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="rounded-lg border p-3.5" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}>
            <div style={{ color: 'var(--text-muted)' }}>Disclosure Feed</div>
            <div className="font-mono-num font-bold mt-1 text-sm">{meta.dataSource}</div>
            <div className="mt-0.5" style={{ color: 'var(--text-muted)' }}>
              {tradeCount} equity trades · {meta.totalFilingsScanned} PTRs indexed ({meta.filingYear})
            </div>
          </div>

          <div className="rounded-lg border p-3.5" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}>
            <div style={{ color: 'var(--text-muted)' }}>Market Quotes Feed</div>
            <div className="font-mono-num font-bold mt-1 text-sm">{meta.quoteSource}</div>
            <div className="mt-0.5" style={{ color: 'var(--text-muted)' }}>
              Yahoo Finance live chart + SPY benchmark
            </div>
          </div>

          <div className="rounded-lg border p-3.5" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}>
            <div style={{ color: 'var(--text-muted)' }}>Real-Time SSE Stream</div>
            <div
              className="font-mono-num font-bold mt-1 text-sm"
              style={{ color: sseConnected ? 'var(--gain)' : 'var(--amber)' }}
            >
              {sseConnected ? 'Connected (35s quote tick)' : 'Reconnecting...'}
            </div>
            <div className="mt-0.5" style={{ color: 'var(--text-muted)' }}>
              Last synced: {new Date(meta.lastSyncedAt).toLocaleTimeString()}
            </div>
          </div>

          <div className="rounded-lg border p-3.5" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}>
            <div style={{ color: 'var(--text-muted)' }}>Optional FMP Connector</div>
            <div className="font-mono-num font-bold mt-1 text-sm">
              {meta.fmpConfigured ? 'Active (House + Senate)' : 'Not Configured'}
            </div>
            <div className="mt-0.5" style={{ color: 'var(--text-muted)' }}>
              Zero-key House Clerk XML/PDF runs by default
            </div>
          </div>
        </div>

        {meta.liveErrorNote && (
          <div
            className="rounded-lg border p-3 text-xs flex items-start gap-2"
            style={{
              backgroundColor: 'var(--amber-soft)',
              borderColor: 'var(--amber)',
              color: 'var(--text-primary)',
            }}
          >
            <Info className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--amber)' }} />
            <span>{meta.liveErrorNote}</span>
          </div>
        )}
      </section>

      {/* Methodology & Optional FMP Key Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* STOCK Act Methodology */}
        <section
          className="lg:col-span-7 rounded-xl border p-5 space-y-4"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <h2 className="font-display text-base font-semibold flex items-center gap-2">
            <ShieldCheck className="w-4 h-4" style={{ color: 'var(--gain)' }} />
            How STOCK Act Disclosures &amp; Estimated Wins/Losses Work
          </h2>

          <div className="space-y-3 text-xs sm:text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            <div className="p-3.5 rounded-lg border" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}>
              <strong style={{ color: 'var(--text-primary)' }}>1. Why “Real-Time” Means Real-Time Filing &amp; Quote Tracking:</strong>{' '}
              Under the U.S. <strong>STOCK Act of 2012</strong>, members of Congress must submit Periodic
              Transaction Reports (PTRs) for securities trades exceeding $1,000 within <strong>30 days of notification</strong>{' '}
              and no later than <strong>45 days after the transaction date</strong>. CapitolLedger tracks newly published
              PTR filings directly from the{' '}
              <a
                href="https://disclosures-clerk.house.gov/FinancialDisclosure"
                target="_blank"
                rel="noreferrer"
                className="underline"
                style={{ color: 'var(--accent-blue)' }}
              >
                U.S. House Office of the Clerk
              </a>{' '}
              while streaming live market prices via Server-Sent Events to update estimated P&amp;L in real time.
            </div>

            <div className="p-3.5 rounded-lg border" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}>
              <strong style={{ color: 'var(--text-primary)' }}>2. Dollar-Range Midpoint vs. Lower-Bound Sizing:</strong>{' '}
              PTR filings disclose tiered dollar brackets (e.g., <code className="font-mono-num">$15,001 - $50,000</code>)
              rather than exact share counts. Use the header toggle to switch all charts between the standard{' '}
              <strong>Range Midpoint</strong> ($32,501) and conservative <strong>Lower Bound</strong> ($15,001).
            </div>

            <div className="p-3.5 rounded-lg border" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}>
              <strong style={{ color: 'var(--text-primary)' }}>3. Wins, Losses &amp; S&amp;P 500 Abnormal Return (BHAR):</strong>{' '}
              Following standard academic methodology (including NBER studies on congressional portfolios),
              each trade is evaluated over two toggleable windows—<strong>Since Trade Date</strong> and{' '}
              <strong>Since Disclosure Date</strong>—and benchmarked against the S&amp;P 500 ETF (<code className="font-mono-num">SPY</code>)
              over the exact same calendar window. For <strong>Purchases</strong>, a gain occurs when the stock rises;
              for <strong>Sales</strong>, a positive directional outcome indicates a subsequent drop avoided after selling,
              while negative indicates post-sale appreciation.
            </div>
          </div>

          <div className="flex flex-wrap gap-3 text-xs pt-1">
            <a
              href="https://disclosures-clerk.house.gov/FinancialDisclosure"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 underline"
              style={{ color: 'var(--accent-blue)' }}
            >
              U.S. House Clerk Financial Disclosures <ExternalLink className="w-3 h-3" />
            </a>
            <a
              href="https://efdsearch.senate.gov/search/"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 underline"
              style={{ color: 'var(--accent-blue)' }}
            >
              U.S. Senate eFD Portal <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </section>

        {/* Optional FMP Live Senate+House Connector */}
        <section
          className="lg:col-span-5 rounded-xl border p-5 space-y-4"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <h2 className="font-display text-base font-semibold flex items-center gap-2">
            <KeyRound className="w-4 h-4" style={{ color: 'var(--accent-blue)' }} />
            Optional Live Senate + House API Connector
          </h2>

          <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            Out of the box, CapitolLedger parses official U.S. House Clerk ZIP/XML indices and PTR PDFs with zero API
            keys required. To also pull structured <strong>U.S. Senate</strong> &amp; House JSON feeds from{' '}
            <strong>Financial Modeling Prep (FMP)</strong>, optionally enter an FMP API key below (stored only in
            server memory for this session).
          </p>

          <form onSubmit={handleSave} className="space-y-3">
            <input
              type="password"
              value={fmpInput}
              onChange={(e) => setFmpInput(e.target.value)}
              placeholder="Paste optional FMP API key (or leave blank to clear)..."
              className="w-full rounded-lg border px-3 py-2 text-xs font-mono-num focus:outline-none focus:ring-2"
              style={{
                backgroundColor: 'var(--bg-input)',
                borderColor: 'var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            />
            <button
              type="submit"
              disabled={savingKey}
              className="w-full py-2 rounded-lg text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
              style={{ backgroundColor: 'var(--accent-blue)' }}
            >
              {savingKey ? 'Updating Connector...' : 'Save & Sync Connector'}
            </button>
          </form>

          {keyMessage && (
            <div
              className="rounded-lg border p-3 text-xs flex items-center gap-2"
              style={{
                backgroundColor: 'var(--gain-soft)',
                borderColor: 'var(--gain)',
                color: 'var(--gain)',
              }}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{keyMessage}</span>
            </div>
          )}

          <div
            className="rounded-lg border p-3.5 text-xs space-y-1.5"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-muted)',
            }}
          >
            <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
              Informational Disclaimer
            </div>
            <p className="leading-relaxed">
              CapitolLedger presents public STOCK Act filings and estimated market performance for informational
              and educational visualization only. Because PTR filings disclose dollar ranges rather than exact share
              counts or intraday execution prices, all profit/loss values are transparent mathematical estimates and
              do not constitute financial advice.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
};
