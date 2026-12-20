import type { DerivativeSpec, InstrumentId } from './types.js';

/**
 * Deterministic instrument IDs, so the same security from two brokers (or
 * two imports) resolves to one instrument.
 *
 *   ISIN:INE009A01021                      securities with an ISIN
 *   FUT:NSE:NIFTY:2026-01-27               futures
 *   OPT:NSE:NIFTY:2026-01-27:CE:2400000    options (strike in paise)
 *   VDA:BTC                                virtual digital assets
 *   SYM:NASDAQ:AAPL                        anything else, by exchange + symbol
 */
export function instrumentKey(input: {
  isin?: string;
  exchange?: string;
  symbol?: string;
  derivative?: DerivativeSpec;
  vdaCode?: string;
}): InstrumentId {
  const { isin, exchange, symbol, derivative, vdaCode } = input;
  if (derivative) {
    const ex = (exchange ?? 'UNKNOWN').toUpperCase();
    const u = derivative.underlying.toUpperCase();
    if (derivative.optionType) {
      if (derivative.strike === undefined) throw new Error('option needs a strike');
      return `OPT:${ex}:${u}:${derivative.expiry}:${derivative.optionType}:${derivative.strike}` as InstrumentId;
    }
    return `FUT:${ex}:${u}:${derivative.expiry}` as InstrumentId;
  }
  if (isin) return `ISIN:${isin.toUpperCase()}` as InstrumentId;
  if (vdaCode) return `VDA:${vdaCode.toUpperCase()}` as InstrumentId;
  if (exchange && symbol) return `SYM:${exchange.toUpperCase()}:${symbol.toUpperCase()}` as InstrumentId;
  throw new Error('instrumentKey: need an ISIN, a derivative spec, a VDA code, or exchange + symbol');
}

/** ISIN format and check digit (ISO 6166, Luhn over letters expanded to numbers). */
export function isValidIsin(isin: string): boolean {
  if (!/^[A-Z]{2}[A-Z0-9]{9}\d$/.test(isin)) return false;
  const digits = isin
    .slice(0, 11)
    .split('')
    .map((c) => (c >= 'A' && c <= 'Z' ? String(c.charCodeAt(0) - 55) : c))
    .join('');
  let sum = 0;
  let double = true; // rightmost digit of the payload is doubled
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = Number(digits[i]);
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    double = !double;
  }
  return (10 - (sum % 10)) % 10 === Number(isin[11]);
}
