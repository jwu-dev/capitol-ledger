export type Chamber = 'House' | 'Senate';
export type Party = 'D' | 'R' | 'I' | 'Unknown';
export type TradeAction = 'Purchase' | 'Sale' | 'Sale (Partial)' | 'Exchange';
export type OwnerType = 'Self' | 'Spouse' | 'Joint' | 'Dependent Child' | 'Unknown';
export type SizingMode = 'midpoint' | 'lower-bound';
export type ReturnWindow = 'trade-date' | 'disclosure-date';

export interface AmountRange {
  label: string;
  min: number;
  max: number;
  midpoint: number;
}

export interface RawCongressTrade {
  id: string;
  docId: string;
  memberName: string;
  party: Party;
  chamber: Chamber;
  stateDistrict: string;
  ticker: string;
  assetDescription: string;
  sector: string;
  action: TradeAction;
  owner: OwnerType;
  transactionDate: string; // YYYY-MM-DD
  disclosureDate: string; // YYYY-MM-DD
  amount: AmountRange;
  filingUrl: string;
  source: 'house-clerk-live' | 'fmp-live' | 'verified-fallback';
}

export interface StockPricePoint {
  date: string; // YYYY-MM-DD
  close: number;
}

export interface MarketQuote {
  ticker: string;
  price: number;
  previousClose: number;
  changePct: number;
  currency: string;
  updatedAt: string;
  source: 'yahoo-live' | 'synthetic-fallback';
}

export interface EnrichedTrade extends RawCongressTrade {
  filingDelayDays: number;
  tradeDatePrice: number | null;
  disclosureDatePrice: number | null;
  currentPrice: number | null;
  dayChangePct: number | null;
  // Return metrics (from trade date and from disclosure date)
  rawReturnSinceTradePct: number | null;
  rawReturnSinceDisclosurePct: number | null;
  // Directional outcome: for Purchase = stock move; for Sale = avoided loss (-stock move)
  directionalReturnSinceTradePct: number | null;
  directionalReturnSinceDisclosurePct: number | null;
  // S&P 500 (SPY) benchmark return over the exact same window
  spyReturnSinceTradePct: number | null;
  spyReturnSinceDisclosurePct: number | null;
  // Abnormal return (BHAR = directional return - SPY return for purchases, or stock return - SPY)
  abnormalReturnSinceTradePct: number | null;
  abnormalReturnSinceDisclosurePct: number | null;
  // Estimated Dollar P&L for both midpoint and lower-bound sizing
  estPnlMidpointTrade: number | null;
  estPnlLowerTrade: number | null;
  estPnlMidpointDisclosure: number | null;
  estPnlLowerDisclosure: number | null;
  isWinSinceTrade: boolean | null;
  isWinSinceDisclosure: boolean | null;
}

export interface MemberSummary {
  memberName: string;
  party: Party;
  chamber: Chamber;
  stateDistrict: string;
  tradeCount: number;
  buyCount: number;
  sellCount: number;
  totalVolumeMidpoint: number;
  totalVolumeLower: number;
  buyVolumeMidpoint: number;
  sellVolumeMidpoint: number;
  winsCount: number;
  lossesCount: number;
  evaluatedCount: number;
  winRatePct: number | null;
  avgReturnPct: number | null;
  avgAbnormalReturnPct: number | null;
  netEstPnlMidpoint: number;
  netEstPnlLower: number;
  avgFilingDelayDays: number;
  topTickers: string[];
  latestFilingDate: string;
}

export interface MonthlyVolumePoint {
  month: string; // YYYY-MM
  label: string;
  buyVolume: number;
  sellVolume: number;
  buyCount: number;
  sellCount: number;
}

export interface CumulativePerformancePoint {
  date: string;
  congressPurchaseIndex: number; // Indexed to 100 at start
  spyIndex: number; // Indexed to 100 at start
  tradeCount: number;
}

export interface TickerActivity {
  ticker: string;
  assetDescription: string;
  sector: string;
  tradeCount: number;
  buyCount: number;
  sellCount: number;
  totalVolumeMidpoint: number;
  currentPrice: number | null;
  dayChangePct: number | null;
  avgReturnPct: number | null;
  uniqueMembers: number;
}

export interface SectorSummary {
  sector: string;
  volumeMidpoint: number;
  tradeCount: number;
  buyCount: number;
  sellCount: number;
}

export interface DashboardPayload {
  trades: EnrichedTrade[];
  members: MemberSummary[];
  monthlyVolume: MonthlyVolumePoint[];
  cumulativeCurve: CumulativePerformancePoint[];
  topTickers: TickerActivity[];
  sectors: SectorSummary[];
  quotes: Record<string, MarketQuote>;
  meta: {
    dataSource: 'house-clerk-live' | 'fmp-live' | 'mixed-live' | 'verified-fallback';
    quoteSource: 'yahoo-live' | 'mixed' | 'synthetic-fallback';
    lastSyncedAt: string;
    filingYear: number;
    totalFilingsScanned: number;
    liveErrorNote?: string;
    fmpConfigured: boolean;
  };
}
