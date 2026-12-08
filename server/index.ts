import express from 'express';
import cors from 'cors';
import type { DashboardPayload, RawCongressTrade } from '../shared/types';
import {
  buildCumulativePerformanceCurve,
  buildMemberSummaries,
  buildMonthlyVolume,
  buildSectorSummaries,
  buildTickerActivity,
  enrichTrades,
} from './analytics';
import { getFallbackTrades } from './fallbackData';
import { fetchFmpTrades, fetchLiveHouseClerkTrades } from './houseClerkService';
import { fetchMarketDataBatch, getCachedHistory } from './marketDataService';

const app = express();
const PORT = Number(process.env.PORT ?? 4001);

app.use(cors());
app.use(express.json());

let fmpApiKey = process.env.FMP_API_KEY ?? '';
let cachedPayload: DashboardPayload | null = null;
let isRefreshing = false;

const sseClients = new Set<express.Response>();

function broadcastSse(event: string, data: unknown) {
  const frame = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(frame);
    } catch {
      sseClients.delete(res);
    }
  }
}

async function buildDashboard(options?: {
  forceFilingsRefresh?: boolean;
  forceQuoteRefresh?: boolean;
}): Promise<DashboardPayload> {
  if (isRefreshing && cachedPayload) {
    return cachedPayload;
  }
  isRefreshing = true;

  try {
    let rawTrades: RawCongressTrade[] = [];
    let dataSource: DashboardPayload['meta']['dataSource'] = 'verified-fallback';
    let filingYear = new Date().getUTCFullYear();
    let totalFilingsScanned = 0;
    let liveErrorNote: string | undefined;

    // 1. Try optional FMP live connector (House + Senate) if user configured a key
    const fmpTrades = fmpApiKey ? await fetchFmpTrades(fmpApiKey) : [];

    // 2. Fetch official U.S. House Clerk PTR disclosures (free, zero API key!)
    const houseRes = await fetchLiveHouseClerkTrades({
      maxFilingsToParse: 32,
      forceRefresh: options?.forceFilingsRefresh ?? false,
    });
    filingYear = houseRes.filingYear;
    totalFilingsScanned = houseRes.totalFilingsScanned;
    if (houseRes.error) {
      liveErrorNote = houseRes.error;
    }

    if (fmpTrades.length > 0 && houseRes.trades.length > 0) {
      rawTrades = [...fmpTrades, ...houseRes.trades];
      dataSource = 'mixed-live';
    } else if (fmpTrades.length > 0) {
      rawTrades = fmpTrades;
      dataSource = 'fmp-live';
    } else if (houseRes.trades.length >= 6) {
      rawTrades = houseRes.trades;
      dataSource = 'house-clerk-live';
    } else {
      // Combine any parsed live House Clerk trades with the balanced fallback dataset
      rawTrades = [...houseRes.trades, ...getFallbackTrades()];
      dataSource = houseRes.trades.length > 0 ? 'mixed-live' : 'verified-fallback';
      if (!liveErrorNote && houseRes.trades.length < 6) {
        liveErrorNote =
          'Official House Clerk PTR feed returned fewer than 6 equity tickers; supplemented with balanced reference STOCK Act dataset.';
      }
    }

    // Deduplicate and sort newest disclosure first
    const dedupMap = new Map<string, RawCongressTrade>();
    for (const t of rawTrades) {
      const key = `${t.memberName}|${t.ticker}|${t.transactionDate}|${t.action}|${t.amount.label}`;
      if (!dedupMap.has(key)) {
        dedupMap.set(key, t);
      }
    }
    const cleanRaw = [...dedupMap.values()].sort((a, b) =>
      b.disclosureDate.localeCompare(a.disclosureDate) ||
      b.transactionDate.localeCompare(a.transactionDate)
    );

    // 3. Fetch real-time quotes + 2-year daily price history for all tickers + SPY
    const tickers = cleanRaw.map((t) => t.ticker);
    const { quotes, histories, quoteSource } = await fetchMarketDataBatch(tickers, {
      forceQuoteRefresh: options?.forceQuoteRefresh ?? false,
    });

    // 4. Compute wins/losses, BHAR abnormal returns, member portfolios, and chart datasets
    const enrichedTrades = enrichTrades(cleanRaw, quotes, histories);
    const members = buildMemberSummaries(enrichedTrades);
    const monthlyVolume = buildMonthlyVolume(enrichedTrades);
    const cumulativeCurve = buildCumulativePerformanceCurve(enrichedTrades, histories);
    const topTickers = buildTickerActivity(enrichedTrades, quotes);
    const sectors = buildSectorSummaries(enrichedTrades);

    const payload: DashboardPayload = {
      trades: enrichedTrades,
      members,
      monthlyVolume,
      cumulativeCurve,
      topTickers,
      sectors,
      quotes,
      meta: {
        dataSource,
        quoteSource,
        lastSyncedAt: new Date().toISOString(),
        filingYear,
        totalFilingsScanned,
        liveErrorNote,
        fmpConfigured: Boolean(fmpApiKey),
      },
    };

    cachedPayload = payload;
    return payload;
  } finally {
    isRefreshing = false;
  }
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, timestamp: new Date().toISOString() });
});

app.get('/api/dashboard', async (_req, res) => {
  try {
    const payload = cachedPayload ?? (await buildDashboard());
    res.json(payload);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to load dashboard payload',
    });
  }
});

app.post('/api/sync', async (_req, res) => {
  try {
    const payload = await buildDashboard({
      forceFilingsRefresh: true,
      forceQuoteRefresh: true,
    });
    broadcastSse('dashboard-update', payload);
    res.json(payload);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Sync failed',
    });
  }
});

app.get('/api/ticker/:symbol/history', async (req, res) => {
  const symbol = req.params.symbol.toUpperCase().trim();
  let series = getCachedHistory(symbol);
  let spy = getCachedHistory('SPY');

  if (series.length === 0 || spy.length === 0) {
    const batch = await fetchMarketDataBatch([symbol, 'SPY']);
    series = batch.histories[symbol] ?? [];
    spy = batch.histories['SPY'] ?? [];
  }

  res.json({
    symbol,
    history: series,
    spy,
  });
});

app.post('/api/settings/fmp-key', async (req, res) => {
  const { apiKey } = req.body as { apiKey?: string };
  fmpApiKey = (apiKey ?? '').trim();
  const payload = await buildDashboard({
    forceFilingsRefresh: true,
    forceQuoteRefresh: false,
  });
  broadcastSse('dashboard-update', payload);
  res.json({ ok: true, fmpConfigured: Boolean(fmpApiKey), tradeCount: payload.trades.length });
});

// Real-time Server-Sent Events stream pushing updated market prices & P&L every 30s
app.get('/api/stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  sseClients.add(res);
  res.write(`event: connected\ndata: ${JSON.stringify({ connectedAt: new Date().toISOString() })}\n\n`);

  const heartbeat = setInterval(() => {
    try {
      res.write(`: ping\n\n`);
    } catch {
      clearInterval(heartbeat);
      sseClients.delete(res);
    }
  }, 20000);

  req.on('close', () => {
    clearInterval(heartbeat);
    sseClients.delete(res);
  });
});

// Background real-time quote refresh loop every 35 seconds when clients are connected
setInterval(async () => {
  if (sseClients.size === 0 || !cachedPayload || isRefreshing) return;
  try {
    const payload = await buildDashboard({
      forceFilingsRefresh: false,
      forceQuoteRefresh: true,
    });
    broadcastSse('dashboard-update', payload);
  } catch {
    // Non-fatal background tick failure
  }
}, 35000);

app.listen(PORT, '127.0.0.1', () => {
  console.log(`[CapitolLedger API] Listening on http://127.0.0.1:${PORT}`);
  // Warm up cache in background on startup
  void buildDashboard().then((p) => {
    console.log(
      `[CapitolLedger API] Ready: ${p.trades.length} trades (${p.meta.dataSource}), quotes=${p.meta.quoteSource}`
    );
  });
});
