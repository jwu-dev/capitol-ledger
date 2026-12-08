import React, { useMemo, useState } from 'react';
import {
  ArrowDownUp,
  ExternalLink,
  LineChart as LineChartIcon,
  Search,
} from 'lucide-react';
import type {
  Chamber,
  EnrichedTrade,
  Party,
  ReturnWindow,
  SizingMode,
} from '../../shared/types';
import {
  formatCurrency,
  formatPct,
  formatPrice,
  formatShortDate,
  formatSignedCurrency,
  getPartyStyle,
  tradeAbnormal,
  tradeAmount,
  tradePnl,
  tradeReturn,
} from '../lib/format';

interface TradeFeedViewProps {
  trades: EnrichedTrade[];
  sizing: SizingMode;
  returnWindow: ReturnWindow;
  onSelectTrade: (trade: EnrichedTrade) => void;
  onSelectMember: (memberName: string) => void;
}

type SortField = 'disclosureDate' | 'transactionDate' | 'amount' | 'returnPct' | 'pnl' | 'delay';

export const TradeFeedView: React.FC<TradeFeedViewProps> = ({
  trades,
  sizing,
  returnWindow,
  onSelectTrade,
  onSelectMember,
}) => {
  const [query, setQuery] = useState<string>('');
  const [actionFilter, setActionFilter] = useState<'all' | 'buy' | 'sell'>('all');
  const [chamberFilter, setChamberFilter] = useState<'all' | Chamber>('all');
  const [partyFilter, setPartyFilter] = useState<'all' | Party>('all');
  const [outcomeFilter, setOutcomeFilter] = useState<'all' | 'wins' | 'losses'>('all');
  const [sortBy, setSortBy] = useState<SortField>('disclosureDate');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');

  const toggleSort = (field: SortField) => {
    if (sortBy === field) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortBy(field);
      setSortDir('desc');
    }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = trades.filter((t) => {
      if (actionFilter === 'buy' && t.action !== 'Purchase') return false;
      if (actionFilter === 'sell' && t.action !== 'Sale' && t.action !== 'Sale (Partial)') return false;
      if (chamberFilter !== 'all' && t.chamber !== chamberFilter) return false;
      if (partyFilter !== 'all' && t.party !== partyFilter) return false;

      const ret = tradeReturn(t, returnWindow);
      if (outcomeFilter === 'wins' && (ret === null || ret <= 0)) return false;
      if (outcomeFilter === 'losses' && (ret === null || ret >= 0)) return false;

      if (!q) return true;
      return (
        t.memberName.toLowerCase().includes(q) ||
        t.ticker.toLowerCase().includes(q) ||
        t.assetDescription.toLowerCase().includes(q) ||
        t.sector.toLowerCase().includes(q) ||
        t.stateDistrict.toLowerCase().includes(q)
      );
    });

    const mult = sortDir === 'desc' ? -1 : 1;
    return [...list].sort((a, b) => {
      if (sortBy === 'disclosureDate') return a.disclosureDate.localeCompare(b.disclosureDate) * mult;
      if (sortBy === 'transactionDate') return a.transactionDate.localeCompare(b.transactionDate) * mult;
      if (sortBy === 'amount') return (tradeAmount(a, sizing) - tradeAmount(b, sizing)) * mult;
      if (sortBy === 'delay') return (a.filingDelayDays - b.filingDelayDays) * mult;
      if (sortBy === 'returnPct') {
        return ((tradeReturn(a, returnWindow) ?? -9999) - (tradeReturn(b, returnWindow) ?? -9999)) * mult;
      }
      return ((tradePnl(a, returnWindow, sizing) ?? -9999999) - (tradePnl(b, returnWindow, sizing) ?? -9999999)) * mult;
    });
  }, [trades, query, actionFilter, chamberFilter, partyFilter, outcomeFilter, sortBy, sortDir, sizing, returnWindow]);

  return (
    <div className="space-y-4">
      {/* Filter Controls */}
      <div
        className="rounded-xl border p-4 space-y-3"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-5 relative">
            <Search
              className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2"
              style={{ color: 'var(--text-muted)' }}
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search member, ticker (NVDA, MSFT), company, sector..."
              className="w-full rounded-lg border pl-9 pr-3 py-2 text-xs sm:text-sm focus:outline-none focus:ring-2"
              style={{
                backgroundColor: 'var(--bg-input)',
                borderColor: 'var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <div className="md:col-span-7 flex flex-wrap items-center gap-2">
            {/* Action Filter */}
            <div className="inline-flex rounded-lg border p-0.5 text-xs" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}>
              {(['all', 'buy', 'sell'] as const).map((a) => (
                <button
                  key={a}
                  onClick={() => setActionFilter(a)}
                  className="px-2.5 py-1 rounded-md capitalize font-medium cursor-pointer"
                  style={{
                    backgroundColor: actionFilter === a ? 'var(--bg-surface)' : 'transparent',
                    color:
                      actionFilter === a
                        ? a === 'buy'
                          ? 'var(--gain)'
                          : a === 'sell'
                          ? 'var(--loss)'
                          : 'var(--accent-blue)'
                        : 'var(--text-muted)',
                  }}
                >
                  {a === 'all' ? 'All Actions' : a === 'buy' ? 'Purchases' : 'Sales'}
                </button>
              ))}
            </div>

            {/* Outcome Filter */}
            <div className="inline-flex rounded-lg border p-0.5 text-xs" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}>
              {(['all', 'wins', 'losses'] as const).map((o) => (
                <button
                  key={o}
                  onClick={() => setOutcomeFilter(o)}
                  className="px-2.5 py-1 rounded-md capitalize font-medium cursor-pointer"
                  style={{
                    backgroundColor: outcomeFilter === o ? 'var(--bg-surface)' : 'transparent',
                    color:
                      outcomeFilter === o
                        ? o === 'wins'
                          ? 'var(--gain)'
                          : o === 'losses'
                          ? 'var(--loss)'
                          : 'var(--accent-blue)'
                        : 'var(--text-muted)',
                  }}
                >
                  {o === 'all' ? 'All Outcomes' : o}
                </button>
              ))}
            </div>

            <select
              aria-label="Filter by chamber"
              value={chamberFilter}
              onChange={(e) => setChamberFilter(e.target.value as 'all' | Chamber)}
              className="rounded-lg border px-2.5 py-1.5 text-xs font-medium"
              style={{
                backgroundColor: 'var(--bg-input)',
                borderColor: 'var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="all">House &amp; Senate</option>
              <option value="House">House</option>
              <option value="Senate">Senate</option>
            </select>

            <select
              aria-label="Filter by party"
              value={partyFilter}
              onChange={(e) => setPartyFilter(e.target.value as 'all' | Party)}
              className="rounded-lg border px-2.5 py-1.5 text-xs font-medium"
              style={{
                backgroundColor: 'var(--bg-input)',
                borderColor: 'var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="all">All Parties</option>
              <option value="D">Democrat (D)</option>
              <option value="R">Republican (R)</option>
              <option value="I">Independent (I)</option>
            </select>
          </div>
        </div>

        <div className="flex items-center justify-between text-xs" style={{ color: 'var(--text-muted)' }}>
          <span>
            Showing <strong style={{ color: 'var(--text-primary)' }}>{filtered.length}</strong> of{' '}
            {trades.length} disclosed transactions. Click any row to inspect the stock price chart.
          </span>
          <span className="font-mono-num hidden sm:inline">
            Sort: {sortBy} ({sortDir})
          </span>
        </div>
      </div>

      {/* Live Filing Table */}
      <div
        className="rounded-xl border overflow-hidden"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs sm:text-[13px]">
            <thead>
              <tr
                className="border-b text-[11px] uppercase tracking-wider"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-muted)',
                }}
              >
                <th className="py-3 px-4 font-semibold">Member</th>
                <th className="py-3 px-3 font-semibold">Stock</th>
                <th className="py-3 px-3 font-semibold">Action</th>
                <th className="py-3 px-3 font-semibold">
                  <button onClick={() => toggleSort('amount')} className="inline-flex items-center gap-1 cursor-pointer">
                    Est. Size <ArrowDownUp className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-3 font-semibold">
                  <button onClick={() => toggleSort('transactionDate')} className="inline-flex items-center gap-1 cursor-pointer">
                    Trade / Filed <ArrowDownUp className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-3 font-semibold text-right">Live Price</th>
                <th className="py-3 px-3 font-semibold text-right">
                  <button onClick={() => toggleSort('returnPct')} className="inline-flex items-center gap-1 cursor-pointer">
                    Outcome % <ArrowDownUp className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-3 font-semibold text-right">
                  <button onClick={() => toggleSort('pnl')} className="inline-flex items-center gap-1 cursor-pointer">
                    Est. P&amp;L <ArrowDownUp className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-4 font-semibold text-right">Chart / PDF</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((t) => {
                const party = getPartyStyle(t.party);
                const isBuy = t.action === 'Purchase';
                const ret = tradeReturn(t, returnWindow);
                const abn = tradeAbnormal(t, returnWindow);
                const pnl = tradePnl(t, returnWindow, sizing);

                return (
                  <tr
                    key={t.id}
                    onClick={() => onSelectTrade(t)}
                    className="border-b transition-colors hover:bg-blue-500/5 cursor-pointer"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <td className="py-3 px-4">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectMember(t.memberName);
                        }}
                        className="font-semibold hover:underline text-left cursor-pointer"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {t.memberName}
                      </button>
                      <div className="flex items-center gap-1.5 mt-0.5 text-[11px]">
                        <span
                          className="font-mono-num font-bold px-1.5 py-0.2 rounded"
                          style={{ backgroundColor: party.bg, color: party.color }}
                        >
                          {party.label}
                        </span>
                        <span style={{ color: 'var(--text-muted)' }}>
                          {t.chamber} · {t.stateDistrict}
                        </span>
                      </div>
                    </td>

                    <td className="py-3 px-3">
                      <div className="font-mono-num font-bold">{t.ticker}</div>
                      <div className="text-[11px] truncate max-w-[160px]" style={{ color: 'var(--text-muted)' }}>
                        {t.assetDescription}
                      </div>
                    </td>

                    <td className="py-3 px-3">
                      <span
                        className="inline-block text-[11px] font-semibold px-2 py-0.5 rounded"
                        style={{
                          backgroundColor: isBuy ? 'var(--gain-soft)' : 'var(--loss-soft)',
                          color: isBuy ? 'var(--gain)' : 'var(--loss)',
                        }}
                      >
                        {t.action}
                      </span>
                      <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                        {t.owner}
                      </div>
                    </td>

                    <td className="py-3 px-3 font-mono-num">
                      <div className="font-semibold">{formatCurrency(tradeAmount(t, sizing), true)}</div>
                      <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        {t.amount.label}
                      </div>
                    </td>

                    <td className="py-3 px-3 font-mono-num">
                      <div>{formatShortDate(t.transactionDate)}</div>
                      <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        Filed {formatShortDate(t.disclosureDate)} ({t.filingDelayDays}d)
                      </div>
                    </td>

                    <td className="py-3 px-3 font-mono-num text-right">
                      <div className="font-semibold">{formatPrice(t.currentPrice)}</div>
                      <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        Ref {formatPrice(returnWindow === 'trade-date' ? t.tradeDatePrice : t.disclosureDatePrice)}
                      </div>
                    </td>

                    <td className="py-3 px-3 font-mono-num text-right">
                      <div
                        className="font-bold"
                        style={{
                          color:
                            ret === null
                              ? 'var(--text-muted)'
                              : ret >= 0
                              ? 'var(--gain)'
                              : 'var(--loss)',
                        }}
                      >
                        {formatPct(ret)}
                      </div>
                      {abn !== null && (
                        <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          vs SPY {formatPct(abn)}
                        </div>
                      )}
                    </td>

                    <td className="py-3 px-3 font-mono-num text-right">
                      <span
                        className="font-bold"
                        style={{
                          color:
                            pnl === null
                              ? 'var(--text-muted)'
                              : pnl >= 0
                              ? 'var(--gain)'
                              : 'var(--loss)',
                        }}
                      >
                        {formatSignedCurrency(pnl, true)}
                      </span>
                    </td>

                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectTrade(t);
                          }}
                          className="p-1.5 rounded-md border cursor-pointer"
                          style={{ borderColor: 'var(--border-subtle)' }}
                          title="Open Stock Price Chart"
                          aria-label={`Inspect ${t.ticker} chart`}
                        >
                          <LineChartIcon className="w-3.5 h-3.5" style={{ color: 'var(--accent-blue)' }} />
                        </button>
                        <a
                          href={t.filingUrl}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="p-1.5 rounded-md border"
                          style={{ borderColor: 'var(--border-subtle)' }}
                          title="Open Official Filing"
                          aria-label={`Open official filing for ${t.memberName}`}
                        >
                          <ExternalLink className="w-3.5 h-3.5" style={{ color: 'var(--text-secondary)' }} />
                        </a>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {filtered.length === 0 && (
          <div className="p-8 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
            No disclosed trades match the current filters.
          </div>
        )}
      </div>
    </div>
  );
};
