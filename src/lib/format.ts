import type { EnrichedTrade, Party, ReturnWindow, SizingMode } from '../../shared/types';

export function formatCurrency(value: number | null | undefined, compact = false): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);

  if (compact) {
    if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
    if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(1)}K`;
    return `${sign}$${Math.round(abs).toLocaleString()}`;
  }

  return `${sign}$${Math.round(abs).toLocaleString()}`;
}

export function formatSignedCurrency(value: number | null | undefined, compact = false): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const prefix = value > 0 ? '+' : '';
  return `${prefix}${formatCurrency(value, compact)}`;
}

export function formatPrice(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return `$${value.toFixed(2)}`;
}

export function formatPct(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const prefix = value > 0 ? '+' : '';
  return `${prefix}${value.toFixed(2)}%`;
}

export function formatShortDate(iso: string): string {
  if (!iso || iso.length < 10) return iso || '—';
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function getPartyStyle(party: Party): { bg: string; color: string; label: string } {
  if (party === 'D') return { bg: 'var(--party-d-soft)', color: 'var(--party-d)', label: 'D' };
  if (party === 'R') return { bg: 'var(--party-r-soft)', color: 'var(--party-r)', label: 'R' };
  if (party === 'I') return { bg: 'var(--party-i-soft)', color: 'var(--party-i)', label: 'I' };
  return { bg: 'var(--bg-elevated)', color: 'var(--text-muted)', label: '?' };
}

export function tradeReturn(t: EnrichedTrade, window: ReturnWindow): number | null {
  return window === 'trade-date'
    ? t.directionalReturnSinceTradePct
    : t.directionalReturnSinceDisclosurePct;
}

export function tradeAbnormal(t: EnrichedTrade, window: ReturnWindow): number | null {
  return window === 'trade-date'
    ? t.abnormalReturnSinceTradePct
    : t.abnormalReturnSinceDisclosurePct;
}

export function tradePnl(
  t: EnrichedTrade,
  window: ReturnWindow,
  sizing: SizingMode
): number | null {
  if (window === 'trade-date') {
    return sizing === 'midpoint' ? t.estPnlMidpointTrade : t.estPnlLowerTrade;
  }
  return sizing === 'midpoint' ? t.estPnlMidpointDisclosure : t.estPnlLowerDisclosure;
}

export function tradeAmount(t: EnrichedTrade, sizing: SizingMode): number {
  return sizing === 'midpoint' ? t.amount.midpoint : t.amount.min;
}
