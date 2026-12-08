import fs from 'node:fs/promises';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { XMLParser } from 'fast-xml-parser';
import { extractText } from 'unpdf';
import type { OwnerType, Party, RawCongressTrade, TradeAction } from '../shared/types';
import { parseAmountRange } from './analytics';
import { inferSector } from './fallbackData';

const CACHE_DIR = path.resolve(process.cwd(), 'server', 'cache');
const CACHE_FILE = path.join(CACHE_DIR, 'ptr-cache.json');

interface HouseXmlMember {
  Prefix?: string;
  Last?: string;
  First?: string;
  Suffix?: string;
  FilingType?: string;
  StateDst?: string;
  Year?: string | number;
  FilingDate?: string;
  DocID?: string | number;
}

/**
 * Curated party lookup for prominent active House PTR filers (118th/119th Congress).
 * Unlisted members safely default to 'Unknown' rather than guessing.
 */
const KNOWN_HOUSE_PARTIES: Record<string, Party> = {
  'nancy pelosi': 'D',
  'michael mccaul': 'R',
  'michael t. mccaul': 'R',
  'ro khanna': 'D',
  'rohit khanna': 'D',
  'josh gottheimer': 'D',
  'joshua gottheimer': 'D',
  'mark green': 'R',
  'marjorie taylor greene': 'R',
  'dan goldman': 'D',
  'daniel goldman': 'D',
  'daniel s. goldman': 'D',
  'dan crenshaw': 'R',
  'virginia foxx': 'R',
  'lois frankel': 'D',
  'kevin hern': 'R',
  'french hill': 'R',
  'j. french hill': 'R',
  'suzanne delbene': 'D',
  'suzan delbene': 'D',
  'suzan k. delbene': 'D',
  'earl blumenauer': 'D',
  'tommy tuberville': 'R',
  'pete sessions': 'R',
  'scott franklin': 'R',
  'c. scott franklin': 'R',
  'pat fallon': 'R',
  'richard allen': 'R',
  'rick allen': 'R',
  'david rouzer': 'R',
  'john james': 'R',
  'tim moore': 'R',
  'gilbert cisneros': 'D',
  'cleopatra fields': 'D',
  'cleo fields': 'D',
  'jefferson shreve': 'R',
  'rob bresnahan': 'R',
  'robert bresnahan': 'R',
  'jonathan jackson': 'D',
  'mike kelly': 'R',
  'seth moulton': 'D',
  'garret graves': 'R',
  'kathy manning': 'D',
  'neal dunn': 'R',
  'debbie wasserman schultz': 'D',
  'richard larsen': 'D',
  'rick larsen': 'D',
  'lloyd doggett': 'D',
  'stephen cohen': 'D',
  'steve cohen': 'D',
  'lisa mcclain': 'R',
  'claudia tenney': 'R',
  'jared moskowitz': 'D',
  'august pfluger': 'R',
  'byron donalds': 'R',
  'dave mccormick': 'R',
  'julie johnson': 'D',
  'april mcclain delaney': 'D',
  'david taylor': 'R',
  'david j. taylor': 'R',
  'robert onder': 'R',
  'bob onder': 'R',
  'robert for onder': 'R',
  'tom suozzi': 'D',
  'thomas suozzi': 'D',
  'thomas r. suozzi': 'D',
  'dwight evans': 'D',
  'bruce westerman': 'R',
  'john rose': 'R',
  'martha robey': 'R',
  'keith self': 'R',
  'rich mccormick': 'R',
  'richard mccormick': 'R',
  'val hoyle': 'D',
  'greg landsman': 'D',
  'shri thanedar': 'D',
  'scott peters': 'D',
  'alan lowenthal': 'D',
  'jim costa': 'D',
  'michael guest': 'R',
  'mike flood': 'R',
  'andrew garbarino': 'R',
  'tom kean': 'R',
  'thomas kean': 'R',
  'laurel lee': 'R',
  'jennifer mcclellan': 'D',
  'derek kilmer': 'D',
  'kim schrier': 'D',
  'mike collins': 'R',
  'michael collins': 'R',
  'tim burchett': 'R',
  'pete stauber': 'R',
  'brad schneider': 'D',
  'raja krishnamoorthi': 'D',
  'sean casten': 'D',
  'bill foster': 'D',
  'william foster': 'D',
  'mikie sherrill': 'D',
  'gwen moore': 'D',
  'bryan steil': 'R',
  'mark pocan': 'D',
  'ron kind': 'D',
  'greg steube': 'R',
  'w. gregory steube': 'R',
  'william keating': 'D',
  'bill keating': 'D',
  'debbie dingell': 'D',
  'harriet hageman': 'R',
  'james french hill': 'R',
  'james hill': 'R',
  'daniel meuser': 'R',
  'dan meuser': 'R',
  'michael rulli': 'R',
  'terri sewell': 'D',
  'ed case': 'D',
  'edward case': 'D',
  'carol devine miller': 'R',
  'carol miller': 'R',
};

function normalizeDateToIso(raw: string): string | null {
  const s = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) {
    const mm = m[1].padStart(2, '0');
    const dd = m[2].padStart(2, '0');
    return `${m[3]}-${mm}-${dd}`;
  }
  return null;
}

function formatStateDistrict(raw?: string): string {
  if (!raw) return 'US';
  const cleaned = raw.trim().toUpperCase();
  if (/^[A-Z]{2}\d{2}$/.test(cleaned)) {
    return `${cleaned.slice(0, 2)}-${cleaned.slice(2)}`;
  }
  return cleaned;
}

function lookupParty(fullName: string): Party {
  const normalized = fullName
    .toLowerCase()
    .replace(/\b(hon\.?|mr\.?|ms\.?|mrs\.?|rep\.?|dr\.?|jr\.?|sr\.?|iii|ii)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (KNOWN_HOUSE_PARTIES[normalized]) return KNOWN_HOUSE_PARTIES[normalized];

  // Try matching First + Last ignoring middle initial
  const parts = normalized.split(' ').filter((p) => p.length > 1);
  if (parts.length >= 2) {
    const firstLast = `${parts[0]} ${parts[parts.length - 1]}`;
    if (KNOWN_HOUSE_PARTIES[firstLast]) return KNOWN_HOUSE_PARTIES[firstLast];
  }
  return 'Unknown';
}

function parseOwner(code?: string): OwnerType {
  const c = (code ?? '').toUpperCase().trim();
  if (c === 'SP') return 'Spouse';
  if (c === 'JT') return 'Joint';
  if (c === 'DC') return 'Dependent Child';
  if (c === 'SELF' || c === '') return 'Self';
  return 'Unknown';
}

function parseAction(code: string): TradeAction {
  const upper = code.toUpperCase().trim();
  if (upper.startsWith('P')) return 'Purchase';
  if (upper.includes('PARTIAL')) return 'Sale (Partial)';
  if (upper.startsWith('S')) return 'Sale';
  return 'Exchange';
}

/**
 * Extracts stock/equity transactions from the text of an official House Clerk PTR PDF.
 * Handles both multi-line text and single-line flattened text extracted by `unpdf`:
 *   ... Cap. Gains > $200? [SP|JT|DC] Asset Name (TICKER) [ST] P|S|S (partial)|E MM/DD/YYYY MM/DD/YYYY $1,001 - $15,000
 */
export function parseHousePtrText(
  pdfText: string,
  meta: {
    docId: string;
    memberName: string;
    stateDistrict: string;
    disclosureDate: string;
    filingUrl: string;
  }
): RawCongressTrade[] {
  const flat = pdfText.replace(/\0+/g, '').replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').trim();
  const trades: RawCongressTrade[] = [];

  // Anchor reliably on "(TICKER) [ST|OP|CS|ET|OT] <Action> <TxDate> <NotifDate> <DollarRange>"
  const anchorRegex =
    /\(([A-Z]{1,5}(?:[.\-][A-Z])?)\)\s*(?:\[(ST|OP|CS|ET|OT)\])\s+(P|S(?:\s*\(partial\))?|E)\s+(\d{1,2}\/\d{1,2}\/\d{4})\s+(\d{1,2}\/\d{1,2}\/\d{4})\s+(\$[\d,]+\s*-\s*\$[\d,]+|Over\s+\$[\d,]+)/gi;

  let match: RegExpExecArray | null;
  let lastEnd = 0;
  let idx = 0;

  while ((match = anchorRegex.exec(flat)) !== null) {
    const rawTicker = match[1].toUpperCase().replace('.', '-');
    const actionCode = match[3];
    const txDateIso = normalizeDateToIso(match[4]);
    const notifDateIso = normalizeDateToIso(match[5]) ?? meta.disclosureDate;
    const amountRaw = match[6];

    // Inspect the segment between the end of the previous match and this "(TICKER)"
    let lead = flat.slice(Math.max(lastEnd, match.index - 220), match.index).trim();
    lastEnd = anchorRegex.lastIndex;

    // Strip House PTR headers & previous-row metadata ("F S : New", "S O : ...", "D : Fixed Coupon", "L : ...")
    const cutMarkers = [
      /Cap\.\s*Gains\s*>\s*\$200\?/gi,
      /Filing\s+ID\s+#\d+/gi,
      /F\s+S\s*:\s*(?:New|Amended)/gi,
      /S\s+O\s*:\s*[^$]*?(?=(?:SP|JT|DC)?\s*[A-Z][A-Za-z0-9&.,'/\-\s]{2,}$)/gi,
      /\bD\s*:\s*(?:Fixed\s+Coupon|Structured\s+Note|Corporate\s+Bond|Dividend\s+Reinvestment|Reinvestment|[^A-Z]{0,6})/gi,
    ];
    for (const marker of cutMarkers) {
      let mCut: RegExpExecArray | null;
      let lastCutPos = -1;
      while ((mCut = marker.exec(lead)) !== null) {
        lastCutPos = mCut.index + mCut[0].length;
      }
      if (lastCutPos > 0) {
        lead = lead.slice(lastCutPos).trim();
      }
    }

    // If previous subholding/account label still sits before the company name (e.g. "... Acct Comcast Corp"),
    // trim anything up to common account-label endings when multiple words remain.
    const acctSplit = lead.match(
      /(?:Acct|Account|Trust|401\(k\)\s*-\s*\w+|IRA|LLC|Portfolio|Fund)\s+((?:SP|JT|DC)\s+)?([A-Z].{2,})$/
    );
    if (acctSplit) {
      lead = `${acctSplit[1] ?? ''}${acctSplit[2]}`.trim();
    }

    // Extract optional leading owner code (SP / JT / DC)
    let ownerCode = '';
    const ownerMatch = lead.match(/^(SP|JT|DC)\s+(.+)$/);
    if (ownerMatch) {
      ownerCode = ownerMatch[1];
      lead = ownerMatch[2].trim();
    }

    // Clean stray punctuation or short noise
    const cleanDesc =
      lead.replace(/^[\W_]+/, '').replace(/\s+/g, ' ').trim().slice(0, 90) ||
      `${rawTicker} Equity`;

    if (!txDateIso || /^(ST|SP|JT|DC|US|II|NA|LLC|INC|LP|PLC)$/i.test(rawTicker)) {
      continue;
    }

    idx += 1;
    trades.push({
      id: `hc-${meta.docId}-${idx}`,
      docId: meta.docId,
      memberName: meta.memberName,
      party: lookupParty(meta.memberName),
      chamber: 'House',
      stateDistrict: meta.stateDistrict,
      ticker: rawTicker,
      assetDescription: cleanDesc,
      sector: inferSector(rawTicker, cleanDesc),
      action: parseAction(actionCode),
      owner: parseOwner(ownerCode),
      transactionDate: txDateIso,
      disclosureDate: meta.disclosureDate || notifDateIso,
      amount: parseAmountRange(amountRaw),
      filingUrl: meta.filingUrl,
      source: 'house-clerk-live',
    });
  }

  return trades;
}

interface DiskCache {
  year: number;
  updatedAt: string;
  totalFilingsScanned: number;
  parsedDocIds: Record<string, RawCongressTrade[]>;
}

async function readCache(): Promise<DiskCache | null> {
  try {
    const raw = await fs.readFile(CACHE_FILE, 'utf8');
    return JSON.parse(raw) as DiskCache;
  } catch {
    return null;
  }
}

async function writeCache(cache: DiskCache): Promise<void> {
  try {
    await fs.mkdir(CACHE_DIR, { recursive: true });
    await fs.writeFile(CACHE_FILE, JSON.stringify(cache, null, 2), 'utf8');
  } catch {
    // Non-fatal if cache cannot be persisted
  }
}

async function fetchWithTimeout(url: string, timeoutMs = 12000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'CapitolLedger/1.0 (Civic Financial Disclosure Research Tool)',
        Accept: '*/*',
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Downloads the latest official U.S. House Clerk Financial Disclosure ZIP/XML index,
 * identifies the most recent Periodic Transaction Reports (FilingType === 'P'),
 * and extracts stock trades directly from their official PDF filings.
 */
export async function fetchLiveHouseClerkTrades(options?: {
  maxFilingsToParse?: number;
  forceRefresh?: boolean;
}): Promise<{
  trades: RawCongressTrade[];
  filingYear: number;
  totalFilingsScanned: number;
  error?: string;
}> {
  const maxFilings = options?.maxFilingsToParse ?? 28;
  const cached = await readCache();

  // Try real calendar years descending (handles both 2026 and 2025/2024 safely)
  const realNowYear = new Date().getUTCFullYear();
  const candidateYears = [realNowYear, realNowYear - 1, realNowYear - 2];

  let chosenYear = realNowYear;
  let xmlContent: string | null = null;
  let lastErr = '';

  for (const yr of candidateYears) {
    const zipUrl = `https://disclosures-clerk.house.gov/public_disc/financial-pdfs/${yr}FD.zip`;
    try {
      const resp = await fetchWithTimeout(zipUrl, 12000);
      if (!resp.ok) {
        lastErr = `House Clerk ${yr}FD.zip returned HTTP ${resp.status}`;
        continue;
      }
      const buf = Buffer.from(await resp.arrayBuffer());
      const zip = new AdmZip(buf);
      const xmlEntry = zip
        .getEntries()
        .find((e) => e.entryName.toLowerCase().endsWith('.xml'));
      if (!xmlEntry) {
        lastErr = `No XML file found inside ${yr}FD.zip`;
        continue;
      }
      xmlContent = xmlEntry.getData().toString('utf8');
      chosenYear = yr;
      break;
    } catch (err) {
      lastErr = err instanceof Error ? err.message : String(err);
    }
  }

  if (!xmlContent) {
    // Use disk cache if available
    if (cached && Object.keys(cached.parsedDocIds).length > 0) {
      const flat = Object.values(cached.parsedDocIds).flat();
      return {
        trades: flat,
        filingYear: cached.year,
        totalFilingsScanned: cached.totalFilingsScanned,
        error: `Served cached House Clerk filings (${lastErr})`,
      };
    }
    return {
      trades: [],
      filingYear: chosenYear,
      totalFilingsScanned: 0,
      error: lastErr || 'Unable to reach disclosures-clerk.house.gov',
    };
  }

  const parser = new XMLParser({
    ignoreAttributes: true,
    parseTagValue: false,
    trimValues: true,
  });
  const parsed = parser.parse(xmlContent) as {
    FinancialDisclosure?: { Member?: HouseXmlMember | HouseXmlMember[] };
  };

  const rawMembers = parsed?.FinancialDisclosure?.Member;
  const membersList: HouseXmlMember[] = Array.isArray(rawMembers)
    ? rawMembers
    : rawMembers
    ? [rawMembers]
    : [];

  // Filter strictly to Periodic Transaction Reports (FilingType === 'P') with numeric DocIDs
  const ptrFilings = membersList
    .filter((m) => m.FilingType === 'P' && m.DocID)
    .map((m) => {
      const isoDate = normalizeDateToIso(String(m.FilingDate ?? '')) ?? `${chosenYear}-01-01`;
      const memberName = [m.First, m.Last].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
      const docId = String(m.DocID).trim();
      return {
        docId,
        memberName: memberName || 'House Member',
        stateDistrict: formatStateDistrict(m.StateDst),
        disclosureDate: isoDate,
        filingUrl: `https://disclosures-clerk.house.gov/public_disc/ptr-pdfs/${chosenYear}/${docId}.pdf`,
      };
    })
    .sort((a, b) => b.disclosureDate.localeCompare(a.disclosureDate));

  const recentPtrs = ptrFilings.slice(0, maxFilings);
  const parsedDocIds: Record<string, RawCongressTrade[]> =
    cached && cached.year === chosenYear && !options?.forceRefresh
      ? { ...cached.parsedDocIds }
      : {};

  // Parse any uncached PTR PDFs in modest parallel batches (concurrency = 4)
  const toFetch = recentPtrs.filter((f) => !(f.docId in parsedDocIds));
  const batchSize = 4;

  for (let i = 0; i < toFetch.length; i += batchSize) {
    const batch = toFetch.slice(i, i + batchSize);
    await Promise.all(
      batch.map(async (filing) => {
        try {
          const pdfResp = await fetchWithTimeout(filing.filingUrl, 10000);
          if (!pdfResp.ok) {
            parsedDocIds[filing.docId] = [];
            return;
          }
          const pdfBytes = new Uint8Array(await pdfResp.arrayBuffer());
          const { text } = await extractText(pdfBytes, { mergePages: true });
          const extracted = parseHousePtrText(Array.isArray(text) ? (text as string[]).join('\n') : String(text), filing);
          parsedDocIds[filing.docId] = extracted;
        } catch {
          parsedDocIds[filing.docId] = [];
        }
      })
    );
  }

  const trades = recentPtrs.flatMap((f) => parsedDocIds[f.docId] ?? []);
  await writeCache({
    year: chosenYear,
    updatedAt: new Date().toISOString(),
    totalFilingsScanned: ptrFilings.length,
    parsedDocIds,
  });

  return {
    trades,
    filingYear: chosenYear,
    totalFilingsScanned: ptrFilings.length,
  };
}

interface FmpTradeRow {
  firstName?: string;
  lastName?: string;
  office?: string;
  district?: string;
  symbol?: string;
  assetDescription?: string;
  type?: string;
  owner?: string;
  transactionDate?: string;
  disclosureDate?: string;
  amount?: string;
  link?: string;
}

/**
 * Optional Financial Modeling Prep (FMP) connector for users who supply an FMP API key
 * in the Settings tab — streams both Senate and House latest endpoints!
 */
export async function fetchFmpTrades(apiKey: string): Promise<RawCongressTrade[]> {
  if (!apiKey.trim()) return [];
  const endpoints: { url: string; chamber: 'House' | 'Senate' }[] = [
    {
      url: `https://financialmodelingprep.com/stable/senate-latest?page=0&limit=40&apikey=${encodeURIComponent(apiKey)}`,
      chamber: 'Senate',
    },
    {
      url: `https://financialmodelingprep.com/stable/house-latest?page=0&limit=40&apikey=${encodeURIComponent(apiKey)}`,
      chamber: 'House',
    },
  ];

  const all: RawCongressTrade[] = [];
  for (const ep of endpoints) {
    try {
      const resp = await fetchWithTimeout(ep.url, 10000);
      if (!resp.ok) continue;
      const rows = (await resp.json()) as FmpTradeRow[];
      if (!Array.isArray(rows)) continue;

      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        const ticker = (r.symbol ?? '').trim().toUpperCase().replace('.', '-');
        if (!ticker || ticker === '--' || ticker.length > 6) continue;
        const txDate = normalizeDateToIso(r.transactionDate ?? '');
        const discDate = normalizeDateToIso(r.disclosureDate ?? '') ?? txDate;
        if (!txDate || !discDate) continue;

        const memberName = [r.firstName, r.lastName].filter(Boolean).join(' ').trim() || r.office || 'Member of Congress';
        const actionStr = (r.type ?? '').toLowerCase();
        const action: TradeAction = actionStr.includes('purchase')
          ? 'Purchase'
          : actionStr.includes('partial')
          ? 'Sale (Partial)'
          : actionStr.includes('sale')
          ? 'Sale'
          : 'Exchange';

        all.push({
          id: `fmp-${ep.chamber.toLowerCase()}-${i}-${ticker}-${txDate}`,
          docId: `fmp-${i}`,
          memberName,
          party: lookupParty(memberName),
          chamber: ep.chamber,
          stateDistrict: formatStateDistrict(r.district),
          ticker,
          assetDescription: r.assetDescription || `${ticker} Equity`,
          sector: inferSector(ticker, r.assetDescription ?? ''),
          action,
          owner: parseOwner(r.owner),
          transactionDate: txDate,
          disclosureDate: discDate,
          amount: parseAmountRange(r.amount ?? '$1,001 - $15,000'),
          filingUrl: r.link || (ep.chamber === 'Senate' ? 'https://efdsearch.senate.gov/search/' : 'https://disclosures-clerk.house.gov/FinancialDisclosure'),
          source: 'fmp-live',
        });
      }
    } catch {
      // Skip failing endpoint
    }
  }

  return all;
}
