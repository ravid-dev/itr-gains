/**
 * Common transaction model (issue #1).
 *
 * Every parser (Zerodha, Groww, Upstox, Angel One, CAMS/KFintech CAS, US
 * platforms, crypto exchanges) maps its file into these records. Everything
 * downstream — lot matching, Schedule CG / 112A / BP / FA / VDA, the family
 * view and the balance sheet — reads only this model.
 *
 * Design rules
 *  1. Facts, not tax treatment. Records say what happened (a sell of 10 shares
 *     on a date at a price). Whether it is STCG, LTCG, speculative or business
 *     income is decided later by the rules engine for a given tax year, so a
 *     rule change never requires re-parsing files.
 *  2. Exact numbers only: Paise for money, Micro for quantities (see units.ts).
 *  3. Every record carries provenance (source file + row) so a CA can trace
 *     any number in an output back to the line it came from.
 *  4. No personal identifiers. PANs, names, client IDs, demat and bank
 *     account numbers never appear in these records. Owners and accounts are
 *     referenced by local opaque IDs; the mapping to real identities lives
 *     only in the (optionally encrypted) local workspace.
 */

import type { IsoDate, Micro, Paise } from './units.js';

export const MODEL_SCHEMA_VERSION = 1 as const;

// ---------------------------------------------------------------------------
// Owners and accounts
// ---------------------------------------------------------------------------

/** Opaque local ID for a taxpayer in the family workspace (not a PAN). */
export type OwnerId = string & { readonly __brand: 'OwnerId' };
/** Opaque local ID for an account (broker, RTA folio set, exchange wallet). */
export type AccountId = string & { readonly __brand: 'AccountId' };
/** Stable instrument key; see instrumentKey() in instrument.ts. */
export type InstrumentId = string & { readonly __brand: 'InstrumentId' };

export type OwnerKind = 'INDIVIDUAL' | 'HUF';

export interface Owner {
  id: OwnerId;
  kind: OwnerKind;
  /** Display label chosen by the user, e.g. "Self", "Spouse". Never a legal name in samples. */
  label: string;
}

export type AccountProvider =
  | 'ZERODHA'
  | 'GROWW'
  | 'UPSTOX'
  | 'ANGEL_ONE'
  | 'CAMS'
  | 'KFINTECH'
  | 'NSDL_CAS'
  | 'CDSL_CAS'
  | 'FOREIGN_BROKER'
  | 'CRYPTO_EXCHANGE'
  | 'OTHER';

export interface Account {
  id: AccountId;
  ownerId: OwnerId;
  provider: AccountProvider;
  /** User-facing label, e.g. "Zerodha (main)". */
  label: string;
  /** ISO 3166-1 alpha-2 country where the account is held. 'IN' unless foreign (Schedule FA). */
  country: string;
}

// ---------------------------------------------------------------------------
// Instruments
// ---------------------------------------------------------------------------

/**
 * What the instrument is, in the terms tax rules care about. The rules engine
 * maps these to sections; parsers only need to identify the asset correctly.
 */
export type AssetClass =
  | 'EQUITY_SHARE'            // listed or unlisted equity share
  | 'PREFERENCE_SHARE'
  | 'ETF_EQUITY'              // equity ETF (equity-oriented fund)
  | 'ETF_OTHER'               // gold / debt / international ETF
  | 'MF_EQUITY_ORIENTED'      // equity-oriented mutual fund scheme
  | 'MF_DEBT'                 // debt / liquid / money-market scheme
  | 'MF_OTHER'                // hybrid, FoF, international, gold fund, etc.
  | 'BUSINESS_TRUST'          // REIT / InvIT units
  | 'BOND'                    // listed or unlisted bond / debenture
  | 'SGB'                     // Sovereign Gold Bond
  | 'GOVT_SECURITY'
  | 'FUTURE'
  | 'OPTION'
  | 'VDA'                     // virtual digital asset (crypto)
  | 'OTHER';

export type Segment = 'EQUITY' | 'CURRENCY' | 'COMMODITY' | 'INTEREST_RATE' | 'NONE';

export interface DerivativeSpec {
  /** Underlying symbol as the exchange names it, e.g. "NIFTY", "RELIANCE". */
  underlying: string;
  expiry: IsoDate;
  /** Present for options only. */
  optionType?: 'CE' | 'PE';
  /** Present for options only. */
  strike?: Paise;
  /** Contract lot size in underlying units, if known (informational). */
  lotSize?: Micro;
}

export interface Instrument {
  id: InstrumentId;
  assetClass: AssetClass;
  segment: Segment;
  /** ISIN when the source gives one. Required for Schedule 112A rows. */
  isin?: string;
  /** Exchange trading symbol, e.g. "INFY", "NIFTY26JAN24000CE". */
  symbol?: string;
  /** Exchange code when traded on one: NSE, BSE, MCX, NYSE, NASDAQ, … */
  exchange?: string;
  /** Human name, e.g. "Infosys Ltd" or the MF scheme name. */
  name: string;
  /** True if listed on a recognised stock exchange at the time of transfer, when the source knows. */
  listed?: boolean;
  /** Currency the instrument trades in (ISO 4217). 'INR' unless foreign. */
  currency: string;
  derivative?: DerivativeSpec;
}

// ---------------------------------------------------------------------------
// Provenance
// ---------------------------------------------------------------------------

export interface Provenance {
  /** Parser that produced the record, with version, e.g. "zerodha-tradebook@1". */
  parser: string;
  /** SHA-256 hex of the source file bytes (identifies the file without storing its name). */
  fileSha256: string;
  /** Sheet name for spreadsheets, if any. */
  sheet?: string;
  /** 1-based row (or line) number(s) the record was built from. */
  rows: number[];
}

// ---------------------------------------------------------------------------
// Charges
// ---------------------------------------------------------------------------

/**
 * Transaction charges, kept separate because tax treatment differs: brokerage,
 * exchange and stamp charges are generally part of cost / deductible
 * expenditure, while STT is not deductible against capital gains. The rules
 * engine decides; the model only records amounts.
 * All fields are non-negative paise; omit what the source does not show.
 */
export interface Charges {
  brokerage?: Paise;
  stt?: Paise;            // securities transaction tax
  ctt?: Paise;            // commodities transaction tax
  exchange?: Paise;       // exchange transaction charges
  sebi?: Paise;           // SEBI turnover fee
  stampDuty?: Paise;
  gst?: Paise;
  dpCharges?: Paise;      // depository charges on sell
  tds?: Paise;            // e.g. TDS on VDA transfers
  other?: Paise;
}

// ---------------------------------------------------------------------------
// Events (the transaction stream)
// ---------------------------------------------------------------------------

interface EventBase {
  /** Unique within the workspace. Parsers make it deterministic from provenance, so re-imports dedupe. */
  id: string;
  ownerId: OwnerId;
  accountId: AccountId;
  provenance: Provenance;
  /** Free-text note from the source (e.g. order type), never personal data. */
  note?: string;
}

/** Product type on the order, which separates delivery from intraday. */
export type Product = 'DELIVERY' | 'INTRADAY' | 'CARRYFORWARD' | 'UNKNOWN';

/**
 * A buy or sell of any instrument: shares, ETFs, MF purchase/redemption,
 * bonds, F&O contracts, foreign shares, crypto.
 *
 * For MF switches emit a SELL of the source scheme and a BUY of the target
 * scheme with the same tradeDate and a shared `linkId`.
 */
export interface TradeEvent extends EventBase {
  type: 'TRADE';
  instrumentId: InstrumentId;
  side: 'BUY' | 'SELL';
  tradeDate: IsoDate;
  settlementDate?: IsoDate;
  /** Always positive. */
  quantity: Micro;
  /**
   * Price per unit as a decimal string exactly as the source shows it
   * (MF NAVs have 4 decimals, so this cannot be paise). Informational:
   * grossValue is the authoritative amount.
   */
  price: string;
  /**
   * quantity × price as reported by the source, in the minor unit of
   * `currency` (paise for INR, cents for USD). Do not recompute; the
   * validator reconciles it against quantity × price instead.
   */
  grossValue: Paise;
  charges: Charges;
  product: Product;
  /** Currency of price/grossValue. 'INR' for domestic. */
  currency: string;
  /**
   * For non-INR trades: INR per 1 unit of `currency`, as a decimal string (e.g. "83.2150"),
   * and which rate it is. The rules engine decides which rate is legally required.
   */
  fx?: { rate: string; basis: 'SBI_TTBR' | 'SBI_TTSR' | 'BROKER' | 'OTHER'; date: IsoDate };
  /** Exchange order and trade identifiers, if present (not personal data). */
  orderId?: string;
  tradeId?: string;
  /** Links the two legs of an MF switch or similar paired events. */
  linkId?: string;
}

/**
 * End-of-life of a derivative position that is not an ordinary trade:
 * expiry worthless, cash settlement at expiry, or physical delivery on
 * exercise/assignment (which also creates a TradeEvent in the underlying).
 */
export interface DerivativeSettlementEvent extends EventBase {
  type: 'DERIVATIVE_SETTLEMENT';
  instrumentId: InstrumentId;
  kind: 'EXPIRED_WORTHLESS' | 'CASH_SETTLED' | 'EXERCISED' | 'ASSIGNED';
  date: IsoDate;
  /** Positive quantity closed. */
  quantity: Micro;
  /** Long or short position being closed. */
  position: 'LONG' | 'SHORT';
  /** Settlement price per unit (0 for worthless expiry). */
  settlementPrice: Paise;
  charges: Charges;
}

export type CorporateActionKind =
  | 'BONUS'          // ratioNew : ratioOld extra shares, zero cost, new acquisition date
  | 'SPLIT'          // face-value split: quantity × ratio, cost and date carried over
  | 'CONSOLIDATION'  // reverse split
  | 'MERGER'         // old instrument replaced by new instrument
  | 'DEMERGER'       // part of cost moves to a new instrument
  | 'BUYBACK'        // shares tendered back to the company
  | 'RIGHTS'         // rights shares allotted (paid)
  | 'ISIN_CHANGE'    // same security, new ISIN/symbol
  | 'DELISTING';

/**
 * A corporate action on a holding. Ratios are "new for old": a 1:1 bonus is
 * { new: 1, old: 1 } (1 new share for every 1 held); a 1→5 split is
 * { new: 5, old: 1 }.
 */
export interface CorporateActionEvent extends EventBase {
  type: 'CORPORATE_ACTION';
  kind: CorporateActionKind;
  instrumentId: InstrumentId;
  /** Ex-date / record date the action applies on. */
  date: IsoDate;
  ratio?: { new: number; old: number };
  /** For MERGER / DEMERGER / ISIN_CHANGE: the resulting instrument. */
  toInstrumentId?: InstrumentId;
  /**
   * For DEMERGER: share of original cost moved to the new instrument, as a
   * decimal fraction string from the company's cost-apportionment notice (e.g. "0.3142").
   */
  costApportionment?: string;
  /** For BUYBACK: quantity accepted and price per unit. */
  quantity?: Micro;
  price?: Paise;
  /** For RIGHTS: price paid per share. */
  rightsPrice?: Paise;
  /** Cash paid in lieu of fractional entitlements, if any. */
  cashInLieu?: Paise;
}

/** Dividend (shares) or IDCW payout (MF), or interest on bonds. */
export interface IncomeEvent extends EventBase {
  type: 'INCOME';
  kind: 'DIVIDEND' | 'IDCW' | 'INTEREST';
  instrumentId: InstrumentId;
  /** Date credited. */
  date: IsoDate;
  recordDate?: IsoDate;
  gross: Paise;
  /** Tax deducted at source (domestic TDS or foreign withholding). */
  taxWithheld?: Paise;
  currency: string;
  fx?: TradeEvent['fx'];
  /** If the payout was reinvested (IDCW reinvestment), the units allotted. */
  reinvestedQuantity?: Micro;
}

/**
 * Units arriving in or leaving an account without a trade on this account:
 * transfers between own demat accounts, gifts, inheritance, off-market
 * transfers, ESOP/RSU allotments, IPO allotments.
 * Cost and acquisition date matter for later gains, so carry them when known.
 */
export interface TransferEvent extends EventBase {
  type: 'TRANSFER';
  direction: 'IN' | 'OUT';
  instrumentId: InstrumentId;
  date: IsoDate;
  quantity: Micro;
  reason: 'OWN_ACCOUNT' | 'GIFT' | 'INHERITANCE' | 'OFF_MARKET' | 'IPO_ALLOTMENT' | 'ESOP_RSU' | 'OTHER';
  /** Cost of acquisition to carry, if known (e.g. previous owner's cost for gift/inheritance). */
  costOfAcquisition?: Paise;
  /** Original acquisition date to carry, if known. */
  acquisitionDate?: IsoDate;
  /** Links the OUT and IN legs of a transfer between two of the family's accounts. */
  linkId?: string;
}

export type ModelEvent =
  | TradeEvent
  | DerivativeSettlementEvent
  | CorporateActionEvent
  | IncomeEvent
  | TransferEvent;

// ---------------------------------------------------------------------------
// Broker-matched realisations (second input path)
// ---------------------------------------------------------------------------

/**
 * One realised lot as reported by a broker's tax P&L (e.g. Zerodha Console
 * "Tax P&L", CAMS capital-gains statement), already matched buy-to-sell.
 *
 * We keep these alongside raw trades: when both exist, the engine matches
 * trades itself (FIFO) and reconciles against these; when only these exist
 * (older years, MF statements), they are used directly.
 */
export interface RealisedLot {
  id: string;
  ownerId: OwnerId;
  accountId: AccountId;
  instrumentId: InstrumentId;
  provenance: Provenance;
  quantity: Micro;
  /** For short positions (F&O) the sell happens first; dates stay as reported. */
  buyDate: IsoDate;
  sellDate: IsoDate;
  buyValue: Paise;
  sellValue: Paise;
  /** Charges the source attributes to this lot, if it does. */
  charges?: Charges;
  /** Fair market value on 31-Jan-2018 for grandfathered equity, as the source reports it. */
  fmv2018?: Paise;
  /** The broker's own label (e.g. "Short Term", "Intraday", "F&O"), stored verbatim for reconciliation. */
  sourceCategory?: string;
}

// ---------------------------------------------------------------------------
// Holdings snapshot (opening balances, reconciliation, balance sheet)
// ---------------------------------------------------------------------------

/** One acquisition lot open on a given date. */
export interface OpenLot {
  quantity: Micro;
  acquisitionDate: IsoDate;
  /** Total cost for this lot (not per unit). */
  cost: Paise;
  fmv2018?: Paise;
}

/**
 * Position as at a date, as a source reports it. Used as an opening balance
 * when trade history is incomplete, and to check our computed holdings.
 */
export interface HoldingSnapshot {
  id: string;
  ownerId: OwnerId;
  accountId: AccountId;
  instrumentId: InstrumentId;
  provenance: Provenance;
  asOf: IsoDate;
  quantity: Micro;
  /** Lot detail when the source gives it; otherwise only averageCost. */
  lots?: OpenLot[];
  /** Total cost of the position (not per unit), when lots are not available. */
  totalCost?: Paise;
  /** Market value on asOf, if reported. */
  marketValue?: Paise;
}

// ---------------------------------------------------------------------------
// Import batch: what a parser returns
// ---------------------------------------------------------------------------

export interface ParseWarning {
  code: string;
  message: string;
  rows?: number[];
}

export interface ImportBatch {
  schemaVersion: typeof MODEL_SCHEMA_VERSION;
  parser: string;
  fileSha256: string;
  instruments: Instrument[];
  events: ModelEvent[];
  realisedLots: RealisedLot[];
  holdings: HoldingSnapshot[];
  warnings: ParseWarning[];
}
