# Roadmap

Scope, principles and decisions: [SCOPE.md](SCOPE.md).

**v1 target:** usable before the Tax Year 2026-27 filing season (mid-2027), the first year under the Income-tax Act, 2025.

## Phase 0: Foundations
- [ ] Common transaction model and validator ([#1](https://github.com/ravid-dev/itr-gains/issues/1), [model.md](model.md))
- [ ] Rules engine per tax year: both Acts, cited sections, rates, holding periods, grandfathering, thresholds
- [ ] Section map 1961 → 2025 for every rule used, reviewed by a CA
- [ ] Anonymised sample files + test harness
- [ ] CI (typecheck + tests)
- [ ] Desktop shell (Tauri), no network permission, local encrypted storage

## Phase 1: v1, capital gains and ITR completion
- [ ] Zerodha Tax P&L + tradebook parser ([#2](https://github.com/ravid-dev/itr-gains/issues/2))
- [ ] CAMS/KFintech CAS parser
- [ ] FIFO lot matching + reconciliation with broker-matched lots
- [ ] Corporate actions
- [ ] Schedule 112A CSV in the ITR utility format ([#3](https://github.com/ravid-dev/itr-gains/issues/3))
- [ ] Schedule CG summary (STCG / LTCG by rate)
- [ ] F&O and intraday: turnover, speculative vs non-speculative, BP figures, loss set-off and carry-forward
- [ ] Form and audit checker
- [ ] Form 130 parser (Parts A and B, Form 12BA)
- [ ] AIS (JSON) parser + cross-check report
- [ ] Residential status calculator (resident / NRI / RNOR)
- [ ] NRI: TDS on securities reconciled, refund due; NRE vs NRO interest (proposed for v1)
- [ ] Tax computation and old vs new regime comparison
- [ ] Pre-filled JSON import (portal download)
- [ ] ITR-2 JSON export merged into the pre-filled JSON, validated against the Tax Year 2026-27 schema (stretch: depends on schema release date)
- [ ] Encrypted CA-review bundle (export and open)
- [ ] Website: downloads, optional email list, manual "Get a CA review" request form
- [ ] Code-signed macOS and Windows builds

## Phase 2: v1.x
- [ ] ITR-2 JSON export (if not in v1), then ITR-3 JSON (F&O / intraday)
- [ ] Groww, Upstox, Angel One parsers
- [ ] NSDL/CDSL CAS
- [ ] Foreign stocks + Schedule FA
- [ ] Crypto + Schedule VDA
- [ ] Property sale (incl. NRI TDS, lower-deduction certificates)
- [ ] DTAA relief (Tax Residency Certificate, Form 10F)
- [ ] Family view: multiple taxpayers, encrypted family export/import, consolidated dashboard
- [ ] Earlier tax years under the 1961 Act (pending decision)

## Phase 3: v2, ledger, balance sheet and CA directory
- [ ] Account kinds and double-entry ledger
- [ ] Bank statement parsers (CSV / XLS / PDF, password-protected PDFs, OCR fallback), incl. NRE/NRO
- [ ] Credit card and loan statement parsers
- [ ] EPF passbook, PPF, NPS parsers
- [ ] Transfer matching across accounts and family members
- [ ] Expense classification: rules, merchant dictionary, learned corrections
- [ ] Manual entry: property, gold, vehicles, insurance policies
- [ ] Balance sheet, net worth trend, Schedule AL
- [ ] Tax by-products: 80C / 80D / 80G, HRA rent, Schedule OS interest, taxable PF interest
- [ ] CA directory: ICAI verification, neutral listings, booking and payment (after ICAI check)

## Phase 4: v3, planning
- [ ] Financial health score (open formula, per member and family)
- [ ] Retirement corpus, goals, SIP needed, Monte Carlo projection
- [ ] Tax-harvesting hints before 31 March

## Later
- Mobile companion (to be decided)
