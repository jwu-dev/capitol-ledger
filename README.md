# CapitolLedger — US Congressional Stock Trade & Performance Tracker

A full-stack dashboard that tracks U.S. Congressional stock disclosures (STOCK Act Periodic Transaction Reports), streams live market quotes via Server-Sent Events (SSE), and visualizes estimated trading wins, losses, buy/sell volume, and S&P 500 (`SPY`) benchmark comparisons.

## Key Features

- **Official House Clerk PTR Ingestion (Zero API Keys):** Downloads the U.S. House Office of the Clerk's bulk `{year}FD.zip` XML index (`disclosures-clerk.house.gov`), filters for Periodic Transaction Reports (`FilingType === 'P'`), and parses stock transactions directly from official PTR PDFs with links to each original filing.
- **Real-Time Live Stock Quotes & SSE Stream:** Fetches live prices and 2-year daily closing histories from Yahoo Finance (`SPY` + every disclosed ticker) and streams live updates to the browser every 35 seconds over `/api/stream`.
- **Interactive Visual Graphs (Recharts):**
  - **Disclosed Purchases Index vs. S&P 500 (`SPY`)** area chart.
  - **Largest Trade Wins & Losses** diverging bar chart (toggle `$ Est. P&L` vs `% Return`).
  - **Monthly Buy vs. Sell Volume** grouped bar chart.
  - **Sector Allocation Breakdown** bar chart + live ticker cards.
  - **Per-Trade Historical Stock Price Timeline Modal** with vertical markers for both **Trade Date** and **Disclosure Date** + normalized `SPY` overlay.
  - **Member Portfolio Dossiers** with per-position win/loss bar chart, win/loss donut split, and chronological trade ledger.
- **Transparent STOCK Act Methodology Controls:** Toggle globally between **Trade Date** vs **Filing Date** return windows and **Range Midpoint** vs **Conservative Lower Bound** bracket sizing. Optional Financial Modeling Prep (FMP) API connector built in for live Senate + House JSON endpoints.

## Quick Start

```bash
npm install
npm run dev
```

- Frontend: `http://127.0.0.1:5174`
- Backend API & SSE Stream: `http://127.0.0.1:4001`

### Run Unit Tests & Production Build

```bash
npm test
npm run build
```
