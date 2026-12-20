/**
 * Exact numeric units for the common model.
 *
 * Floating-point rupees drift (0.1 + 0.2 !== 0.3), and a one-paisa error in a
 * scrip-wise Schedule 112A row is still an error. So the model never stores
 * floats for money or quantity:
 *
 *  - Paise:  integer number of paise (1 rupee = 100 paise).
 *  - Micro:  integer number of millionths of a unit. Covers MF units
 *            (CAS shows 3–4 decimals), fractional US shares and crypto
 *            up to 6 decimals. Shares and F&O quantities are whole numbers
 *            scaled by 1e6.
 *  - IsoDate: 'YYYY-MM-DD' in Indian Standard Time. Trade dates are calendar
 *            dates; we never store times for tax purposes.
 *
 * All values must be safe integers (|n| <= 2^53 - 1). In paise that is about
 * Rs 90 lakh crore, and in micro-units about 9 billion units — enough.
 */

export type Paise = number & { readonly __brand: 'Paise' };
export type Micro = number & { readonly __brand: 'Micro' };
export type IsoDate = string & { readonly __brand: 'IsoDate' };

export const MICRO_PER_UNIT = 1_000_000;

const DECIMAL_RE = /^-?\d+(\.\d+)?$/;
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Parse a decimal string into an integer scaled by 10^scale, exactly, rounding half away from zero. */
function parseScaled(input: string, scale: number, what: string): number {
  const s = input.trim().replace(/,/g, '');
  if (!DECIMAL_RE.test(s)) throw new RangeError(`${what}: not a decimal number: "${input}"`);
  const negative = s.startsWith('-');
  const [intPart, fracPart = ''] = (negative ? s.slice(1) : s).split('.');
  const padded = (fracPart + '0'.repeat(scale + 1)).slice(0, scale + 1);
  const kept = padded.slice(0, scale);
  const roundDigit = Number(padded[scale]);
  let n = BigInt(intPart + kept);
  if (roundDigit >= 5) n += 1n;
  const out = Number(negative ? -n : n);
  if (!Number.isSafeInteger(out)) throw new RangeError(`${what}: out of safe range: "${input}"`);
  return out === 0 ? 0 : out; // normalise -0
}

/** "1,234.565" -> 123457 paise. Accepts Indian digit grouping commas. */
export function rupees(value: string | number): Paise {
  return parseScaled(typeof value === 'number' ? numberToPlain(value) : value, 2, 'rupees') as Paise;
}

/** "12.3456" -> 12345600 micro-units. */
export function units(value: string | number): Micro {
  return parseScaled(typeof value === 'number' ? numberToPlain(value) : value, 6, 'units') as Micro;
}

export function paise(n: number): Paise {
  if (!Number.isSafeInteger(n)) throw new RangeError(`paise must be a safe integer, got ${n}`);
  return n as Paise;
}

export function micro(n: number): Micro {
  if (!Number.isSafeInteger(n)) throw new RangeError(`micro must be a safe integer, got ${n}`);
  return n as Micro;
}

export function isoDate(value: string): IsoDate {
  const m = ISO_DATE_RE.exec(value);
  if (!m) throw new RangeError(`not an ISO date (YYYY-MM-DD): "${value}"`);
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) {
    throw new RangeError(`not a real calendar date: "${value}"`);
  }
  return value as IsoDate;
}

/** Format paise as a plain rupee string with two decimals: 123457 -> "1234.57". */
export function formatRupees(p: Paise): string {
  const neg = p < 0;
  const abs = Math.abs(p);
  const s = `${Math.trunc(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
  return neg ? `-${s}` : s;
}

/**
 * Indian financial year (also the "tax year" under the Income-tax Act, 2025)
 * that contains a date: 2026-07-15 -> "2026-27"; 2027-03-31 -> "2026-27".
 */
export function financialYearOf(date: IsoDate): string {
  const y = Number(date.slice(0, 4));
  const mo = Number(date.slice(5, 7));
  const start = mo >= 4 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
}

function numberToPlain(n: number): string {
  if (!Number.isFinite(n)) throw new RangeError(`not a finite number: ${n}`);
  // Avoid exponent notation for small/large numbers.
  return n.toLocaleString('en-US', { useGrouping: false, maximumFractionDigits: 20 });
}
