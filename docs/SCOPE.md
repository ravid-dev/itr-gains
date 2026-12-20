# Scope

What itr-gains will and will not do, in what order, and the decisions still open.
Last updated: 19 December 2026.

## Vision

A free, open-source **desktop app** that takes an Indian family's financial statements and produces:

1. a **correct, CA-reviewable income-tax return** (figures and schedules), for residents and **NRIs**, and
2. a **true family balance sheet**, with a financial health score and a retirement plan built on real numbers rather than guesses,

plus a way to get the return **reviewed by a verified Chartered Accountant you choose**.

**Your financial data stays on your computer.** It leaves only when you send an encrypted review bundle to a CA you picked.

## Who it is for

- **Families with investments:** salaried people with shares, mutual funds, F&O, several brokers, several family members.
- **NRIs with Indian income:** capital gains, NRO interest, rent, property sales; high TDS and refunds due; often no CA in India.
- **CAs:** free to use the app for their clients; listed in the CA directory if they opt in.

## Principles

- **Local-first desktop app.** Built with Tauri. Data lives in local files (SQLite / DuckDB), optionally passphrase-encrypted. The app is built without network permission; nothing is sent anywhere unless the user explicitly exports a bundle.
- **No registration.** No account, no sign-up, no download keys. An optional email list for release news is separate from the app.
- **Facts, not treatment.** Parsers record what happened. Tax treatment and classification are applied later by versioned rules, so a law change never means re-parsing.
- **Traceable.** Every figure in every output can be traced to the source file and row it came from.
- **Cited.** Every tax rule names the Act, the section or rule, and the tax year it applies to, and is reviewed by a Chartered Accountant.
- **Open formulas.** Scores, projections and classifications use documented, published logic. No black boxes.
- **No personal identifiers in models or samples.** PAN, TAN, names, addresses, client IDs, and account or card numbers (beyond the last 4 digits) are dropped at parse time. Samples are fully anonymised. The one exception is ITR JSON export: identifiers come from the user's own pre-filled JSON and pass straight through to the exported file, without being stored.
- **Calculations, not product advice.** See [Regulatory boundaries](#regulatory-boundaries).

## Two tax statutes

- **Income-tax Act, 1961**: tax years up to FY 2025-26 (AY 2026-27).
- **Income-tax Act, 2025** (Act 30 of 2025): in force from 1 April 2026. **Tax Year 2026-27** (filed in mid-2027) is the first year under it. Sections are renumbered (for example s.112A → s.198), and so are forms under the Income-tax Rules, 2026 (Form 16 → **Form 130**, Form 26AS → **Form 168**).

Rules, parsers for tax documents and output formats are therefore versioned by tax year and Act.

## Layers

### Layer 1: Capital gains → ITR

**Inputs**
- Broker files: Zerodha (Tax P&L, tradebook, holdings), Groww, Upstox, Angel One, including NRI (PIS) accounts
- Mutual funds: CAMS / KFintech consolidated account statement (CAS); NSDL/CDSL CAS
- Foreign stocks (US platforms); crypto exchanges (VDA)
- Property sales entered by hand (v1.x)

**Processing**
- One common transaction model ([model.md](model.md)) and a validator
- FIFO lot matching, reconciled against broker-matched lots
- Corporate actions (bonus, split, merger, demerger, buyback, rights)
- Grandfathering (FMV on 31 January 2018); holding periods; rates by transfer date
- F&O and intraday: turnover, speculative vs non-speculative, set-off and carry-forward of losses
- TDS on NRI transactions reconciled against computed tax

**Outputs**
- Schedule CG (STCG / LTCG by rate), Schedule 112A CSV in the ITR utility format
- Schedule BP figures for F&O / intraday; Schedule FA (residents only); Schedule VDA
- Form and audit checker: ITR-2 vs ITR-3, turnover, tax-audit (44AB) and presumptive (44AD) hints

### Layer 2: ITR completion (salary, tax credits, residency)

**Inputs**
- **Form 130** (Tax Year 2026-27 onward) / **Form 16** (earlier years), Parts A and B, plus Form 12BA (perquisites)
- **AIS / Form 168** (Form 26AS for earlier years); AIS JSON preferred over PDF
- Days in India for the year (for residential status)

**Processing**
- **Residential status:** resident, NRI or RNOR (residentially not ordinarily resident), including deemed residency, from the day count and income
- Salary by employer; several employers in one year combined (flags under-deducted TDS)
- ESOP/RSU perquisite value carried into the cost of acquisition of those shares
- **NRI:** NRE (exempt) vs NRO (taxable) interest; TDS on NRI gains and the refund due; DTAA relief with Tax Residency Certificate and Form 10F (v1.x)
- **AIS cross-check:** compare what the department sees (sales, interest, dividends, TDS) with what the statements show, and flag mismatches before filing

**Outputs**
- Schedule S, TDS schedules, tax computation, tax payable / refund
- Old vs new regime comparison on the user's own numbers

### ITR JSON export

The return itself is a JSON file. The Income Tax Department publishes the JSON schema and validation rules for each year, and accepts third-party JSON that follows them. Flow:

1. The user downloads their **pre-filled JSON** from the e-filing portal (personal details, bank account, TDS already in it).
2. The app **merges** its computed schedules (CG, 112A, BP, S, OS, carry-forward losses, tax computation) into that file.
3. The user imports the merged file into the department's **official offline utility**, reviews it, runs the official validation, and uploads it to the portal.

Design rules:
- The engine produces results already shaped like ITR schedules, so JSON export is a final mapping step per form and tax year.
- One versioned mapping per ITR form and schema release; golden tests against the published schema and validation rules.
- The app never files: the user (or their CA) uploads. Direct upload would need ERI registration (out of scope).
- Order: ITR-2 first (most investors and NRIs), then ITR-3 (F&O / intraday).
- Figures + 112A CSV remain available as a fallback and for checking.

### Layer 3: Family view

- Several taxpayers in one workspace: self, spouse, parents, HUF
- Holdings, gains, income and tax per member and for the family
- Family sharing via encrypted export files (no sync server)
- Transfers between family members recognised so they are not counted twice

### Layer 4: Ledger, cash flow and balance sheet

**Inputs**
- Bank statements (savings, current, NRE/NRO), credit card statements, loan statements
- Retirement accounts: **EPF passbook** (EPFO), VPF, PPF passbook, NPS statement
- Entered by hand: property, gold, vehicles and other assets; insurance policies (term, health)
- Formats: CSV / XLS / PDF, including password-protected PDFs (password entered locally) and OCR fallback for scans

**Processing**
- Account kinds (bank, card, loan, wallet, manual asset) and a **double-entry ledger** added at this stage; the core model stays investment-focused until then
- **Transfer matching** across accounts, so a card-bill payment, a broker fund transfer or a move between own accounts is not counted as spending
- **Expense classification on the device:** narration rules → community merchant dictionary → user corrections that become rules → optional in-app classifier later. Large items (for example over ₹50,000, or anything tagged as an asset) always ask the user to confirm.
- Each outflow classified as expense, asset purchase, investment, liability movement (EMI principal, card payment) or transfer
- EMIs split into principal and interest

**Outputs**
- Expenditure analysis: by category and month, trend, fixed vs discretionary, savings rate
- Personal and family balance sheet; net worth over time
- **Schedule AL** (assets and liabilities; required above ₹50 lakh total income)
- Tax by-products: 80C / 80D / 80G receipts, rent paid (HRA), savings and FD interest (Schedule OS), asset cost basis for future capital gains, taxable PF interest

### Layer 5: Planning

**Financial health score**: one score per member and for the family, built from published sub-scores:

| Component | Measure |
|---|---|
| Emergency fund | months of essential spending in liquid assets |
| Savings rate | (income − spending) ÷ income |
| Debt burden | EMI ÷ income; high-cost debt |
| Protection | term cover vs income; health cover vs family |
| Retirement on track | projected vs required corpus |
| Diversification | single-stock / sector / asset-class concentration |
| Tax efficiency | regime choice, unused deductions, harvesting |

Missing data lowers the stated confidence ("based on 5 of 7 areas"), never the score itself. Each sub-score shows what drove it and what would raise it.

**Retirement and goals**
- Inputs: age, retirement age, life expectancy, actual spending (from Layer 4), inflation and return assumptions (editable, defaults stated), existing corpus (EPF, VPF, PPF, NPS, MF, equity, FD), EPS pension, rental income, other goals (education, house, car)
- Outputs: required corpus and gap, monthly SIP needed, sensitivity (retire earlier/later, higher inflation), Monte Carlo success probability, year-by-year cash flow through retirement
- Tax-harvesting hints before 31 March

## CA review and directory

**In the app (free)**
- **"Prepare for CA review"** exports an encrypted bundle: computed schedules, work papers showing how each figure was derived, and only the source documents the user selects.
- The user sends it directly to the CA of their choice, who opens it in the same free app. Works with any CA, including one the user already has.

**Outside the app**
- **v1:** a "Get a CA review" request form on the website, matched by hand with a small group of CAs.
- **v2:** an open **CA directory**: ICAI membership verified before listing; neutral listings (location, languages, areas such as NRI or F&O, fee range); no paid ranking; booking and payment.
- The website handles contact and payment only. **It never receives financial data.**
- Wording is "CA review", not "certified by a CA".

**How it differs from existing assisted-filing services:** no document upload to a central vault; the user chooses the CA; all work is traceable; the app does the data preparation, so CA time and fees can be lower.

## Phasing

| Release | Target | Contents |
|---|---|---|
| **v1** | before the Tax Year 2026-27 filing season (mid-2027) | Layer 1 (Zerodha + CAS first, then Groww / Upstox / Angel One), Layer 2 (Form 130, AIS cross-check, residential status, NRI securities gains with TDS reconciliation, NRE/NRO interest). Output: schedule figures and the 112A CSV (guaranteed); **ITR-2 JSON merged into the pre-filled JSON** (stretch: depends on the Tax Year 2026-27 schema release date). CA-review bundle; manual CA request form. |
| v1.x | after filing season | ITR JSON export if not in v1, then ITR-3 JSON; remaining brokers, foreign stocks, VDA, property sales, DTAA relief, Layer 3 (family view) |
| v2 | | Layer 4: ledger, bank / card / loan / PF statements, classification, balance sheet, Schedule AL. CA directory with verification and booking. |
| v3 | | Layer 5: health score, retirement and goals |
| Later | | Mobile (to be decided) |

The NRI items in v1 are a proposal pending confirmation.

## Distribution

- Desktop app for macOS and Windows (Linux if demand), built with Tauri.
- Downloads from GitHub Releases, linked from a light static website. Download counts come from GitHub's release statistics; no personal data is collected.
- Code-signed builds (Apple Developer Program; Windows code-signing certificate) to avoid "unknown developer" warnings.
- Updates: release announcements and an opt-in update check. The app makes no network calls by default.

## Out of scope

- **Account Aggregator** integration (needs an RBI licence)
- Connecting to broker or bank APIs, or logging in on the user's behalf
- Registration, user accounts, licence keys or copy protection
- Any server that receives user financial data
- Filing the return on the portal for the user, or registering as an ERI (the user or their CA uploads the JSON)
- Recommending specific financial products
- Mobile app (to be decided later)

## Regulatory boundaries

- **ICAI.** CAs listed in the directory or doing reviews are bound by the Chartered Accountants Act, 1949 and ICAI guidelines, including the bars on solicitation and advertising and, as we understand it, on sharing fees with non-members. The platform therefore charges its own fee, if any, and does not take a share of CA fees. **To be confirmed with ICAI's ethics guidance before any paid launch**, especially where a family member of the maintainers is a listed CA.
- **Investment advice.** Projections, calculators, scores and generic educational suggestions ("increase equity allocation") are in scope. Personalised recommendations of specific products may fall under SEBI (Investment Advisers) Regulations, 2013. To be confirmed with a professional.
- **Personal data.** The app collects nothing. The website collects only what booking needs (contact details, payment), under the Digital Personal Data Protection Act, 2023.
- **Liability.** Clear terms: the CA is responsible for their review, the app for its calculations as published, and the user for what they file.
- **Not tax advice.** Outputs are calculation aids.

## Business model

- **The app is free and MIT-licensed**, with every feature, for families. No paid edition for now.
- **Revenue later:** optional CA review and consultation through the request form and then the directory. Fee structure to be confirmed under ICAI rules. GitHub Sponsors / donations alongside.

## Scalability notes

| Pressure | Plan |
|---|---|
| Volume: active F&O traders have 50k–200k+ trades a year | Local columnar storage (DuckDB / SQLite files); heavy work off the UI thread; import by year |
| Many broker and bank formats that change without notice | One versioned plugin per parser, format detection, golden-file tests; the model stays fixed |
| ITR schema changes every year (and forms are redesigned under the 2025 Act) | Versioned mapping per form and schema release; schedule-shaped engine output; golden tests against published validation rules |
| Tax rules change every year | Rules as versioned, cited data per tax year with golden test cases, reviewed by a CA |
| Loss carry-forward across up to 8 years and two Acts | Engine runs year after year, carrying losses forward; earlier years stay reproducible |
| CAs handling many clients in the free app | One workspace file per client; encrypted bundles in and out |
| Future encrypted sync | Deterministic record IDs and schema versions; append-only records |
| CA supply and quality for the directory | ICAI verification, neutral listings, start small and matched by hand |

## Decisions

**Settled**
- Desktop-only app (Tauri); mobile to be revisited.
- No registration or download keys; MIT throughout.
- Ledger and bank/card/loan account kinds come with Layer 4, not in the core model now. The core model keeps broker/RTA `Account` records.
- No paid edition; revenue from optional CA review and the CA directory.
- NRIs are a target user.
- Output: ITR JSON merged into the user's pre-filled JSON, validated in the official utility; figures + 112A CSV as fallback.

**Open**
1. **NRI scope in v1** as proposed above.
2. **Earlier years:** support AY 2026-27 and earlier (1961 Act) in v1, or Tax Year 2026-27 onward only.
3. **ICAI check** on the fee model and the directory, before any paid launch.
4. **Legal entity and payments** for CA fees, including international payments from NRIs.
5. **First banks and card issuers** to support in v2.
6. **Mobile:** whether a companion app is needed.
