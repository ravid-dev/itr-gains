# itr-gains

**Free, open-source, local-first desktop app for Indian family finance and income-tax returns, for residents and NRIs.**

From broker tradebooks, Form 130 and bank statements to an ITR-ready return, a family balance sheet and a retirement plan, with an optional review by a verified CA you choose. **Your financial data stays on your computer.**

> Status: early stage. Not tax or investment advice. Always review outputs before filing.

## Why

Broker reports (like Zerodha Console's Tax P&L) are good. The hard part is everything after:

- Choosing the right form (ITR-2 vs ITR-3 when you have F&O or intraday)
- Calculating F&O turnover and checking tax-audit / presumptive applicability
- Building the scrip-wise **Schedule 112A** CSV the ITR utility accepts
- Setting off and carrying forward speculative vs non-speculative losses
- Combining multiple brokers, mutual funds (CAS), foreign stocks, crypto and salary (Form 130 / Form 16)
- For **NRIs**: residential status, NRE vs NRO interest, high TDS and the refund you are owed
- Catching mismatches with your **AIS** before the department does
- Finding a CA you can trust, without uploading every statement you own to someone's server
- Doing all of this for a whole family, and then answering the real question: *are we on track?*

## Features (planned)

Full detail, phasing and decisions: **[docs/SCOPE.md](docs/SCOPE.md)**.

### 1. Capital gains → ITR
- Parsers: Zerodha, Groww, Upstox, Angel One (incl. NRI accounts), CAMS/KFintech and NSDL/CDSL CAS, US-stock platforms, crypto exchanges
- One common transaction model across all sources ([docs/model.md](docs/model.md))
- Outputs: Schedule CG, Schedule 112A CSV, BP (F&O / intraday), Schedule FA, VDA
- Form and audit checker: which ITR, turnover, 44AB / 44AD hints

### 2. ITR completion
- Form 130 (Form 16 for earlier years) and Form 12BA: salary, multiple employers, ESOP/RSU perquisites
- Residential status (resident / NRI / RNOR); NRE vs NRO interest; TDS refunds for NRIs
- AIS / Form 168 cross-check against your statements
- Tax computation, old vs new regime comparison
- **ITR JSON export**: merged into your pre-filled JSON from the portal, ready to check in the official utility and upload

### 3. Family view
- Multiple taxpayers (self, spouse, parents, HUF) in one workspace
- Consolidated holdings, income, gains and tax per member and for the family

### 4. Ledger, cash flow and balance sheet
- Bank, credit card and loan statements; EPF passbook, PPF, NPS
- Expense classification on your computer; transfer matching so nothing is counted twice
- Every outflow classified as expense, asset purchase, investment or liability movement
- Balance sheet, net worth over time, **Schedule AL**

### 5. Planning
- Financial health score with an open, documented formula
- Retirement corpus, goals and monthly SIP needed, using your actual spending
- Tax-harvesting hints before 31 March

### CA review
- Export an encrypted review bundle (schedules, work papers, the documents you choose) and send it to any CA, who opens it in the same free app
- Coming later: an open directory of ICAI-verified CAs, including CAs who work with NRIs

## Privacy by design

- **Desktop app** (Tauri). Your data lives in local files on your computer, optionally encrypted with your passphrase.
- **Built without network access.** No server, no uploads, no tracking, no registration.
- Personal identifiers (PAN, names, account numbers) are dropped when files are read.
- Data leaves your computer only when you export an encrypted bundle for your family or your CA.

## Tax law

Tax Year 2026-27 onward falls under the **Income-tax Act, 2025**, with new section and form numbers (for example s.112A → s.198, Form 16 → Form 130). Earlier years use the Income-tax Act, 1961. Every rule in this project cites its Act, section and year, and is reviewed by a Chartered Accountant.

## Structure

```
src/model/          common transaction model and validator
src/parsers/        one parser per broker / statement format
src/rules/          tax rules per tax year (planned)
src/schedules/      ITR schedule generators (CG, 112A, BP, FA, VDA, S, AL)
src/ledger/         double-entry ledger and classification (planned, Layer 4)
src/planning/       health score and retirement (planned)
app/                desktop app (Tauri, planned)
samples/            anonymised sample files for tests
docs/               scope, model, tax rules, roadmap
```

## Development

```
npm install
npm run check     # typecheck + tests
```

## Contributing

We especially need: anonymised sample statements, parsers for more brokers and banks, merchant-dictionary entries for expense classification, and tax-rule review by CAs. See [CONTRIBUTING.md](CONTRIBUTING.md), the [scope](docs/SCOPE.md) and the [roadmap](docs/ROADMAP.md).

## Disclaimer

This project is a calculation aid, not tax, legal or investment advice. Tax rules change every year; verify every output and consult a Chartered Accountant before filing.

## Licence

[MIT](LICENSE)
