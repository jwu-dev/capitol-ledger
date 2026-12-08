import React, { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ExternalLink, Search, User } from 'lucide-react';
import type {
  Chamber,
  EnrichedTrade,
  MemberSummary,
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

interface MembersViewProps {
  members: MemberSummary[];
  trades: EnrichedTrade[];
  sizing: SizingMode;
  returnWindow: ReturnWindow;
  selectedMemberName: string | null;
  onSelectMemberName: (name: string) => void;
  onSelectTrade: (trade: EnrichedTrade) => void;
}

export const MembersView: React.FC<MembersViewProps> = ({
  members,
  trades,
  sizing,
  returnWindow,
  selectedMemberName,
  onSelectMemberName,
  onSelectTrade,
}) => {
  const [search, setSearch] = useState<string>('');
  const [partyFilter, setPartyFilter] = useState<'all' | Party>('all');
  const [chamberFilter, setChamberFilter] = useState<'all' | Chamber>('all');

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return members.filter((m) => {
      if (partyFilter !== 'all' && m.party !== partyFilter) return false;
      if (chamberFilter !== 'all' && m.chamber !== chamberFilter) return false;
      if (!q) return true;
      return (
        m.memberName.toLowerCase().includes(q) ||
        m.stateDistrict.toLowerCase().includes(q) ||
        m.topTickers.some((tk) => tk.toLowerCase().includes(q))
      );
    });
  }, [members, search, partyFilter, chamberFilter]);

  const activeMember = useMemo(() => {
    if (selectedMemberName) {
      const exact = members.find((m) => m.memberName === selectedMemberName);
      if (exact) return exact;
    }
    return filteredMembers[0] ?? members[0] ?? null;
  }, [members, filteredMembers, selectedMemberName]);

  useEffect(() => {
    if (!selectedMemberName && activeMember) {
      onSelectMemberName(activeMember.memberName);
    }
  }, [activeMember, selectedMemberName, onSelectMemberName]);

  const memberTrades = useMemo(() => {
    if (!activeMember) return [];
    return trades.filter((t) => t.memberName === activeMember.memberName);
  }, [trades, activeMember]);

  // Dynamic metrics reflecting the active sizing & returnWindow toggles
  const dynamicStats = useMemo(() => {
    let wins = 0;
    let losses = 0;
    let netPnl = 0;
    let totalVol = 0;
    let retSum = 0;
    let abnSum = 0;
    let abnCount = 0;

    for (const t of memberTrades) {
      totalVol += tradeAmount(t, sizing);
      const r = tradeReturn(t, returnWindow);
      const abn = tradeAbnormal(t, returnWindow);
      const p = tradePnl(t, returnWindow, sizing);
      if (r !== null) {
        retSum += r;
        if (r > 0) wins++;
        else if (r < 0) losses++;
      }
      if (abn !== null) {
        abnSum += abn;
        abnCount++;
      }
      if (p !== null) netPnl += p;
    }

    const evalCount = wins + losses;
    return {
      wins,
      losses,
      evalCount,
      winRate: evalCount > 0 ? (wins / evalCount) * 100 : null,
      netPnl,
      totalVol,
      avgRet: evalCount > 0 ? retSum / evalCount : null,
      avgAbn: abnCount > 0 ? abnSum / abnCount : null,
    };
  }, [memberTrades, sizing, returnWindow]);

  const perTradeChart = useMemo(() => {
    return memberTrades
      .map((t) => ({
        trade: t,
        label: `${t.ticker} (${t.action === 'Purchase' ? 'Buy' : 'Sell'})`,
        pnl: tradePnl(t, returnWindow, sizing) ?? 0,
        ret: tradeReturn(t, returnWindow) ?? 0,
      }))
      .slice(0, 12);
  }, [memberTrades, returnWindow, sizing]);

  const pieData = [
    { name: 'Wins', value: dynamicStats.wins, color: '#10b981' },
    { name: 'Losses', value: dynamicStats.losses, color: '#f43f5e' },
  ].filter((d) => d.value > 0);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Member Directory Sidebar (alphabetical, neutral) */}
      <aside
        className="lg:col-span-4 xl:col-span-3 rounded-xl border p-4 space-y-3 lg:sticky lg:top-20"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
            Members ({filteredMembers.length})
          </h2>
          <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            Alphabetical
          </span>
        </div>

        <div className="relative">
          <Search
            className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2"
            style={{ color: 'var(--text-muted)' }}
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search member or ticker..."
            className="w-full rounded-lg border pl-8 pr-3 py-1.5 text-xs focus:outline-none focus:ring-2"
            style={{
              backgroundColor: 'var(--bg-input)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-primary)',
            }}
          />
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <select
            aria-label="Member party filter"
            value={partyFilter}
            onChange={(e) => setPartyFilter(e.target.value as 'all' | Party)}
            className="rounded-md border px-2 py-1 text-xs"
            style={{
              backgroundColor: 'var(--bg-input)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <option value="all">All Parties</option>
            <option value="D">Democrat</option>
            <option value="R">Republican</option>
            <option value="I">Independent</option>
          </select>

          <select
            aria-label="Member chamber filter"
            value={chamberFilter}
            onChange={(e) => setChamberFilter(e.target.value as 'all' | Chamber)}
            className="rounded-md border px-2 py-1 text-xs"
            style={{
              backgroundColor: 'var(--bg-input)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <option value="all">Both Chambers</option>
            <option value="House">House</option>
            <option value="Senate">Senate</option>
          </select>
        </div>

        <div className="space-y-1 max-h-[520px] overflow-y-auto pr-1">
          {filteredMembers.map((m) => {
            const active = activeMember?.memberName === m.memberName;
            const p = getPartyStyle(m.party);
            return (
              <button
                key={m.memberName}
                onClick={() => onSelectMemberName(m.memberName)}
                className="w-full text-left px-3 py-2.5 rounded-lg border transition-all cursor-pointer"
                style={{
                  backgroundColor: active ? 'var(--accent-blue-soft)' : 'transparent',
                  borderColor: active ? 'var(--accent-blue)' : 'transparent',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold truncate">{m.memberName}</span>
                  <span
                    className="text-[10px] font-mono-num font-bold px-1.5 py-0.5 rounded shrink-0"
                    style={{ backgroundColor: p.bg, color: p.color }}
                  >
                    {p.label}-{m.stateDistrict}
                  </span>
                </div>
                <div className="flex items-center justify-between mt-1 text-[11px] font-mono-num" style={{ color: 'var(--text-muted)' }}>
                  <span>
                    {m.tradeCount} trades ({m.buyCount}B/{m.sellCount}S)
                  </span>
                  <span
                    style={{
                      color:
                        m.netEstPnlMidpoint >= 0 ? 'var(--gain)' : 'var(--loss)',
                    }}
                  >
                    {formatSignedCurrency(m.netEstPnlMidpoint, true)}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      {/* Active Member Trading Profile */}
      {activeMember ? (
        <div className="lg:col-span-8 xl:col-span-9 space-y-5">
          {/* Member Header & Metrics */}
          <section
            className="rounded-xl border p-5 space-y-4"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div
                  className="w-11 h-11 rounded-xl flex items-center justify-center"
                  style={{
                    backgroundColor: getPartyStyle(activeMember.party).bg,
                    color: getPartyStyle(activeMember.party).color,
                  }}
                >
                  <User className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="font-display text-xl sm:text-2xl font-bold">
                      {activeMember.memberName}
                    </h1>
                    <span
                      className="text-xs font-mono-num font-bold px-2 py-0.5 rounded"
                      style={{
                        backgroundColor: getPartyStyle(activeMember.party).bg,
                        color: getPartyStyle(activeMember.party).color,
                      }}
                    >
                      {activeMember.party} · {activeMember.chamber} · {activeMember.stateDistrict}
                    </span>
                  </div>
                  <div className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                    Latest disclosure: {formatShortDate(activeMember.latestFilingDate)} • Avg. reporting lag:{' '}
                    {activeMember.avgFilingDelayDays} days • Active tickers: {activeMember.topTickers.join(', ')}
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-lg border p-3" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}>
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>Disclosed Volume</div>
                <div className="font-mono-num text-lg font-bold mt-0.5">
                  {formatCurrency(dynamicStats.totalVol, true)}
                </div>
                <div className="text-[11px] font-mono-num" style={{ color: 'var(--text-muted)' }}>
                  {activeMember.buyCount} buys / {activeMember.sellCount} sells
                </div>
              </div>

              <div className="rounded-lg border p-3" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}>
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>Estimated Wins / Losses</div>
                <div className="font-mono-num text-lg font-bold mt-0.5">
                  <span style={{ color: 'var(--gain)' }}>{dynamicStats.wins}W</span>
                  <span className="mx-1 text-xs" style={{ color: 'var(--text-muted)' }}>/</span>
                  <span style={{ color: 'var(--loss)' }}>{dynamicStats.losses}L</span>
                </div>
                <div className="text-[11px] font-mono-num" style={{ color: 'var(--text-muted)' }}>
                  {dynamicStats.winRate !== null ? `${dynamicStats.winRate.toFixed(1)}% hit rate` : '—'}
                </div>
              </div>

              <div className="rounded-lg border p-3" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}>
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>Net Estimated P&amp;L</div>
                <div
                  className="font-mono-num text-lg font-bold mt-0.5"
                  style={{ color: dynamicStats.netPnl >= 0 ? 'var(--gain)' : 'var(--loss)' }}
                >
                  {formatSignedCurrency(dynamicStats.netPnl, true)}
                </div>
                <div className="text-[11px] font-mono-num" style={{ color: 'var(--text-muted)' }}>
                  Avg {formatPct(dynamicStats.avgRet)}
                </div>
              </div>

              <div className="rounded-lg border p-3" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}>
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>Avg. vs. S&amp;P 500</div>
                <div
                  className="font-mono-num text-lg font-bold mt-0.5"
                  style={{ color: (dynamicStats.avgAbn ?? 0) >= 0 ? 'var(--gain)' : 'var(--loss)' }}
                >
                  {formatPct(dynamicStats.avgAbn)}
                </div>
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  BHAR benchmark spread
                </div>
              </div>
            </div>
          </section>

          {/* Visual Charts: Per-Trade Wins/Losses Bar Chart + Win/Loss Donut */}
          <section className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <div
              className="xl:col-span-8 rounded-xl border p-5 space-y-3"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <div>
                <h2 className="font-display text-base font-semibold">
                  Estimated Win / Loss per Disclosed Position
                </h2>
                <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  Estimated dollar outcome ({sizing === 'midpoint' ? 'midpoint' : 'lower bound'}) since{' '}
                  {returnWindow === 'trade-date' ? 'trade date' : 'disclosure date'}. Click a bar to open the price graph.
                </p>
              </div>

              <div className="h-[240px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={perTradeChart} margin={{ top: 10, right: 12, left: 0, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 10, fill: 'var(--text-muted)' }} />
                    <YAxis
                      tick={{ fontSize: 11, fill: 'var(--text-muted)' }}
                      tickFormatter={(v: number) => formatCurrency(v, true)}
                      width={56}
                    />
                    <ReferenceLine y={0} stroke="var(--border-strong)" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--bg-elevated)',
                        borderColor: 'var(--border-strong)',
                        borderRadius: '10px',
                        fontSize: '12px',
                      }}
                      formatter={(val: number) => [formatSignedCurrency(val), 'Est. Outcome']}
                    />
                    <Bar
                      dataKey="pnl"
                      radius={[4, 4, 4, 4]}
                      className="cursor-pointer"
                      onClick={(entry) => {
                        const row = entry?.payload as { trade?: EnrichedTrade } | undefined;
                        if (row?.trade) onSelectTrade(row.trade);
                      }}
                    >
                      {perTradeChart.map((item) => (
                        <Cell
                          key={item.trade.id}
                          fill={item.pnl >= 0 ? '#10b981' : '#f43f5e'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div
              className="xl:col-span-4 rounded-xl border p-5 flex flex-col justify-between"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <div>
                <h2 className="font-display text-base font-semibold">Win / Loss Split</h2>
                <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                  Share of evaluated trades with positive vs. negative directional returns.
                </p>
              </div>

              <div className="h-[190px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={pieData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={52}
                      outerRadius={76}
                      paddingAngle={3}
                    >
                      {pieData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--bg-elevated)',
                        borderColor: 'var(--border-strong)',
                        borderRadius: '10px',
                        fontSize: '12px',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <div className="flex items-center justify-center gap-5 text-xs font-mono-num">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                  Wins: {dynamicStats.wins}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
                  Losses: {dynamicStats.losses}
                </span>
              </div>
            </div>
          </section>

          {/* Member Chronological Trade Ledger */}
          <section
            className="rounded-xl border overflow-hidden"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="px-5 py-3.5 border-b flex items-center justify-between" style={{ borderColor: 'var(--border-subtle)' }}>
              <h3 className="font-display text-sm font-semibold">
                Disclosed Transactions ({memberTrades.length})
              </h3>
              <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Click any row for historical stock graph
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr
                    className="border-b uppercase tracking-wider text-[11px]"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-muted)',
                    }}
                  >
                    <th className="py-2.5 px-4">Ticker</th>
                    <th className="py-2.5 px-3">Action / Owner</th>
                    <th className="py-2.5 px-3">Disclosed Range</th>
                    <th className="py-2.5 px-3">Trade Date</th>
                    <th className="py-2.5 px-3 text-right">Ref → Live</th>
                    <th className="py-2.5 px-3 text-right">Return %</th>
                    <th className="py-2.5 px-3 text-right">Est. P&amp;L</th>
                    <th className="py-2.5 px-4 text-right">Filing</th>
                  </tr>
                </thead>
                <tbody>
                  {memberTrades.map((t) => {
                    const isBuy = t.action === 'Purchase';
                    const ret = tradeReturn(t, returnWindow);
                    const pnl = tradePnl(t, returnWindow, sizing);
                    return (
                      <tr
                        key={t.id}
                        onClick={() => onSelectTrade(t)}
                        className="border-b hover:bg-blue-500/5 cursor-pointer"
                        style={{ borderColor: 'var(--border-subtle)' }}
                      >
                        <td className="py-2.5 px-4 font-mono-num font-bold">{t.ticker}</td>
                        <td className="py-2.5 px-3">
                          <span
                            className="font-semibold px-1.5 py-0.5 rounded"
                            style={{
                              backgroundColor: isBuy ? 'var(--gain-soft)' : 'var(--loss-soft)',
                              color: isBuy ? 'var(--gain)' : 'var(--loss)',
                            }}
                          >
                            {t.action}
                          </span>
                          <span className="ml-1.5" style={{ color: 'var(--text-muted)' }}>
                            {t.owner}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-mono-num">{t.amount.label}</td>
                        <td className="py-2.5 px-3 font-mono-num">{formatShortDate(t.transactionDate)}</td>
                        <td className="py-2.5 px-3 font-mono-num text-right">
                          {formatPrice(returnWindow === 'trade-date' ? t.tradeDatePrice : t.disclosureDatePrice)}{' '}
                          → {formatPrice(t.currentPrice)}
                        </td>
                        <td
                          className="py-2.5 px-3 font-mono-num font-bold text-right"
                          style={{ color: (ret ?? 0) >= 0 ? 'var(--gain)' : 'var(--loss)' }}
                        >
                          {formatPct(ret)}
                        </td>
                        <td
                          className="py-2.5 px-3 font-mono-num font-bold text-right"
                          style={{ color: (pnl ?? 0) >= 0 ? 'var(--gain)' : 'var(--loss)' }}
                        >
                          {formatSignedCurrency(pnl)}
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          <a
                            href={t.filingUrl}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1 underline"
                            style={{ color: 'var(--accent-blue)' }}
                          >
                            PDF <ExternalLink className="w-3 h-3" />
                          </a>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
};
