# itr-gains

**Open-source, local-first family finance and ITR toolkit for India.**

From broker tradebooks to ITR-ready tax schedules to a family balance sheet. **Your financial data never leaves your device.**

> Status: early stage. Not tax advice — always review outputs before filing.

## Why

Broker reports (like Zerodha Console's Tax P&L) are good. The hard part is everything after:

- Choosing the right form (ITR-2 vs ITR-3 when you have F&O or intraday)
- Calculating F&O turnover and checking tax-audit / presumptive applicability
- Building the scrip-wise **Schedule 112A** CSV the ITR utility accepts
- Setting off and carrying forward speculative vs non-speculative losses
- Combining multiple brokers, mutual funds (CAMS/KFintech CAS), foreign stocks (Schedule FA) and crypto
- Doing all of this for a whole family

## Features (planned)

### Layer 1 — Capital gains to ITR
- Parsers: Zerodha, Groww, Upstox, Angel One, CAMS/KFintech CAS, US-stock platforms
- One common transaction model across all sources
- Outputs: Schedule CG, Schedule 112A CSV, BP (F&O / intraday), Schedule FA, VDA (crypto)
- Form and audit checker: which ITR, turnover, 44AB / 44AD hints

### Layer 2 — Family view
- Multiple PANs (self, spouse, parents, HUF) in one workspace
- Consolidated holdings, gains and tax position per member and for the family

### Layer 3 — Balance sheet and financial health
- Personal and family balance sheet (also feeds **Schedule AL**)
- Net worth over time, asset allocation, emergency-fund months, debt ratios, concentration risk
- Tax-harvesting hints before 31 March

## Privacy by design

- **Local-first**: a static web app. Files are read with the browser's File API and processed in-browser (JS / WebAssembly, DuckDB-WASM).
- **No server, no uploads, no tracking.** A strict Content Security Policy blocks outgoing requests.
- Data is stored in your browser (IndexedDB), optionally encrypted with your passphrase.
- Family sharing via encrypted export files — only this app with your passphrase can open them.
- Works offline as a PWA. Desktop build planned.

## Structure

```
src/parsers/        one parser per broker / statement format
src/model/          common transaction and holding model
src/schedules/      ITR schedule generators (CG, 112A, BP, FA, VDA, AL)
src/balance-sheet/  balance sheet and health indicators
web/                local-first front-end
samples/            anonymised sample files for tests
docs/               tax rules, mapping notes, roadmap
```

## Contributing

We especially need: anonymised sample statements, parsers for more brokers, and tax-rule review by CAs. See [CONTRIBUTING.md](CONTRIBUTING.md) and the [roadmap](docs/ROADMAP.md).

## Disclaimer

This project is a calculation aid, not tax or financial advice. Tax rules change every year; verify every output and consult a Chartered Accountant before filing.

## Licence

[MIT](LICENSE)
