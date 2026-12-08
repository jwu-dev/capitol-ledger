import { describe, expect, it } from 'vitest';
import type { MarketQuote, RawCongressTrade, StockPricePoint } from '../../shared/types';
import {
  buildMemberSummaries,
  buildMonthlyVolume,
  computeFilingDelayDays,
  enrichTrades,
  parseAmountRange,
} from '../analytics';
import { parseHousePtrText } from '../houseClerkService';

describe('STOCK Act Analytics & Wins/Losses Engine', () => {
  it('parses standard STOCK Act tiered dollar brackets into min, max, and midpoint', () => {
    const tier = parseAmountRange('$15,001 - $50,000');
    expect(tier.min).toBe(15001);
    expect(tier.max).toBe(50000);
    expect(tier.midpoint).toBe(32501);

    const bigTier = parseAmountRange('$1,000,001 - $5,000,000');
    expect(bigTier.min).toBe(1000001);
    expect(bigTier.midpoint).toBe(3000001);
  });

  it('computes reporting delay days accurately', () => {
    expect(computeFilingDelayDays('2025-10-01', '2025-10-25')).toBe(24);
  });

  it('calculates Purchase gains, Sale avoided losses, SPY BHAR abnormal returns, and dollar P&L', () => {
    const rawTrades: RawCongressTrade[] = [
      {
        id: 't1',
        docId: '1001',
        memberName: 'Alex Rivera',
        party: 'D',
        chamber: 'House',
        stateDistrict: 'CA-10',
        ticker: 'NVDA',
        assetDescription: 'NVIDIA Corp',
        sector: 'Technology',
        action: 'Purchase',
        owner: 'Self',
        transactionDate: '2025-09-02',
        disclosureDate: '2025-09-16',
        amount: parseAmountRange('$50,001 - $100,000'),
        filingUrl: 'https://disclosures-clerk.house.gov/',
        source: 'house-clerk-live',
      },
      {
        id: 't2',
        docId: '1002',
        memberName: 'Alex Rivera',
        party: 'D',
        chamber: 'House',
        stateDistrict: 'CA-10',
        ticker: 'INTC',
        assetDescription: 'Intel Corp',
        sector: 'Technology',
        action: 'Sale',
        owner: 'Self',
        transactionDate: '2025-09-02',
        disclosureDate: '2025-09-16',
        amount: parseAmountRange('$15,001 - $50,000'),
        filingUrl: 'https://disclosures-clerk.house.gov/',
        source: 'house-clerk-live',
      },
    ];

    const quotes: Record<string, MarketQuote> = {
      NVDA: { ticker: 'NVDA', price: 150, previousClose: 145, changePct: 3.45, currency: 'USD', updatedAt: '', source: 'yahoo-live' },
      INTC: { ticker: 'INTC', price: 20, previousClose: 21, changePct: -4.76, currency: 'USD', updatedAt: '', source: 'yahoo-live' },
      SPY: { ticker: 'SPY', price: 550, previousClose: 548, changePct: 0.36, currency: 'USD', updatedAt: '', source: 'yahoo-live' },
    };

    const histories: Record<string, StockPricePoint[]> = {
      NVDA: [
        { date: '2025-09-02', close: 100 },
        { date: '2025-09-16', close: 120 },
      ],
      INTC: [
        { date: '2025-09-02', close: 25 },
        { date: '2025-09-16', close: 22 },
      ],
      SPY: [
        { date: '2025-09-02', close: 500 },
        { date: '2025-09-16', close: 525 },
      ],
    };

    const enriched = enrichTrades(rawTrades, quotes, histories);

    // NVDA purchase: 100 -> 150 = +50%, SPY: 500 -> 550 = +10%, BHAR = +40%
    expect(enriched[0].rawReturnSinceTradePct).toBe(50);
    expect(enriched[0].directionalReturnSinceTradePct).toBe(50);
    expect(enriched[0].spyReturnSinceTradePct).toBe(10);
    expect(enriched[0].abnormalReturnSinceTradePct).toBe(40);
    expect(enriched[0].isWinSinceTrade).toBe(true);
    expect(enriched[0].estPnlMidpointTrade).toBe(Math.round(75001 * 0.5));

    // INTC sale: 25 -> 20 = -20% stock move -> +20% avoided loss (win!)
    expect(enriched[1].rawReturnSinceTradePct).toBe(-20);
    expect(enriched[1].directionalReturnSinceTradePct).toBe(20);
    expect(enriched[1].isWinSinceTrade).toBe(true);

    const members = buildMemberSummaries(enriched);
    expect(members).toHaveLength(1);
    expect(members[0].winsCount).toBe(2);
    expect(members[0].winRatePct).toBe(100);

    const monthly = buildMonthlyVolume(enriched);
    expect(monthly).toHaveLength(1);
    expect(monthly[0].buyCount).toBe(1);
    expect(monthly[0].sellCount).toBe(1);
  });

  it('extracts stock trades cleanly from official flattened House Clerk PTR PDF text format', () => {
    const samplePtrText =
      'P T R Clerk of the House ID Owner Asset Transaction Type Date Notification Date Amount Cap. Gains > $200? ' +
      'SP NVIDIA Corporation - Common Stock (NVDA) [ST] P 01/15/2026 01/22/2026 $100,001 - $250,000 ' +
      'F S : New S O : Brokerage Acct Microsoft Corporation (MSFT) [ST] S (partial) 01/18/2026 01/25/2026 $15,001 - $50,000';

    const parsed = parseHousePtrText(samplePtrText, {
      docId: '20099999',
      memberName: 'Nancy Pelosi',
      stateDistrict: 'CA-11',
      disclosureDate: '2026-01-29',
      filingUrl: 'https://disclosures-clerk.house.gov/public_disc/ptr-pdfs/2026/20099999.pdf',
    });

    expect(parsed).toHaveLength(2);
    expect(parsed[0].ticker).toBe('NVDA');
    expect(parsed[0].action).toBe('Purchase');
    expect(parsed[0].owner).toBe('Spouse');
    expect(parsed[0].party).toBe('D');
    expect(parsed[0].amount.midpoint).toBe(175001);

    expect(parsed[1].ticker).toBe('MSFT');
    expect(parsed[1].action).toBe('Sale (Partial)');
    expect(parsed[1].transactionDate).toBe('2026-01-18');
  });
});
