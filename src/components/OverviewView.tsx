import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Clock,
  DollarSign,
  TrendingUp,
} from 'lucide-react';
import type {
  DashboardPayload,
  EnrichedTrade,
  ReturnWindow,
  SizingMode,
} from '../../shared/types';
import {
  formatCurrency,
  formatPct,
  formatPrice,
  formatSignedCurrency,
  tradeAbnormal,
  tradeAmount,
  tradePnl,
  tradeReturn,
} from '../lib/format';

interface OverviewViewProps {
  data: DashboardPayload;
  sizing: SizingMode;
  returnWindow: ReturnWindow;
  onSelectTrade: (trade: EnrichedTrade) => void;
  onSelectMember: (memberName: string) => void;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  data,
  sizing,
  returnWindow,
  onSelectTrade,
  onSelectMember,
}) => {
  const [outcomeMetric, setOutcomeMetric] = useState<'pnl' | 'pct'>('pnl');

  const kpis = useMemo(() => {
    let totalVol = 0;
    let buyVol = 0;
    let sellVol = 0;
    let buyCount = 0;
    let sellCount = 0;
    let wins = 0;
    let losses = 0;
    let netPnl = 0;
    let retSum = 0;
    let retCount = 0;
    let abnSum = 0;
    let abnCount = 0;
    let delaySum = 0;

    for (const t of data.trades) {
      const amt = tradeAmount(t, sizing);
      totalVol += amt;
      delaySum += t.filingDelayDays;

      if (t.action === 'Purchase') {
        buyCount++;
        buyVol += amt;
      } else if (t.action === 'Sale' || t.action === 'Sale (Partial)') {
        sellCount++;
        sellVol += amt;
      }

      const ret = tradeReturn(t, returnWindow);
      const abn = tradeAbnormal(t, returnWindow);
      const pnl = tradePnl(t, returnWindow, sizing);

      if (ret !== null) {
        retSum += ret;
        retCount++;
        if (ret > 0) wins++;
        else if (ret < 0) losses++;
      }
      if (abn !== null) {
        abnSum += abn;
        abnCount++;
      }
      if (pnl !== null) {
        netPnl += pnl;
      }
    }

    const evaluated = wins + losses;
    return {
      totalVol,
      buyVol,
      sellVol,
      buyCount,
      sellCount,
      wins,
      losses,
      hitRate: evaluated > 0 ? (wins / evaluated) * 100 : 0,
      netPnl,
      avgRet: retCount > 0 ? retSum / retCount : 0,
      avgAbn: abnCount > 0 ? abnSum / abnCount : 0,
      avgDelay: data.trades.length > 0 ? Math.round(delaySum / data.trades.length) : 0,
    };
  }, [data.trades, sizing, returnWindow]);

  // Top 6 estimated wins + Top 6 estimated losses for the diverging bar chart
  const winLossChartData = useMemo(() => {
    const scored = data.trades
      .map((t) => {
        const pnl = tradePnl(t, returnWindow, sizing);
        const ret = tradeReturn(t, returnWindow);
        return {
          trade: t,
          value: outcomeMetric === 'pnl' ? pnl : ret,
          pnl,
          ret,
          label: `${t.ticker} · ${t.memberName.split(' ').slice(-1)[0]}`,
        };
      })
      .filter((row): row is typeof row & { value: number } => row.value !== null);

    const winners = scored
      .filter((r) => r.value > 0)
      .sort((a, b) => b.value - a.value)
      .slice(0, 6);
    const losers = scored
      .filter((r) => r.value < 0)
      .sort((a, b) => a.value - b.value)
      .slice(0, 6)
      .reverse();

    return [...winners, ...losers];
  }, [data.trades, returnWindow, sizing, outcomeMetric]);

  const buyRatioPct = kpis.totalVol > 0 ? (kpis.buyVol / kpis.totalVol) * 100 : 50;

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* KPI 1: Disclosed Volume */}
        <div
          className="rounded-xl border p-4 space-y-2.5"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex items-center justify-between text-xs" style={{ color: 'var(--text-muted)' }}>
            <span>Disclosed Volume ({sizing === 'midpoint' ? 'Midpoint' : 'Lower Bound'})</span>
            <DollarSign className="w-4 h-4" style={{ color: 'var(--accent-blue)' }} />
          </div>
          <div className="font-mono-num text-2xl font-bold tracking-tight">
            {formatCurrency(kpis.totalVol, true)}
          </div>
          <div className="space-y-1">
            <div className="h-1.5 rounded-full overflow-hidden flex" style={{ backgroundColor: 'var(--bg-elevated)' }}>
              <div style={{ width: `${buyRatioPct}%`, backgroundColor: 'var(--gain)' }} />
              <div style={{ width: `${100 - buyRatioPct}%`, backgroundColor: 'var(--loss)' }} />
            </div>
            <div className="flex justify-between text-[11px] font-mono-num">
              <span style={{ color: 'var(--gain)' }}>{kpis.buyCount} Buys</span>
              <span style={{ color: 'var(--loss)' }}>{kpis.sellCount} Sells</span>
            </div>
          </div>
        </div>

        {/* KPI 2: Wins vs Losses Hit Rate */}
        <div
          className="rounded-xl border p-4 space-y-2.5"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex items-center justify-between text-xs" style={{ color: 'var(--text-muted)' }}>
            <span>Estimated Wins vs. Losses</span>
            <Activity className="w-4 h-4" style={{ color: 'var(--gain)' }} />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="font-mono-num text-2xl font-bold" style={{ color: 'var(--gain)' }}>
              {kpis.wins}W
            </span>
            <span className="text-sm" style={{ color: 'var(--text-muted)' }}>/</span>
            <span className="font-mono-num text-2xl font-bold" style={{ color: 'var(--loss)' }}>
              {kpis.losses}L
            </span>
            <span
              className="ml-auto text-xs font-mono-num px-2 py-0.5 rounded-full"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                color: 'var(--text-secondary)',
              }}
            >
              {kpis.hitRate.toFixed(1)}% win rate
            </span>
          </div>
          <div className="h-1.5 rounded-full overflow-hidden flex" style={{ backgroundColor: 'var(--bg-elevated)' }}>
            <div style={{ width: `${kpis.hitRate}%`, backgroundColor: 'var(--gain)' }} />
            <div style={{ width: `${100 - kpis.hitRate}%`, backgroundColor: 'var(--loss)' }} />
          </div>
        </div>

        {/* KPI 3: Net Estimated Dollar P&L */}
        <div
          className="rounded-xl border p-4 space-y-2.5"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex items-center justify-between text-xs" style={{ color: 'var(--text-muted)' }}>
            <span>Net Estimated P&amp;L ({returnWindow === 'trade-date' ? 'Trade Date' : 'Filing Date'})</span>
            <TrendingUp
              className="w-4 h-4"
              style={{ color: kpis.netPnl >= 0 ? 'var(--gain)' : 'var(--loss)' }}
            />
          </div>
          <div
            className="font-mono-num text-2xl font-bold tracking-tight"
            style={{ color: kpis.netPnl >= 0 ? 'var(--gain)' : 'var(--loss)' }}
          >
            {formatSignedCurrency(kpis.netPnl, true)}
          </div>
          <div className="text-xs font-mono-num" style={{ color: 'var(--text-secondary)' }}>
            Avg. directional outcome:{' '}
            <strong style={{ color: kpis.avgRet >= 0 ? 'var(--gain)' : 'var(--loss)' }}>
              {formatPct(kpis.avgRet)}
            </strong>
          </div>
        </div>

        {/* KPI 4: Avg Abnormal Return vs SPY & Filing Delay */}
        <div
          className="rounded-xl border p-4 space-y-2.5"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex items-center justify-between text-xs" style={{ color: 'var(--text-muted)' }}>
            <span>Avg. Spread vs. S&amp;P 500 (BHAR)</span>
            <Clock className="w-4 h-4" style={{ color: 'var(--amber)' }} />
          </div>
          <div
            className="font-mono-num text-2xl font-bold tracking-tight"
            style={{ color: kpis.avgAbn >= 0 ? 'var(--gain)' : 'var(--loss)' }}
          >
            {formatPct(kpis.avgAbn)}
          </div>
          <div className="text-xs font-mono-num" style={{ color: 'var(--text-secondary)' }}>
            Avg. STOCK Act disclosure lag:{' '}
            <strong style={{ color: 'var(--amber)' }}>{kpis.avgDelay} days</strong>
          </div>
        </div>
      </section>

      {/* Primary Charts Row: Cumulative Return Curve + Wins/Losses Diverging Bars */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Chart 1: Cumulative Congressional Purchases vs S&P 500 */}
        <div
          className="lg:col-span-7 rounded-xl border p-5 space-y-3"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold">
                Disclosed Purchases Index vs. S&amp;P 500 (SPY)
              </h2>
              <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                Dollar-weighted cumulative return of disclosed stock purchases indexed to 100 vs. SPY benchmark.
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs font-mono-num">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: 'var(--gain)' }} />
                Congress Buys
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: 'var(--accent-blue)' }} />
                S&amp;P 500 (SPY)
              </span>
            </div>
          </div>

          <div className="h-[290px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={data.cumulativeCurve}
                margin={{ top: 10, right: 12, left: 0, bottom: 4 }}
              >
                <defs>
                  <linearGradient id="congressFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 11, fill: 'var(--text-muted)' }}
                  tickFormatter={(v: string) => v.slice(5)}
                  minTickGap={28}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: 'var(--text-muted)' }}
                  domain={['auto', 'auto']}
                  width={42}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--border-strong)',
                    borderRadius: '10px',
                    fontSize: '12px',
                    color: 'var(--text-primary)',
                  }}
                  formatter={(value: number, name: string) => [
                    `${value.toFixed(2)} (${formatPct(value - 100)})`,
                    name === 'congressPurchaseIndex' ? 'Congress Buys Index' : 'S&P 500 (SPY)',
                  ]}
                />
                <ReferenceLine y={100} stroke="var(--border-strong)" strokeDasharray="4 4" />
                <Area
                  type="monotone"
                  dataKey="congressPurchaseIndex"
                  stroke="#10b981"
                  strokeWidth={2.4}
                  fill="url(#congressFill)"
                  dot={false}
                />
                <Area
                  type="monotone"
                  dataKey="spyIndex"
                  stroke="#3b82f6"
                  strokeWidth={2}
                  strokeDasharray="5 4"
                  fill="transparent"
                  dot={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 2: Top Estimated Wins & Losses Bar Chart */}
        <div
          className="lg:col-span-5 rounded-xl border p-5 space-y-3"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold">
                Largest Trade Wins &amp; Losses
              </h2>
              <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                Click any bar to inspect the stock chart &amp; official filing.
              </p>
            </div>
            <div
              className="inline-flex rounded-md p-0.5 border text-[11px] font-mono-num"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <button
                onClick={() => setOutcomeMetric('pnl')}
                className="px-2 py-1 rounded cursor-pointer"
                style={{
                  backgroundColor: outcomeMetric === 'pnl' ? 'var(--bg-surface)' : 'transparent',
                  color: outcomeMetric === 'pnl' ? 'var(--accent-blue)' : 'var(--text-muted)',
                }}
              >
                $ Est. P&amp;L
              </button>
              <button
                onClick={() => setOutcomeMetric('pct')}
                className="px-2 py-1 rounded cursor-pointer"
                style={{
                  backgroundColor: outcomeMetric === 'pct' ? 'var(--bg-surface)' : 'transparent',
                  color: outcomeMetric === 'pct' ? 'var(--accent-blue)' : 'var(--text-muted)',
                }}
              >
                % Return
              </button>
            </div>
          </div>

          <div className="h-[290px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={winLossChartData}
                layout="vertical"
                margin={{ top: 4, right: 16, left: 6, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" horizontal={false} />
                <XAxis
                  type="number"
                  tick={{ fontSize: 11, fill: 'var(--text-muted)' }}
                  tickFormatter={(v: number) =>
                    outcomeMetric === 'pnl' ? formatCurrency(v, true) : `${v}%`
                  }
                />
                <YAxis
                  type="category"
                  dataKey="label"
                  width={106}
                  tick={{ fontSize: 11, fill: 'var(--text-secondary)' }}
                />
                <ReferenceLine x={0} stroke="var(--border-strong)" />
                <Tooltip
                  cursor={{ fill: 'var(--accent-blue-soft)' }}
                  contentStyle={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--border-strong)',
                    borderRadius: '10px',
                    fontSize: '12px',
                    color: 'var(--text-primary)',
                  }}
                  formatter={(value: number) => [
                    outcomeMetric === 'pnl'
                      ? formatSignedCurrency(value)
                      : formatPct(value),
                    outcomeMetric === 'pnl' ? 'Est. Dollar Outcome' : 'Directional Return',
                  ]}
                />
                <Bar
                  dataKey="value"
                  radius={[4, 4, 4, 4]}
                  onClick={(entry) => {
                    const row = entry?.payload as { trade?: EnrichedTrade } | undefined;
                    if (row?.trade) onSelectTrade(row.trade);
                  }}
                  className="cursor-pointer"
                >
                  {winLossChartData.map((item) => (
                    <Cell
                      key={item.trade.id}
                      fill={item.value >= 0 ? '#10b981' : '#f43f5e'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Secondary Charts Row: Monthly Buy/Sell Volume + Sector Allocation */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Chart 3: Monthly Buy vs Sell Volume */}
        <div
          className="lg:col-span-7 rounded-xl border p-5 space-y-3"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold flex items-center gap-2">
                <BarChart3 className="w-4 h-4" style={{ color: 'var(--accent-blue)' }} />
                Monthly Disclosed Buy vs. Sell Volume
              </h2>
              <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                Estimated dollar midpoint of reported stock purchases and sales by transaction month.
              </p>
            </div>
          </div>

          <div className="h-[245px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data.monthlyVolume}
                margin={{ top: 10, right: 12, left: 0, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'var(--text-muted)' }} />
                <YAxis
                  tick={{ fontSize: 11, fill: 'var(--text-muted)' }}
                  tickFormatter={(v: number) => formatCurrency(v, true)}
                  width={54}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--border-strong)',
                    borderRadius: '10px',
                    fontSize: '12px',
                    color: 'var(--text-primary)',
                  }}
                  formatter={(value: number, name: string) => [
                    formatCurrency(value),
                    name === 'buyVolume' ? 'Purchases (Est.)' : 'Sales (Est.)',
                  ]}
                />
                <Bar dataKey="buyVolume" name="buyVolume" fill="#10b981" radius={[4, 4, 0, 0]} />
                <Bar dataKey="sellVolume" name="sellVolume" fill="#f43f5e" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 4: Sector Exposure Breakdown */}
        <div
          className="lg:col-span-5 rounded-xl border p-5 space-y-3"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div>
            <h2 className="font-display text-base font-semibold">
              Disclosed Activity by Market Sector
            </h2>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
              Total disclosed dollar volume across tracked equity sectors.
            </p>
          </div>

          <div className="h-[245px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data.sectors.slice(0, 7)}
                layout="vertical"
                margin={{ top: 4, right: 14, left: 8, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" horizontal={false} />
                <XAxis
                  type="number"
                  tick={{ fontSize: 11, fill: 'var(--text-muted)' }}
                  tickFormatter={(v: number) => formatCurrency(v, true)}
                />
                <YAxis
                  type="category"
                  dataKey="sector"
                  width={126}
                  tick={{ fontSize: 11, fill: 'var(--text-secondary)' }}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--border-strong)',
                    borderRadius: '10px',
                    fontSize: '12px',
                    color: 'var(--text-primary)',
                  }}
                  formatter={(value: number) => [formatCurrency(value), 'Est. Volume']}
                />
                <Bar dataKey="volumeMidpoint" fill="#3b82f6" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Most Actively Traded Tickers Strip */}
      <section
        className="rounded-xl border p-5 space-y-4"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-semibold">
              Most Actively Disclosed Stocks (Live Quotes)
            </h2>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
              Sorted by disclosed dollar volume across all active filings.
            </p>
          </div>
          <span className="text-xs font-mono-num" style={{ color: 'var(--text-muted)' }}>
            {data.topTickers.length} unique tickers tracked
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {data.topTickers.slice(0, 8).map((tk) => {
            const firstTrade = data.trades.find((t) => t.ticker === tk.ticker);
            return (
              <button
                key={tk.ticker}
                onClick={() => {
                  if (firstTrade) onSelectTrade(firstTrade);
                }}
                className="text-left rounded-lg border p-3.5 transition-all hover:border-blue-500/60 cursor-pointer space-y-2"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-mono-num text-sm font-bold">{tk.ticker}</div>
                    <div className="text-[11px] truncate max-w-[140px]" style={{ color: 'var(--text-muted)' }}>
                      {tk.sector}
                    </div>
                  </div>
                  <div className="text-right font-mono-num">
                    <div className="text-sm font-semibold">{formatPrice(tk.currentPrice)}</div>
                    {tk.dayChangePct !== null && (
                      <div
                        className="text-[11px] inline-flex items-center"
                        style={{ color: tk.dayChangePct >= 0 ? 'var(--gain)' : 'var(--loss)' }}
                      >
                        {tk.dayChangePct >= 0 ? (
                          <ArrowUpRight className="w-3 h-3" />
                        ) : (
                          <ArrowDownRight className="w-3 h-3" />
                        )}
                        {formatPct(tk.dayChangePct)}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between text-[11px] font-mono-num pt-1 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
                  <span>
                    <span style={{ color: 'var(--gain)' }}>{tk.buyCount}B</span> /{' '}
                    <span style={{ color: 'var(--loss)' }}>{tk.sellCount}S</span>
                  </span>
                  <span style={{ color: 'var(--text-secondary)' }}>
                    {formatCurrency(tk.totalVolumeMidpoint, true)}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Recent Active Filers Quick Jump */}
        <div className="pt-2 border-t flex flex-wrap items-center gap-2 text-xs" style={{ borderColor: 'var(--border-subtle)' }}>
          <span style={{ color: 'var(--text-muted)' }}>Inspect member portfolio:</span>
          {data.members.slice(0, 8).map((m) => (
            <button
              key={m.memberName}
              onClick={() => onSelectMember(m.memberName)}
              className="px-2.5 py-1 rounded-md border text-xs font-medium cursor-pointer transition-colors hover:border-blue-500"
              style={{
                backgroundColor: 'var(--bg-elevated)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              {m.memberName} ({m.party}-{m.stateDistrict})
            </button>
          ))}
        </div>
      </section>
    </div>
  );
};
