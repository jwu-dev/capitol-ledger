import type { MarketQuote, StockPricePoint } from '../shared/types';

interface TickerCacheEntry {
  quote: MarketQuote;
  history: StockPricePoint[];
  fetchedAtMs: number;
}

const marketCache = new Map<string, TickerCacheEntry>();
const HISTORY_TTL_MS = 15 * 60 * 1000; // 15 min for daily OHLC history
const QUOTE_TTL_MS = 25 * 1000; // 25 sec for real-time quote polling

/**
 * Deterministic fallback prices ONLY used when Yahoo Finance cannot be reached (e.g. offline mode).
 */
const SYNTHETIC_BASE_PRICES: Record<string, { start: number; drift: number; vol: number }> = {
  SPY: { start: 540, drift: 0.14, vol: 0.008 },
  NVDA: { start: 112, drift: 0.34, vol: 0.022 },
  MSFT: { start: 415, drift: 0.16, vol: 0.012 },
  AAPL: { start: 218, drift: 0.12, vol: 0.011 },
  AVGO: { start: 162, drift: 0.36, vol: 0.02 },
  META: { start: 515, drift: 0.24, vol: 0.016 },
  JPM: { start: 208, drift: 0.22, vol: 0.012 },
  INTC: { start: 31, drift: -0.28, vol: 0.022 },
  GOOGL: { start: 168, drift: 0.18, vol: 0.014 },
  DIS: { start: 94, drift: 0.09, vol: 0.013 },
  XOM: { start: 114, drift: 0.06, vol: 0.011 },
  CVX: { start: 152, drift: 0.04, vol: 0.011 },
  AMZN: { start: 186, drift: 0.21, vol: 0.015 },
  UNH: { start: 560, drift: -0.11, vol: 0.013 },
  LMT: { start: 530, drift: -0.05, vol: 0.011 },
  PFE: { start: 29, drift: -0.14, vol: 0.013 },
  CAT: { start: 342, drift: 0.17, vol: 0.013 },
  RTX: { start: 116, drift: 0.19, vol: 0.012 },
  LLY: { start: 870, drift: 0.15, vol: 0.016 },
  V: { start: 274, drift: 0.18, vol: 0.009 },
  PLTR: { start: 42, drift: 0.65, vol: 0.026 },
  COST: { start: 880, drift: 0.14, vol: 0.01 },
  PANW: { start: 175, drift: 0.22, vol: 0.016 },
  TSLA: { start: 245, drift: 0.26, vol: 0.028 },
  NEE: { start: 78, drift: 0.08, vol: 0.012 },
};

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function generateSyntheticSeries(ticker: string): TickerCacheEntry {
  const cfg = SYNTHETIC_BASE_PRICES[ticker] ?? {
    start: 60 + (hashSeed(ticker) % 180),
    drift: ((hashSeed(ticker + 'd') % 50) - 18) / 100,
    vol: 0.014,
  };

  const points: StockPricePoint[] = [];
  const startDate = new Date('2025-01-02T00:00:00Z');
  const endDate = new Date();
  let price = cfg.start;
  let seed = hashSeed(ticker);

  const cur = new Date(startDate);
  while (cur <= endDate) {
    const day = cur.getUTCDay();
    if (day !== 0 && day !== 6) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const rand = (seed / 0xffffffff) - 0.5;
      const dailyStep = cfg.drift / 252 + rand * cfg.vol * 1.8;
      price = Math.max(5, Number((price * (1 + dailyStep)).toFixed(2)));
      points.push({
        date: cur.toISOString().slice(0, 10),
        close: price,
      });
    }
    cur.setUTCDate(cur.getUTCDate() + 1);
  }

  const last = points[points.length - 1]?.close ?? cfg.start;
  const prev = points[points.length - 2]?.close ?? last;
  const changePct = prev > 0 ? Number((((last - prev) / prev) * 100).toFixed(2)) : 0;

  return {
    quote: {
      ticker,
      price: last,
      previousClose: prev,
      changePct,
      currency: 'USD',
      updatedAt: new Date().toISOString(),
      source: 'synthetic-fallback',
    },
    history: points,
    fetchedAtMs: Date.now(),
  };
}

interface YahooChartJson {
  chart?: {
    result?: Array<{
      meta?: {
        regularMarketPrice?: number;
        chartPreviousClose?: number;
        previousClose?: number;
        currency?: string;
      };
      timestamp?: number[];
      indicators?: {
        quote?: Array<{
          close?: Array<number | null>;
        }>;
      };
    }>;
  };
}

async function fetchYahooTicker(ticker: string): Promise<TickerCacheEntry | null> {
  const yahooSymbol = encodeURIComponent(ticker.replace('.', '-'));
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${yahooSymbol}?range=2y&interval=1d`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const resp = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        Accept: 'application/json',
      },
    });
    if (!resp.ok) return null;
    const json = (await resp.json()) as YahooChartJson;
    const res = json.chart?.result?.[0];
    if (!res?.timestamp || !res.indicators?.quote?.[0]?.close) return null;

    const closes = res.indicators.quote[0].close;
    const history: StockPricePoint[] = [];
    for (let i = 0; i < res.timestamp.length; i++) {
      const c = closes[i];
      if (typeof c !== 'number' || !Number.isFinite(c) || c <= 0) continue;
      const iso = new Date(res.timestamp[i] * 1000).toISOString().slice(0, 10);
      history.push({ date: iso, close: Number(c.toFixed(2)) });
    }

    if (history.length === 0) return null;

    const meta = res.meta;
    const lastClose = history[history.length - 1].close;
    const prevClose =
      meta?.previousClose ??
      (history.length >= 2 ? history[history.length - 2].close : meta?.chartPreviousClose ?? lastClose);
    const livePrice = Number((meta?.regularMarketPrice ?? lastClose).toFixed(2));
    const changePct =
      prevClose > 0 ? Number((((livePrice - prevClose) / prevClose) * 100).toFixed(2)) : 0;

    return {
      quote: {
        ticker,
        price: livePrice,
        previousClose: Number(prevClose.toFixed(2)),
        changePct,
        currency: meta?.currency ?? 'USD',
        updatedAt: new Date().toISOString(),
        source: 'yahoo-live',
      },
      history,
      fetchedAtMs: Date.now(),
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetches live quotes + 2-year daily price histories for all requested tickers + SPY benchmark.
 */
export async function fetchMarketDataBatch(
  tickers: string[],
  options?: { forceQuoteRefresh?: boolean }
): Promise<{
  quotes: Record<string, MarketQuote>;
  histories: Record<string, StockPricePoint[]>;
  quoteSource: 'yahoo-live' | 'mixed' | 'synthetic-fallback';
}> {
  const unique = [...new Set(['SPY', ...tickers.map((t) => t.toUpperCase().trim()).filter(Boolean)])];
  const quotes: Record<string, MarketQuote> = {};
  const histories: Record<string, StockPricePoint[]> = {};

  const now = Date.now();
  const toFetch: string[] = [];

  for (const tk of unique) {
    const existing = marketCache.get(tk);
    const ttl = options?.forceQuoteRefresh ? QUOTE_TTL_MS : HISTORY_TTL_MS;
    if (existing && now - existing.fetchedAtMs < ttl) {
      quotes[tk] = existing.quote;
      histories[tk] = existing.history;
    } else {
      toFetch.push(tk);
    }
  }

  // Concurrency-capped batch requests (6 at a time)
  const batchSize = 6;
  const failedTickers: string[] = [];

  for (let i = 0; i < toFetch.length; i += batchSize) {
    const chunk = toFetch.slice(i, i + batchSize);
    await Promise.all(
      chunk.map(async (tk) => {
        const live = await fetchYahooTicker(tk);
        if (live) {
          marketCache.set(tk, live);
          quotes[tk] = live.quote;
          histories[tk] = live.history;
        } else {
          const prev = marketCache.get(tk);
          if (prev) {
            quotes[tk] = prev.quote;
            histories[tk] = prev.history;
          } else {
            failedTickers.push(tk);
          }
        }
      })
    );
  }

  // Only fall back to synthetic series if Yahoo Finance as a whole is offline (0 live quotes).
  // When Yahoo Finance IS live, leave delisted/unmapped symbols unpriced (null) rather than fabricating prices.
  const liveCount = Object.values(quotes).filter((q) => q.source === 'yahoo-live').length;
  if (liveCount === 0) {
    for (const tk of failedTickers) {
      const synth = generateSyntheticSeries(tk);
      marketCache.set(tk, synth);
      quotes[tk] = synth.quote;
      histories[tk] = synth.history;
    }
  }

  const finalLiveCount = Object.values(quotes).filter((q) => q.source === 'yahoo-live').length;
  const quoteSource =
    finalLiveCount > 0
      ? 'yahoo-live'
      : 'synthetic-fallback';

  return { quotes, histories, quoteSource };
}

export function getCachedHistory(ticker: string): StockPricePoint[] {
  return marketCache.get(ticker.toUpperCase())?.history ?? [];
}
