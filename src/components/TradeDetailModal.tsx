import React, { useEffect, useMemo, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ExternalLink, X } from 'lucide-react';
import type {
  EnrichedTrade,
  ReturnWindow,
  SizingMode,
  StockPricePoint,
} from '../../shared/types';
import {
  formatCurrency,
  formatPct,
  formatPrice,
  formatShortDate,
  formatSignedCurrency,
  getPartyStyle,
  tradeAbnormal,
  tradePnl,
  tradeReturn,
} from '../lib/format';

interface TradeDetailModalProps {
  trade: EnrichedTrade | null;
  sizing: SizingMode;
  returnWindow: ReturnWindow;
  onClose: () => void;
}

interface HistoryResponse {
  symbol: string;
  history: StockPricePoint[];
  spy: StockPricePoint[];
}

export const TradeDetailModal: React.FC<TradeDetailModalProps> = ({
  trade,
  sizing,
  returnWindow,
  onClose,
}) => {
  const [historyData, setHistoryData] = useState<HistoryResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [chartMode, setChartMode] = useState<'price' | 'indexed'>('price');

  useEffect(() => {
    if (!trade) return;
    let cancelled = false;
    setLoading(true);
    fetch(`/api/ticker/${encodeURIComponent(trade.ticker)}/history`)
      .then((r) => r.json() as Promise<HistoryResponse>)
      .then((json) => {
        if (!cancelled) {
          setHistoryData(json);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [trade]);

  const chartSeries = useMemo(() => {
    if (!trade || !historyData?.history.length) return [];

    // Show from ~45 days before trade date to present
    const txMs = new Date(`${trade.transactionDate}T00:00:00Z`).getTime();
    const startCut = new Date(txMs - 45 * 86400 * 1000).toISOString().slice(0, 10);

    const stockFiltered = historyData.history.filter((p) => p.date >= startCut);
    const spyMap = new Map(historyData.spy.map((p) => [p.date, p.close]));

    const refStock = trade.tradeDatePrice ?? stockFiltered[0]?.close ?? 1;
    const refSpyPoint =
      historyData.spy.find((p) => p.date >= trade.transactionDate) ??
      historyData.spy[0];
    const refSpy = refSpyPoint?.close ?? 1;

    return stockFiltered.map((pt) => {
      const spyClose = spyMap.get(pt.date);
      return {
        date: pt.date,
        price: pt.close,
        stockIndexed: Number(((pt.close / refStock) * 100).toFixed(2)),
        spyIndexed: spyClose ? Number(((spyClose / refSpy) * 100).toFixed(2)) : undefined,
      };
    });
  }, [trade, historyData]);

  if (!trade) return null;

  const party = getPartyStyle(trade.party);
  const dirRet = tradeReturn(trade, returnWindow);
  const abnRet = tradeAbnormal(trade, returnWindow);
  const pnl = tradePnl(trade, returnWindow, sizing);
  const isBuy = trade.action === 'Purchase';

  // Find nearest chart date for vertical markers so ReferenceLine snaps cleanly
  const nearestTxDate =
    chartSeries.find((p) => p.date >= trade.transactionDate)?.date ??
    trade.transactionDate;
  const nearestDiscDate =
    chartSeries.find((p) => p.date >= trade.disclosureDate)?.date ??
    trade.disclosureDate;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Trade details for ${trade.ticker}`}
    >
      <div
        className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl border p-6 space-y-5 shadow-2xl"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-strong)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono-num text-xl font-bold">{trade.ticker}</span>
              <span
                className="text-xs font-semibold px-2 py-0.5 rounded"
                style={{
                  backgroundColor: isBuy ? 'var(--gain-soft)' : 'var(--loss-soft)',
                  color: isBuy ? 'var(--gain)' : 'var(--loss)',
                }}
              >
                {trade.action}
              </span>
              <span
                className="text-xs font-semibold px-2 py-0.5 rounded"
                style={{ backgroundColor: party.bg, color: party.color }}
              >
                {trade.memberName} ({party.label}-{trade.stateDistrict})
              </span>
              <span
                className="text-xs px-2 py-0.5 rounded"
                style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
              >
                {trade.chamber}
              </span>
            </div>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              {trade.assetDescription} • Sector: {trade.sector} • Owner: {trade.owner}
            </p>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg border cursor-pointer"
            style={{ borderColor: 'var(--border-subtle)' }}
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Metrics Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-lg border p-3" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}>
            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>Disclosed Bracket</div>
            <div className="font-mono-num text-xs font-semibold mt-1">{trade.amount.label}</div>
            <div className="text-[11px] font-mono-num mt-0.5" style={{ color: 'var(--text-muted)' }}>
              Mid: {formatCurrency(trade.amount.midpoint)}
            </div>
          </div>

          <div className="rounded-lg border p-3" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}>
            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>Price Progression</div>
            <div className="font-mono-num text-xs font-semibold mt-1">
              {formatPrice(trade.tradeDatePrice)} → {formatPrice(trade.currentPrice)}
            </div>
            <div className="text-[11px] font-mono-num mt-0.5" style={{ color: 'var(--text-muted)' }}>
              Filed at {formatPrice(trade.disclosureDatePrice)}
            </div>
          </div>

          <div className="rounded-lg border p-3" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}>
            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Est. Outcome ({returnWindow === 'trade-date' ? 'Trade' : 'Filed'})
            </div>
            <div
              className="font-mono-num text-sm font-bold mt-1"
              style={{ color: (dirRet ?? 0) >= 0 ? 'var(--gain)' : 'var(--loss)' }}
            >
              {formatPct(dirRet)}
            </div>
            <div
              className="text-[11px] font-mono-num mt-0.5"
              style={{ color: (pnl ?? 0) >= 0 ? 'var(--gain)' : 'var(--loss)' }}
            >
              {formatSignedCurrency(pnl)}
            </div>
          </div>

          <div className="rounded-lg border p-3" style={{ backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}>
            <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>vs. S&amp;P 500 &amp; Lag</div>
            <div
              className="font-mono-num text-sm font-bold mt-1"
              style={{ color: (abnRet ?? 0) >= 0 ? 'var(--gain)' : 'var(--loss)' }}
            >
              {formatPct(abnRet)}
            </div>
            <div className="text-[11px] font-mono-num mt-0.5" style={{ color: 'var(--amber)' }}>
              Filed {trade.filingDelayDays}d after trade
            </div>
          </div>
        </div>

        {/* Stock Price / Indexed Benchmark Chart */}
        <div
          className="rounded-xl border p-4 space-y-3"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-medium">
              Historical Price Timeline — Trade Date ({formatShortDate(trade.transactionDate)}) &amp; Disclosure Date ({formatShortDate(trade.disclosureDate)})
            </div>
            <div
              className="inline-flex rounded-md p-0.5 border text-[11px] font-mono-num"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <button
                onClick={() => setChartMode('price')}
                className="px-2 py-0.5 rounded cursor-pointer"
                style={{
                  backgroundColor: chartMode === 'price' ? 'var(--accent-blue-soft)' : 'transparent',
                  color: chartMode === 'price' ? 'var(--accent-blue)' : 'var(--text-muted)',
                }}
              >
                Stock Price ($)
              </button>
              <button
                onClick={() => setChartMode('indexed')}
                className="px-2 py-0.5 rounded cursor-pointer"
                style={{
                  backgroundColor: chartMode === 'indexed' ? 'var(--accent-blue-soft)' : 'transparent',
                  color: chartMode === 'indexed' ? 'var(--accent-blue)' : 'var(--text-muted)',
                }}
              >
                vs. SPY (Base 100)
              </button>
            </div>
          </div>

          <div className="h-[250px] w-full">
            {loading ? (
              <div className="h-full flex items-center justify-center text-xs" style={{ color: 'var(--text-muted)' }}>
                Loading historical price timeline...
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartSeries} margin={{ top: 18, right: 16, left: 4, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" vertical={false} />
                  <XAxis
                    dataKey="date"
                    tick={{ fontSize: 11, fill: 'var(--text-muted)' }}
                    tickFormatter={(v: string) => v.slice(5)}
                    minTickGap={25}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: 'var(--text-muted)' }}
                    domain={['auto', 'auto']}
                    tickFormatter={(v: number) => (chartMode === 'price' ? `$${v}` : `${v}`)}
                    width={52}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-strong)',
                      borderRadius: '10px',
                      fontSize: '12px',
                    }}
                  />
                  <ReferenceLine
                    x={nearestTxDate}
                    stroke="#10b981"
                    strokeDasharray="4 3"
                    label={{ value: 'Trade', position: 'top', fill: '#10b981', fontSize: 10 }}
                  />
                  <ReferenceLine
                    x={nearestDiscDate}
                    stroke="#f59e0b"
                    strokeDasharray="4 3"
                    label={{ value: 'Filed', position: 'top', fill: '#f59e0b', fontSize: 10 }}
                  />
                  {chartMode === 'price' ? (
                    <Line
                      type="monotone"
                      dataKey="price"
                      name={`${trade.ticker} Close ($)`}
                      stroke="#3b82f6"
                      strokeWidth={2.2}
                      dot={false}
                    />
                  ) : (
                    <>
                      <Line
                        type="monotone"
                        dataKey="stockIndexed"
                        name={`${trade.ticker} (Base 100)`}
                        stroke="#10b981"
                        strokeWidth={2.2}
                        dot={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="spyIndexed"
                        name="S&P 500 SPY (Base 100)"
                        stroke="#3b82f6"
                        strokeWidth={1.8}
                        strokeDasharray="4 4"
                        dot={false}
                      />
                    </>
                  )}
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Footer Attribution & Official Link */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs">
          <div style={{ color: 'var(--text-muted)' }}>
            {!isBuy
              ? 'Note: For Sales, positive directional return reflects price decline avoided after the sale date; negative reflects post-sale appreciation.'
              : 'Estimated performance uses closing prices and STOCK Act range midpoints; exact execution prices are not disclosed in PTRs.'}
          </div>

          <a
            href={trade.filingUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg font-semibold text-white shrink-0"
            style={{ backgroundColor: 'var(--accent-blue)' }}
          >
            Official STOCK Act Filing
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>
    </div>
  );
};
