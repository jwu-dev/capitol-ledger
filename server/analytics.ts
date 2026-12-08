import type {
  AmountRange,
  CumulativePerformancePoint,
  EnrichedTrade,
  MarketQuote,
  MemberSummary,
  MonthlyVolumePoint,
  RawCongressTrade,
  ReturnWindow,
  SectorSummary,
  SizingMode,
  StockPricePoint,
  TickerActivity,
} from '../shared/types';

/**
 * Parses official STOCK Act tiered dollar brackets into min, max, and midpoint values.
 */
export function parseAmountRange(rawLabel: string): AmountRange {
  const cleaned = rawLabel.replace(/\s+/g, ' ').trim();
  const matches = cleaned.match(/\$[\d,]+/g);

  if (matches && matches.length >= 2) {
    const min = Number(matches[0].replace(/[$,]/g, ''));
    const max = Number(matches[1].replace(/[$,]/g, ''));
    if (Number.isFinite(min) && Number.isFinite(max) && max >= min) {
      return {
        label: `$${min.toLocaleString()} - $${max.toLocaleString()}`,
        min,
        max,
        midpoint: Math.round((min + max) / 2),
      };
    }
  }

  if (matches && matches.length === 1) {
    const val = Number(matches[0].replace(/[$,]/g, ''));
    if (Number.isFinite(val)) {
      const upper = /over|>/i.test(cleaned) ? val * 2 : val;
      return {
        label: cleaned,
        min: val,
        max: upper,
        midpoint: Math.round((val + upper) / 2),
      };
    }
  }

  // Default smallest STOCK Act tier ($1,001 - $15,000)
  return {
    label: '$1,001 - $15,000',
    min: 1001,
    max: 15000,
    midpoint: 8000,
  };
}

/**
 * Computes reporting lag in days between transaction date and official disclosure date.
 */
export function computeFilingDelayDays(transactionDate: string, disclosureDate: string): number {
  const t = new Date(`${transactionDate}T00:00:00Z`).getTime();
  const d = new Date(`${disclosureDate}T00:00:00Z`).getTime();
  if (!Number.isFinite(t) || !Number.isFinite(d)) return 0;
  return Math.max(0, Math.round((d - t) / (1000 * 60 * 60 * 24)));
}

/**
 * Finds the closest trading-day closing price on or just after (or before) a target ISO date.
 */
export function lookupPriceOnOrNearDate(
  series: StockPricePoint[] | undefined,
  targetDate: string
): number | null {
  if (!series || series.length === 0) return null;

  // Binary search / linear scan (series sorted ascending by date)
  let bestBefore: StockPricePoint | null = null;
  for (const pt of series) {
    if (pt.date === targetDate) return pt.close;
    if (pt.date < targetDate) {
      bestBefore = pt;
    } else {
      // First trading day after targetDate (e.g. if trade date fell on weekend/holiday)
      if (!bestBefore) return pt.close;
      const diffBefore = Math.abs(
        new Date(`${targetDate}T00:00:00Z`).getTime() -
          new Date(`${bestBefore.date}T00:00:00Z`).getTime()
      );
      const diffAfter = Math.abs(
        new Date(`${pt.date}T00:00:00Z`).getTime() -
          new Date(`${targetDate}T00:00:00Z`).getTime()
      );
      return diffBefore <= diffAfter ? bestBefore.close : pt.close;
    }
  }
  return bestBefore ? bestBefore.close : series[series.length - 1].close;
}

function pctChange(fromPrice: number | null, toPrice: number | null): number | null {
  if (fromPrice === null || toPrice === null || fromPrice <= 0) return null;
  return Number((((toPrice - fromPrice) / fromPrice) * 100).toFixed(2));
}

export function isBuyAction(action: RawCongressTrade['action']): boolean {
  return action === 'Purchase';
}

export function isSellAction(action: RawCongressTrade['action']): boolean {
  return action === 'Sale' || action === 'Sale (Partial)';
}

/**
 * Enriches raw Congressional PTR records with live quotes, historical trade-date/disclosure-date
 * prices, S&P 500 (SPY) benchmark returns, BHAR abnormal returns, and estimated dollar P&L.
 */
export function enrichTrades(
  rawTrades: RawCongressTrade[],
  quotes: Record<string, MarketQuote>,
  histories: Record<string, StockPricePoint[]>
): EnrichedTrade[] {
  const spySeries = histories['SPY'];
  const spyCurrent = quotes['SPY']?.price ?? (spySeries ? spySeries[spySeries.length - 1]?.close ?? null : null);

  return rawTrades.map((trade) => {
    const series = histories[trade.ticker];
    const quote = quotes[trade.ticker];
    const currentPrice = quote?.price ?? (series ? series[series.length - 1]?.close ?? null : null);
    const tradeDatePrice = lookupPriceOnOrNearDate(series, trade.transactionDate);
    const disclosureDatePrice = lookupPriceOnOrNearDate(series, trade.disclosureDate);

    const rawTradePct = pctChange(tradeDatePrice, currentPrice);
    const rawDiscPct = pctChange(disclosureDatePrice, currentPrice);

    const spyTradeRef = lookupPriceOnOrNearDate(spySeries, trade.transactionDate);
    const spyDiscRef = lookupPriceOnOrNearDate(spySeries, trade.disclosureDate);
    const spyTradePct = pctChange(spyTradeRef, spyCurrent);
    const spyDiscPct = pctChange(spyDiscRef, spyCurrent);

    // Directional outcome:
    // - For Purchase: positive when stock rose after buy.
    // - For Sale: positive when stock fell after sale (avoided loss); negative when stock rallied after sale (opportunity cost).
    const sign = isSellAction(trade.action) ? -1 : 1;
    const dirTradePct = rawTradePct !== null ? Number((rawTradePct * sign).toFixed(2)) : null;
    const dirDiscPct = rawDiscPct !== null ? Number((rawDiscPct * sign).toFixed(2)) : null;

    // Abnormal return vs S&P 500 (BHAR)
    const abnTradePct =
      dirTradePct !== null && spyTradePct !== null
        ? Number((isSellAction(trade.action) ? dirTradePct + spyTradePct : dirTradePct - spyTradePct).toFixed(2))
        : null;
    const abnDiscPct =
      dirDiscPct !== null && spyDiscPct !== null
        ? Number((isSellAction(trade.action) ? dirDiscPct + spyDiscPct : dirDiscPct - spyDiscPct).toFixed(2))
        : null;

    const estPnlMidpointTrade =
      dirTradePct !== null ? Math.round((trade.amount.midpoint * dirTradePct) / 100) : null;
    const estPnlLowerTrade =
      dirTradePct !== null ? Math.round((trade.amount.min * dirTradePct) / 100) : null;
    const estPnlMidpointDisclosure =
      dirDiscPct !== null ? Math.round((trade.amount.midpoint * dirDiscPct) / 100) : null;
    const estPnlLowerDisclosure =
      dirDiscPct !== null ? Math.round((trade.amount.min * dirDiscPct) / 100) : null;

    return {
      ...trade,
      filingDelayDays: computeFilingDelayDays(trade.transactionDate, trade.disclosureDate),
      tradeDatePrice,
      disclosureDatePrice,
      currentPrice,
      dayChangePct: quote?.changePct ?? null,
      rawReturnSinceTradePct: rawTradePct,
      rawReturnSinceDisclosurePct: rawDiscPct,
      directionalReturnSinceTradePct: dirTradePct,
      directionalReturnSinceDisclosurePct: dirDiscPct,
      spyReturnSinceTradePct: spyTradePct,
      spyReturnSinceDisclosurePct: spyDiscPct,
      abnormalReturnSinceTradePct: abnTradePct,
      abnormalReturnSinceDisclosurePct: abnDiscPct,
      estPnlMidpointTrade,
      estPnlLowerTrade,
      estPnlMidpointDisclosure,
      estPnlLowerDisclosure,
      isWinSinceTrade: dirTradePct !== null ? dirTradePct > 0 : null,
      isWinSinceDisclosure: dirDiscPct !== null ? dirDiscPct > 0 : null,
    };
  });
}

export function getTradeReturnPct(t: EnrichedTrade, window: ReturnWindow): number | null {
  return window === 'trade-date'
    ? t.directionalReturnSinceTradePct
    : t.directionalReturnSinceDisclosurePct;
}

export function getTradeAbnormalPct(t: EnrichedTrade, window: ReturnWindow): number | null {
  return window === 'trade-date'
    ? t.abnormalReturnSinceTradePct
    : t.abnormalReturnSinceDisclosurePct;
}

export function getTradePnl(
  t: EnrichedTrade,
  window: ReturnWindow,
  sizing: SizingMode
): number | null {
  if (window === 'trade-date') {
    return sizing === 'midpoint' ? t.estPnlMidpointTrade : t.estPnlLowerTrade;
  }
  return sizing === 'midpoint' ? t.estPnlMidpointDisclosure : t.estPnlLowerDisclosure;
}

/**
 * Aggregates neutral per-member portfolio statistics (sorted alphabetically by default).
 */
export function buildMemberSummaries(trades: EnrichedTrade[]): MemberSummary[] {
  const map = new Map<string, EnrichedTrade[]>();
  for (const t of trades) {
    const arr = map.get(t.memberName) ?? [];
    arr.push(t);
    map.set(t.memberName, arr);
  }

  const summaries: MemberSummary[] = [];
  for (const [memberName, list] of map.entries()) {
    const first = list[0];
    let buyCount = 0;
    let sellCount = 0;
    let totalVolumeMidpoint = 0;
    let totalVolumeLower = 0;
    let buyVolumeMidpoint = 0;
    let sellVolumeMidpoint = 0;
    let winsCount = 0;
    let lossesCount = 0;
    let returnSum = 0;
    let abnSum = 0;
    let abnCount = 0;
    let netEstPnlMidpoint = 0;
    let netEstPnlLower = 0;
    let delaySum = 0;
    const tickerFreq = new Map<string, number>();

    for (const t of list) {
      totalVolumeMidpoint += t.amount.midpoint;
      totalVolumeLower += t.amount.min;
      delaySum += t.filingDelayDays;
      tickerFreq.set(t.ticker, (tickerFreq.get(t.ticker) ?? 0) + 1);

      if (isBuyAction(t.action)) {
        buyCount++;
        buyVolumeMidpoint += t.amount.midpoint;
      } else if (isSellAction(t.action)) {
        sellCount++;
        sellVolumeMidpoint += t.amount.midpoint;
      }

      if (t.directionalReturnSinceTradePct !== null) {
        returnSum += t.directionalReturnSinceTradePct;
        if (t.directionalReturnSinceTradePct > 0) winsCount++;
        else if (t.directionalReturnSinceTradePct < 0) lossesCount++;
      }
      if (t.abnormalReturnSinceTradePct !== null) {
        abnSum += t.abnormalReturnSinceTradePct;
        abnCount++;
      }
      if (t.estPnlMidpointTrade !== null) netEstPnlMidpoint += t.estPnlMidpointTrade;
      if (t.estPnlLowerTrade !== null) netEstPnlLower += t.estPnlLowerTrade;
    }

    const evaluatedCount = winsCount + lossesCount;
    const topTickers = [...tickerFreq.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([tk]) => tk);
    const latestFilingDate = [...list]
      .map((t) => t.disclosureDate)
      .sort()
      .reverse()[0];

    summaries.push({
      memberName,
      party: first.party,
      chamber: first.chamber,
      stateDistrict: first.stateDistrict,
      tradeCount: list.length,
      buyCount,
      sellCount,
      totalVolumeMidpoint,
      totalVolumeLower,
      buyVolumeMidpoint,
      sellVolumeMidpoint,
      winsCount,
      lossesCount,
      evaluatedCount,
      winRatePct:
        evaluatedCount > 0 ? Number(((winsCount / evaluatedCount) * 100).toFixed(1)) : null,
      avgReturnPct:
        evaluatedCount > 0 ? Number((returnSum / evaluatedCount).toFixed(2)) : null,
      avgAbnormalReturnPct:
        abnCount > 0 ? Number((abnSum / abnCount).toFixed(2)) : null,
      netEstPnlMidpoint: Math.round(netEstPnlMidpoint),
      netEstPnlLower: Math.round(netEstPnlLower),
      avgFilingDelayDays: Math.round(delaySum / list.length),
      topTickers,
      latestFilingDate,
    });
  }

  return summaries.sort((a, b) => a.memberName.localeCompare(b.memberName));
}

/**
 * Builds monthly Buy vs. Sell disclosed volume time series for bar graphs.
 */
export function buildMonthlyVolume(trades: EnrichedTrade[]): MonthlyVolumePoint[] {
  const byMonth = new Map<string, MonthlyVolumePoint>();
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  for (const t of trades) {
    const month = t.transactionDate.slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(month)) continue;
    const [yr, mo] = month.split('-');
    const label = `${monthNames[Number(mo) - 1] ?? mo} '${yr.slice(2)}`;
    const existing = byMonth.get(month) ?? {
      month,
      label,
      buyVolume: 0,
      sellVolume: 0,
      buyCount: 0,
      sellCount: 0,
    };

    if (isBuyAction(t.action)) {
      existing.buyVolume += t.amount.midpoint;
      existing.buyCount += 1;
    } else if (isSellAction(t.action)) {
      existing.sellVolume += t.amount.midpoint;
      existing.sellCount += 1;
    }
    byMonth.set(month, existing);
  }

  return [...byMonth.values()].sort((a, b) => a.month.localeCompare(b.month));
}

/**
 * Builds an equal-weighted indexed performance curve (base = 100) comparing disclosed
 * Congressional stock purchases vs. the S&P 500 ETF (SPY) across available dates.
 */
export function buildCumulativePerformanceCurve(
  trades: EnrichedTrade[],
  histories: Record<string, StockPricePoint[]>
): CumulativePerformancePoint[] {
  const spySeries = histories['SPY'];
  const buys = trades.filter((t) => isBuyAction(t.action) && histories[t.ticker]?.length);
  if (!spySeries || spySeries.length === 0 || buys.length === 0) return [];

  const earliestTrade = buys
    .map((b) => b.transactionDate)
    .sort()[0];

  const relevantSpy = spySeries.filter((p) => p.date >= earliestTrade);
  if (relevantSpy.length === 0) return [];

  // Sample up to ~40 evenly spaced points for smooth responsive charts
  const step = Math.max(1, Math.floor(relevantSpy.length / 40));
  const sampled = relevantSpy.filter((_, idx) => idx % step === 0 || idx === relevantSpy.length - 1);

  const spyStart = sampled[0].close;
  const points: CumulativePerformancePoint[] = [];

  for (const spyPt of sampled) {
    const activeBuys = buys.filter((b) => b.transactionDate <= spyPt.date && b.tradeDatePrice && b.tradeDatePrice > 0);
    const spyIndex = Number(((spyPt.close / spyStart) * 100).toFixed(2));

    if (activeBuys.length === 0) {
      points.push({
        date: spyPt.date,
        congressPurchaseIndex: 100,
        spyIndex,
        tradeCount: 0,
      });
      continue;
    }

    let weightedGainSum = 0;
    let weightTotal = 0;
    for (const b of activeBuys) {
      const px = lookupPriceOnOrNearDate(histories[b.ticker], spyPt.date);
      if (px !== null && b.tradeDatePrice) {
        const ret = (px - b.tradeDatePrice) / b.tradeDatePrice;
        weightedGainSum += ret * b.amount.midpoint;
        weightTotal += b.amount.midpoint;
      }
    }

    const avgRet = weightTotal > 0 ? weightedGainSum / weightTotal : 0;
    points.push({
      date: spyPt.date,
      congressPurchaseIndex: Number((100 * (1 + avgRet)).toFixed(2)),
      spyIndex,
      tradeCount: activeBuys.length,
    });
  }

  return points;
}

export function buildTickerActivity(
  trades: EnrichedTrade[],
  quotes: Record<string, MarketQuote>
): TickerActivity[] {
  const byTicker = new Map<string, EnrichedTrade[]>();
  for (const t of trades) {
    const arr = byTicker.get(t.ticker) ?? [];
    arr.push(t);
    byTicker.set(t.ticker, arr);
  }

  const out: TickerActivity[] = [];
  for (const [ticker, list] of byTicker.entries()) {
    const buyCount = list.filter((t) => isBuyAction(t.action)).length;
    const sellCount = list.filter((t) => isSellAction(t.action)).length;
    const totalVolumeMidpoint = list.reduce((acc, t) => acc + t.amount.midpoint, 0);
    const rets = list
      .map((t) => t.directionalReturnSinceTradePct)
      .filter((v): v is number => v !== null);
    const avgReturnPct =
      rets.length > 0
        ? Number((rets.reduce((a, b) => a + b, 0) / rets.length).toFixed(2))
        : null;
    const uniqueMembers = new Set(list.map((t) => t.memberName)).size;

    out.push({
      ticker,
      assetDescription: list[0].assetDescription,
      sector: list[0].sector,
      tradeCount: list.length,
      buyCount,
      sellCount,
      totalVolumeMidpoint,
      currentPrice: quotes[ticker]?.price ?? list[0].currentPrice,
      dayChangePct: quotes[ticker]?.changePct ?? list[0].dayChangePct,
      avgReturnPct,
      uniqueMembers,
    });
  }

  return out.sort((a, b) => b.totalVolumeMidpoint - a.totalVolumeMidpoint);
}

export function buildSectorSummaries(trades: EnrichedTrade[]): SectorSummary[] {
  const bySector = new Map<string, SectorSummary>();
  for (const t of trades) {
    const existing = bySector.get(t.sector) ?? {
      sector: t.sector,
      volumeMidpoint: 0,
      tradeCount: 0,
      buyCount: 0,
      sellCount: 0,
    };
    existing.volumeMidpoint += t.amount.midpoint;
    existing.tradeCount += 1;
    if (isBuyAction(t.action)) existing.buyCount += 1;
    if (isSellAction(t.action)) existing.sellCount += 1;
    bySector.set(t.sector, existing);
  }

  return [...bySector.values()].sort((a, b) => b.volumeMidpoint - a.volumeMidpoint);
}
