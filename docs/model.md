# Common transaction model

Issue: [#1](https://github.com/ravid-dev/itr-gains/issues/1) · Code: [`src/model/`](../src/model/) · Example: [`samples/model/example-batch.json`](../samples/model/example-batch.json)

Every parser maps its file into this one model. Everything after that (lot matching, ITR schedules, the family view, the balance sheet) reads only the model, never broker files.

```
Zerodha tradebook ─┐
Zerodha Tax P&L ───┤
Groww / Upstox ────┼──► parser ──► ImportBatch ──► validateBatch ──► local workspace file
CAMS / KFin CAS ───┤                                                   │
US broker / crypto ┘                                                   ▼
                                               rules engine (per tax year) ──► Schedule CG / 112A / BP / FA / VDA
```

## Design rules

1. **Facts, not tax treatment.** A record says *what happened*: a sell of 4 INFY on 15-Jun-2026 for ₹6,440. Whether that is STCG or LTCG, speculative or non-speculative, which section and which rate apply: the rules engine decides that for a given tax year. A change in the law never means re-parsing files.
2. **Exact numbers only.** Money is integer **paise**. Quantity is integer **micro-units** (millionths), which covers MF units, fractional US shares and crypto. Dates are `YYYY-MM-DD` (IST calendar date). Floats are rejected.
3. **Provenance on every record.** Each record carries the parser name and version, the SHA-256 of the source file, and the row numbers it came from, so a CA can trace any figure in a schedule back to its source line.
4. **No personal identifiers.** No PAN, name, client ID, demat or bank account number appears in the model. Owners and accounts are opaque local IDs. The validator rejects any batch that contains a PAN-shaped string.

## Units

| Type | Meaning | Helper | Example |
|---|---|---|---|
| `Paise` | integer paise (minor unit of the record's currency) | `rupees('1,23,456.78')` → `12345678` | ₹14,325.00 → `1432500` |
| `Micro` | integer millionths of a unit | `units('123.449')` → `123449000` | 75 contracts → `75000000` |
| `IsoDate` | `YYYY-MM-DD`, validated as a real date | `isoDate('2026-06-15')` | |

`rupees()` and `units()` parse decimal strings exactly (no floating-point step), accept Indian digit grouping, and round half away from zero. `financialYearOf(date)` returns the financial year (`"2026-27"`), which is also the *tax year* under the Income-tax Act, 2025.

Trade **prices** are kept as decimal strings exactly as the source shows them (MF NAVs have 4 decimals), and are informational. `grossValue` in paise is the authoritative amount. The validator warns if it differs from quantity × price by more than rounding.

## Entities

### Owner and Account
`Owner { id, kind: INDIVIDUAL | HUF, label }`: one per PAN in the family workspace. The label is user-chosen ("Self", "Spouse").
`Account { id, ownerId, provider, label, country }`: a broker account, RTA folio set or exchange wallet. `country ≠ 'IN'` marks a foreign account (relevant to Schedule FA).

### Instrument
One security or contract, identified by a deterministic key so that the same security from two brokers resolves to one instrument:

| Kind | Key |
|---|---|
| has an ISIN | `ISIN:INE009A01021` |
| future | `FUT:NSE:NIFTY:2026-01-27` |
| option | `OPT:NSE:NIFTY:2026-01-27:CE:2400000` (strike in paise) |
| crypto | `VDA:BTC` |
| anything else | `SYM:NASDAQ:AAPL` |

`assetClass` uses the categories tax rules need (equity share, equity-oriented MF, debt MF, ETF, business trust, bond, SGB, future, option, VDA, …). Parsers only have to identify the asset correctly; they do not decide its tax treatment. Futures and options carry a `derivative` spec (underlying, expiry, CE/PE, strike, lot size).

### Events (the transaction stream)

| `type` | Use for | Key fields |
|---|---|---|
| `TRADE` | buy/sell of shares, ETFs, MF purchase/redemption, bonds, F&O, foreign shares, crypto | `side`, `tradeDate`, `quantity`, `price`, `grossValue`, `charges`, `product` (DELIVERY / INTRADAY / CARRYFORWARD), `currency`, `fx` |
| `DERIVATIVE_SETTLEMENT` | F&O position closed by expiry or exercise rather than a trade | `kind` (EXPIRED_WORTHLESS / CASH_SETTLED / EXERCISED / ASSIGNED), `position`, `settlementPrice` |
| `CORPORATE_ACTION` | bonus, split, consolidation, merger, demerger, buyback, rights, ISIN change, delisting | `kind`, `ratio {new, old}`, `toInstrumentId`, `costApportionment`, … |
| `INCOME` | dividend, IDCW, bond interest | `gross`, `taxWithheld`, `reinvestedQuantity` |
| `TRANSFER` | units moving in/out without a trade: own-account transfer, gift, inheritance, IPO allotment, ESOP/RSU | `direction`, `reason`, `costOfAcquisition`, `acquisitionDate` |

Conventions:
- **MF switch** = a `SELL` of the source scheme and a `BUY` of the target scheme with the same `tradeDate` and a shared `linkId`.
- **Intraday vs delivery** comes from the order's `product`. Parsers set `UNKNOWN` if the file does not say; the engine can then infer it from same-day buy and sell.
- **Charges** are itemised (brokerage, STT, CTT, exchange, SEBI, stamp duty, GST, DP, TDS) because tax treatment differs by item. Omit what the source does not show.
- **Corporate-action ratios** are "new for old": a 1:1 bonus is `{ new: 1, old: 1 }`; a 1→5 split is `{ new: 5, old: 1 }`.
- **Foreign trades** record price and value in the trade currency, plus `fx { rate, basis, date }` as a decimal string. Which rate the law requires is a rules-engine question.
- **Event IDs** must be deterministic from provenance (for example parser + file hash + row), so re-importing the same file deduplicates.

### RealisedLot: the second input path
Broker tax reports (Zerodha Console Tax P&L, CAMS capital-gains statements) already match buys to sells. A `RealisedLot` records one such matched lot as reported: quantity, buy and sell dates and values, FMV on 31-Jan-2018 if given, and the broker's own category label verbatim.

- When raw trades **and** realised lots exist, the engine matches trades itself (FIFO) and **reconciles** against the broker's lots, flagging differences.
- When only realised lots exist (older years, MF statements without full history), they are used directly.

### HoldingSnapshot
A position at a date as a source reports it, with lot detail if available. It is used as an **opening balance** when trade history is incomplete, to **check** computed holdings, and later to feed the balance sheet.

### ImportBatch
What every parser returns: `{ schemaVersion, parser, fileSha256, instruments, events, realisedLots, holdings, warnings }`.

## Validation

`validateBatch(batch)` returns a list of issues. **Errors** mean the batch must not be used; **warnings** need a human look.

| Checks | Severity |
|---|---|
| schema version; duplicate IDs; unknown instrument references | error |
| non-integer or negative money; non-positive or non-integer quantity; invalid dates; settlement before trade | error |
| ISIN check digit; options without strike/type; futures with an option type; derivative spec on non-derivatives | error |
| corporate-action fields required by kind (ratio, target, demerger apportionment in (0,1), buyback quantity and price, rights price) | error |
| holding lots that do not add up to the holding quantity | error |
| provenance present (parser, 64-hex file hash, 1-based rows) | error |
| a PAN-shaped string anywhere in the batch (the message does not echo it) | error |
| `grossValue` ≠ quantity × price beyond rounding | warning |
| non-INR trade without an FX rate; incoming transfer without cost | warning |

## Example

A delivery buy of 10 Infosys shares (from [`samples/model/example-batch.json`](../samples/model/example-batch.json), fully synthetic):

```json
{
  "id": "ex-t1",
  "type": "TRADE",
  "ownerId": "owner-self",
  "accountId": "acct-broker-1",
  "provenance": { "parser": "zerodha-tradebook@1", "fileSha256": "000…001", "rows": [2] },
  "instrumentId": "ISIN:INE009A01021",
  "side": "BUY",
  "tradeDate": "2024-05-10",
  "settlementDate": "2024-05-13",
  "quantity": 10000000,
  "price": "1432.50",
  "grossValue": 1432500,
  "charges": { "stt": 1433, "exchange": 43, "stampDuty": 215, "gst": 8, "sebi": 1 },
  "product": "DELIVERY",
  "currency": "INR"
}
```

A NIFTY call bought and left to expire worthless is one `TRADE` (BUY, `CARRYFORWARD`) plus one `DERIVATIVE_SETTLEMENT` (`EXPIRED_WORTHLESS`, `settlementPrice: 0`). A 1:1 bonus is one `CORPORATE_ACTION` with `ratio: { new: 1, old: 1 }`. The example file has one of each record type.

## Notes for the rules engine (next Phase 0 item)

The model has no tax logic, but the engine that reads it must handle two statutes:

- **Income-tax Act, 1961**: transfers up to 31-Mar-2026 (AY 2026-27 and earlier).
- **Income-tax Act, 2025** (Act 30 of 2025): in force from 1-Apr-2026. **Tax Year 2026-27** (the July 2027 filing season this project targets) is the first year under it, and it has new section numbers.

Every rule must therefore cite **the Act, the section, and the tax year / AY** it applies to. Section mappings checked so far (from incometaxindia.gov.in pages for the 2025 Act; still need CA review):

| Subject | 1961 Act | 2025 Act |
|---|---|---|
| Charge of capital gains | s.45 | s.67 |
| STCG on STT-paid equity / equity MF / business trust | s.111A | s.196 |
| LTCG (general) | s.112 | s.197 |
| LTCG on STT-paid equity / equity MF / business trust | s.112A | s.198 |

Still to map and verify before encoding: speculative transaction definition (s.43(5)), speculation loss set-off (s.73), business-loss carry-forward (s.72), grandfathering FMV on 31-Jan-2018 (s.55(2)(ac)), holding periods (s.2(42A)), specified mutual funds (s.50AA), VDA (s.115BBH), and tax audit / presumptive limits (s.44AB, s.44AD).

## Changing the model

- Additive changes (a new optional field or asset class) keep `MODEL_SCHEMA_VERSION`.
- Renaming or removing a field, or changing its meaning or unit, bumps `MODEL_SCHEMA_VERSION` and needs a migration for stored workspaces.
- After editing the fixture, run `npm run samples` to regenerate the example JSON. A test fails if they differ.
