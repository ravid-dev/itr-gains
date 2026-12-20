import { isValidIsin } from './instrument.js';
import type {
  Charges,
  CorporateActionEvent,
  ImportBatch,
  Instrument,
  ModelEvent,
  Provenance,
} from './types.js';
import { MODEL_SCHEMA_VERSION } from './types.js';
import { MICRO_PER_UNIT } from './units.js';

export type Severity = 'error' | 'warning';

export interface ValidationIssue {
  severity: Severity;
  code: string;
  message: string;
  /** Record id the issue is about, if any. */
  ref?: string;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DECIMAL_RE = /^-?\d+(\.\d+)?$/;
/** Indian PAN shape: 5 letters, 4 digits, 1 letter. Used to keep PANs out of models and samples. */
const PAN_RE = /\b[A-Z]{3}[ABCFGHLJPTK][A-Z]\d{4}[A-Z]\b/;

/**
 * Check an ImportBatch for structural problems, broken references and
 * personal data. Errors mean the batch must not be used; warnings mean a
 * human should look (e.g. grossValue does not match quantity × price).
 */
export function validateBatch(batch: ImportBatch): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const err = (code: string, message: string, ref?: string) => issues.push({ severity: 'error', code, message, ref });
  const warn = (code: string, message: string, ref?: string) => issues.push({ severity: 'warning', code, message, ref });

  if (batch.schemaVersion !== MODEL_SCHEMA_VERSION) {
    err('SCHEMA_VERSION', `expected schemaVersion ${MODEL_SCHEMA_VERSION}, got ${String(batch.schemaVersion)}`);
  }

  // --- instruments
  const instruments = new Map<string, Instrument>();
  for (const ins of batch.instruments) {
    if (instruments.has(ins.id)) err('DUPLICATE_INSTRUMENT', `instrument ${ins.id} listed twice`, ins.id);
    instruments.set(ins.id, ins);
    if (ins.isin !== undefined && !isValidIsin(ins.isin)) err('BAD_ISIN', `invalid ISIN "${ins.isin}"`, ins.id);
    const isDerivative = ins.assetClass === 'FUTURE' || ins.assetClass === 'OPTION';
    if (isDerivative && !ins.derivative) err('MISSING_DERIVATIVE_SPEC', 'futures/options need a derivative spec', ins.id);
    if (!isDerivative && ins.derivative) err('UNEXPECTED_DERIVATIVE_SPEC', `${ins.assetClass} must not have a derivative spec`, ins.id);
    if (ins.assetClass === 'OPTION' && ins.derivative && (!ins.derivative.optionType || ins.derivative.strike === undefined)) {
      err('OPTION_INCOMPLETE', 'options need optionType and strike', ins.id);
    }
    if (ins.assetClass === 'FUTURE' && ins.derivative?.optionType) err('FUTURE_HAS_OPTION_TYPE', 'a future must not have optionType', ins.id);
    if (ins.derivative) checkDate(ins.derivative.expiry, 'derivative.expiry', ins.id);
    if (!/^[A-Z]{3}$/.test(ins.currency)) err('BAD_CURRENCY', `currency must be ISO 4217, got "${ins.currency}"`, ins.id);
  }

  const needInstrument = (id: string | undefined, ref: string, field = 'instrumentId') => {
    if (id === undefined) return;
    if (!instruments.has(id)) err('UNKNOWN_INSTRUMENT', `${field} "${id}" is not in batch.instruments`, ref);
  };

  // --- events
  const ids = new Set<string>();
  const seenId = (id: string) => {
    if (ids.has(id)) err('DUPLICATE_ID', `id "${id}" used twice`, id);
    ids.add(id);
  };

  for (const ev of batch.events) {
    seenId(ev.id);
    checkProvenance(ev.provenance, ev.id);
    checkEvent(ev);
  }

  for (const lot of batch.realisedLots) {
    seenId(lot.id);
    checkProvenance(lot.provenance, lot.id);
    needInstrument(lot.instrumentId, lot.id);
    checkPositiveQty(lot.quantity, lot.id);
    checkDate(lot.buyDate, 'buyDate', lot.id);
    checkDate(lot.sellDate, 'sellDate', lot.id);
    checkNonNegMoney(lot.buyValue, 'buyValue', lot.id);
    checkNonNegMoney(lot.sellValue, 'sellValue', lot.id);
    if (lot.fmv2018 !== undefined) checkNonNegMoney(lot.fmv2018, 'fmv2018', lot.id);
    if (lot.charges) checkCharges(lot.charges, lot.id);
  }

  for (const h of batch.holdings) {
    seenId(h.id);
    checkProvenance(h.provenance, h.id);
    needInstrument(h.instrumentId, h.id);
    checkDate(h.asOf, 'asOf', h.id);
    if (!Number.isSafeInteger(h.quantity) || h.quantity < 0) err('BAD_QUANTITY', 'holding quantity must be a non-negative integer (micro-units)', h.id);
    if (h.lots) {
      let sum = 0;
      for (const l of h.lots) {
        checkPositiveQty(l.quantity, h.id);
        checkDate(l.acquisitionDate, 'lots.acquisitionDate', h.id);
        checkNonNegMoney(l.cost, 'lots.cost', h.id);
        sum += l.quantity;
      }
      if (sum !== h.quantity) err('LOTS_DONT_SUM', `lots sum to ${sum} micro-units but quantity is ${h.quantity}`, h.id);
    }
  }

  // --- privacy: no PAN-shaped strings anywhere in the batch
  const json = JSON.stringify(batch);
  const pan = PAN_RE.exec(json);
  if (pan) err('PERSONAL_DATA_PAN', `batch contains a PAN-shaped value "${pan[0].slice(0, 3)}…" — remove personal identifiers`);

  return issues;

  // ---------------------------------------------------------------- helpers
  function checkEvent(ev: ModelEvent) {
    switch (ev.type) {
      case 'TRADE': {
        needInstrument(ev.instrumentId, ev.id);
        checkDate(ev.tradeDate, 'tradeDate', ev.id);
        if (ev.settlementDate !== undefined) {
          checkDate(ev.settlementDate, 'settlementDate', ev.id);
          if (ev.settlementDate < ev.tradeDate) err('SETTLES_BEFORE_TRADE', 'settlementDate is before tradeDate', ev.id);
        }
        checkPositiveQty(ev.quantity, ev.id);
        checkNonNegMoney(ev.grossValue, 'grossValue', ev.id);
        checkCharges(ev.charges, ev.id);
        if (!DECIMAL_RE.test(ev.price)) err('BAD_PRICE', `price must be a decimal string, got "${ev.price}"`, ev.id);
        else reconcileGross(ev.quantity, ev.price, ev.grossValue, ev.id);
        const ins = instruments.get(ev.instrumentId);
        if (ins && ins.currency !== ev.currency) err('CURRENCY_MISMATCH', `trade currency ${ev.currency} ≠ instrument currency ${ins.currency}`, ev.id);
        if (ev.currency !== 'INR' && !ev.fx) warn('MISSING_FX', 'non-INR trade without an FX rate; INR values cannot be computed', ev.id);
        if (ev.fx) {
          checkDate(ev.fx.date, 'fx.date', ev.id);
          if (!DECIMAL_RE.test(ev.fx.rate) || Number(ev.fx.rate) <= 0) err('BAD_FX', `fx.rate must be a positive decimal string`, ev.id);
        }
        break;
      }
      case 'DERIVATIVE_SETTLEMENT': {
        needInstrument(ev.instrumentId, ev.id);
        const ins = instruments.get(ev.instrumentId);
        if (ins && !ins.derivative) err('NOT_A_DERIVATIVE', 'settlement event on a non-derivative instrument', ev.id);
        checkDate(ev.date, 'date', ev.id);
        checkPositiveQty(ev.quantity, ev.id);
        checkNonNegMoney(ev.settlementPrice, 'settlementPrice', ev.id);
        checkCharges(ev.charges, ev.id);
        if (ev.kind === 'EXPIRED_WORTHLESS' && ev.settlementPrice !== 0) err('WORTHLESS_WITH_PRICE', 'EXPIRED_WORTHLESS must have settlementPrice 0', ev.id);
        break;
      }
      case 'CORPORATE_ACTION':
        checkCorporateAction(ev);
        break;
      case 'INCOME': {
        needInstrument(ev.instrumentId, ev.id);
        checkDate(ev.date, 'date', ev.id);
        if (ev.recordDate !== undefined) checkDate(ev.recordDate, 'recordDate', ev.id);
        checkNonNegMoney(ev.gross, 'gross', ev.id);
        if (ev.taxWithheld !== undefined) {
          checkNonNegMoney(ev.taxWithheld, 'taxWithheld', ev.id);
          if (ev.taxWithheld > ev.gross) err('TAX_EXCEEDS_GROSS', 'taxWithheld is more than gross', ev.id);
        }
        if (ev.reinvestedQuantity !== undefined) checkPositiveQty(ev.reinvestedQuantity, ev.id);
        break;
      }
      case 'TRANSFER': {
        needInstrument(ev.instrumentId, ev.id);
        checkDate(ev.date, 'date', ev.id);
        checkPositiveQty(ev.quantity, ev.id);
        if (ev.costOfAcquisition !== undefined) checkNonNegMoney(ev.costOfAcquisition, 'costOfAcquisition', ev.id);
        if (ev.acquisitionDate !== undefined) {
          checkDate(ev.acquisitionDate, 'acquisitionDate', ev.id);
          if (ev.acquisitionDate > ev.date) err('ACQUIRED_AFTER_TRANSFER', 'acquisitionDate is after the transfer date', ev.id);
        }
        if (ev.direction === 'IN' && ev.reason !== 'OWN_ACCOUNT' && ev.costOfAcquisition === undefined) {
          warn('MISSING_COST', 'incoming units without a cost of acquisition; gains on sale will need manual input', ev.id);
        }
        break;
      }
      default: {
        const never: never = ev;
        err('UNKNOWN_EVENT', `unknown event type ${(never as { type: string }).type}`);
      }
    }
  }

  function checkCorporateAction(ev: CorporateActionEvent) {
    needInstrument(ev.instrumentId, ev.id);
    needInstrument(ev.toInstrumentId, ev.id, 'toInstrumentId');
    checkDate(ev.date, 'date', ev.id);
    const needsRatio = ['BONUS', 'SPLIT', 'CONSOLIDATION', 'MERGER', 'DEMERGER', 'RIGHTS'];
    const needsTarget = ['MERGER', 'DEMERGER', 'ISIN_CHANGE'];
    if (needsRatio.includes(ev.kind)) {
      if (!ev.ratio) err('CA_MISSING_RATIO', `${ev.kind} needs a ratio`, ev.id);
      else if (!(ev.ratio.new > 0 && ev.ratio.old > 0 && Number.isInteger(ev.ratio.new) && Number.isInteger(ev.ratio.old))) {
        err('CA_BAD_RATIO', 'ratio parts must be positive integers', ev.id);
      }
    }
    if (needsTarget.includes(ev.kind) && !ev.toInstrumentId) err('CA_MISSING_TARGET', `${ev.kind} needs toInstrumentId`, ev.id);
    if (ev.kind === 'SPLIT' && ev.ratio && ev.ratio.new <= ev.ratio.old) err('CA_SPLIT_RATIO', 'a split must increase quantity (use CONSOLIDATION otherwise)', ev.id);
    if (ev.kind === 'CONSOLIDATION' && ev.ratio && ev.ratio.new >= ev.ratio.old) err('CA_CONSOLIDATION_RATIO', 'a consolidation must decrease quantity', ev.id);
    if (ev.kind === 'DEMERGER') {
      const f = ev.costApportionment;
      if (f === undefined || !DECIMAL_RE.test(f) || Number(f) <= 0 || Number(f) >= 1) {
        err('CA_DEMERGER_APPORTIONMENT', 'DEMERGER needs costApportionment as a decimal string strictly between 0 and 1', ev.id);
      }
    }
    if (ev.kind === 'BUYBACK') {
      if (ev.quantity === undefined || ev.price === undefined) err('CA_BUYBACK_INCOMPLETE', 'BUYBACK needs quantity and price', ev.id);
      else checkPositiveQty(ev.quantity, ev.id);
    }
    if (ev.kind === 'RIGHTS' && ev.rightsPrice === undefined) err('CA_RIGHTS_PRICE', 'RIGHTS needs rightsPrice', ev.id);
    if (ev.cashInLieu !== undefined) checkNonNegMoney(ev.cashInLieu, 'cashInLieu', ev.id);
  }

  function checkProvenance(p: Provenance, ref: string) {
    if (!p || !p.parser) err('MISSING_PROVENANCE', 'record has no provenance.parser', ref);
    if (!/^[0-9a-f]{64}$/.test(p?.fileSha256 ?? '')) err('BAD_PROVENANCE_HASH', 'provenance.fileSha256 must be 64 lowercase hex chars', ref);
    if (!p?.rows?.length || p.rows.some((r) => !Number.isInteger(r) || r < 1)) err('BAD_PROVENANCE_ROWS', 'provenance.rows must be 1-based row numbers', ref);
  }

  function checkDate(d: string, field: string, ref: string) {
    if (!ISO_DATE_RE.test(d) || Number.isNaN(Date.parse(`${d}T00:00:00Z`))) {
      err('BAD_DATE', `${field} is not YYYY-MM-DD: "${d}"`, ref);
      return;
    }
    const [y, m, day] = d.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, day));
    if (dt.getUTCDate() !== day) err('BAD_DATE', `${field} is not a real date: "${d}"`, ref);
  }

  function checkPositiveQty(q: number, ref: string) {
    if (!Number.isSafeInteger(q) || q <= 0) err('BAD_QUANTITY', `quantity must be a positive integer in micro-units, got ${q}`, ref);
  }

  function checkNonNegMoney(v: number, field: string, ref: string) {
    if (!Number.isSafeInteger(v)) err('BAD_MONEY', `${field} must be an integer in paise, got ${v}`, ref);
    else if (v < 0) err('NEGATIVE_MONEY', `${field} must not be negative`, ref);
  }

  function checkCharges(c: Charges, ref: string) {
    for (const [k, v] of Object.entries(c)) if (v !== undefined) checkNonNegMoney(v, `charges.${k}`, ref);
  }

  /** grossValue should equal quantity × price within half a paisa per unit of rounding, or 1 rupee, whichever is larger. */
  function reconcileGross(qtyMicro: number, price: string, gross: number, ref: string) {
    const expected = (qtyMicro / MICRO_PER_UNIT) * Number(price) * 100;
    const qtyUnits = qtyMicro / MICRO_PER_UNIT;
    const tolerance = Math.max(100, Math.ceil(qtyUnits * 0.5));
    if (Math.abs(expected - gross) > tolerance) {
      warn('GROSS_MISMATCH', `grossValue ${gross} paise differs from quantity × price ≈ ${Math.round(expected)} paise`, ref);
    }
  }
}

export function hasErrors(issues: ValidationIssue[]): boolean {
  return issues.some((i) => i.severity === 'error');
}
