import { describe, expect, it } from 'vitest';
import { exampleBatch } from './fixtures/example-batch.js';
import {
  financialYearOf,
  formatRupees,
  hasErrors,
  instrumentKey,
  isValidIsin,
  isoDate,
  rupees,
  units,
  validateBatch,
  type ImportBatch,
  type TradeEvent,
} from './index.js';

const clone = (b: ImportBatch): ImportBatch => structuredClone(b);
const codes = (b: ImportBatch) => validateBatch(b).map((i) => i.code);

describe('units', () => {
  it('parses rupees exactly, including Indian grouping and rounding', () => {
    expect(rupees('1,23,456.78')).toBe(12345678);
    expect(rupees('0.105')).toBe(11); // half away from zero
    expect(rupees('-0.105')).toBe(-11);
    expect(rupees(0.1 + 0.2)).toBe(30);
    expect(rupees('-0.001')).toBe(0);
  });

  it('parses quantities to micro-units', () => {
    expect(units('123.456')).toBe(123_456_000);
    expect(units(75)).toBe(75_000_000);
    expect(units('0.0000005')).toBe(1);
  });

  it('rejects garbage', () => {
    expect(() => rupees('12a')).toThrow();
    expect(() => rupees('1e5')).toThrow();
    expect(() => isoDate('2026-02-30')).toThrow();
    expect(() => isoDate('15/06/2026')).toThrow();
  });

  it('formats paise', () => {
    expect(formatRupees(rupees('1234.5'))).toBe('1234.50');
    expect(formatRupees(rupees('-0.07'))).toBe('-0.07');
  });

  it('finds the financial / tax year', () => {
    expect(financialYearOf(isoDate('2026-03-31'))).toBe('2025-26');
    expect(financialYearOf(isoDate('2026-04-01'))).toBe('2026-27');
    expect(financialYearOf(isoDate('2099-12-31'))).toBe('2099-00');
  });
});

describe('instrument keys', () => {
  it('validates ISIN check digits', () => {
    expect(isValidIsin('INE009A01021')).toBe(true);
    expect(isValidIsin('INE002A01018')).toBe(true);
    expect(isValidIsin('US0378331005')).toBe(true);
    expect(isValidIsin('INE009A01022')).toBe(false);
    expect(isValidIsin('ine009a01021')).toBe(false);
  });

  it('builds stable keys', () => {
    expect(instrumentKey({ isin: 'ine009a01021', symbol: 'INFY' })).toBe('ISIN:INE009A01021');
    expect(instrumentKey({ exchange: 'nse', derivative: { underlying: 'nifty', expiry: isoDate('2026-01-27') } })).toBe(
      'FUT:NSE:NIFTY:2026-01-27',
    );
    expect(
      instrumentKey({ exchange: 'NSE', derivative: { underlying: 'NIFTY', expiry: isoDate('2026-01-27'), optionType: 'PE', strike: rupees(23500) } }),
    ).toBe('OPT:NSE:NIFTY:2026-01-27:PE:2350000');
    expect(instrumentKey({ vdaCode: 'btc' })).toBe('VDA:BTC');
    expect(instrumentKey({ exchange: 'NASDAQ', symbol: 'aapl' })).toBe('SYM:NASDAQ:AAPL');
    expect(() => instrumentKey({ symbol: 'X' })).toThrow();
  });
});

describe('validateBatch', () => {
  it('accepts the example batch with no issues', () => {
    expect(validateBatch(exampleBatch)).toEqual([]);
  });

  it('catches unknown instruments and duplicate ids', () => {
    const b = clone(exampleBatch);
    (b.events[0] as TradeEvent).instrumentId = 'ISIN:INE000000000' as TradeEvent['instrumentId'];
    b.events[1].id = b.events[0].id;
    expect(codes(b)).toEqual(expect.arrayContaining(['UNKNOWN_INSTRUMENT', 'DUPLICATE_ID']));
  });

  it('rejects floats, negatives and bad dates', () => {
    const b = clone(exampleBatch);
    const t = b.events[0] as TradeEvent;
    (t as { grossValue: number }).grossValue = 14325.5;
    (t.charges as { stt: number }).stt = -1;
    (t as { tradeDate: string }).tradeDate = '2024-13-01';
    expect(codes(b)).toEqual(expect.arrayContaining(['BAD_MONEY', 'NEGATIVE_MONEY', 'BAD_DATE']));
    expect(hasErrors(validateBatch(b))).toBe(true);
  });

  it('warns (not errors) when gross value does not match quantity × price', () => {
    const b = clone(exampleBatch);
    (b.events[0] as { grossValue: number }).grossValue = rupees('15000');
    const issues = validateBatch(b);
    expect(issues.map((i) => i.code)).toEqual(['GROSS_MISMATCH']);
    expect(hasErrors(issues)).toBe(false);
  });

  it('tolerates MF rounding (4-decimal NAV × 3-decimal units)', () => {
    // 123.449 units × NAV 40.5005 = 4999.7462…; the statement shows 4999.75.
    expect(validateBatch(exampleBatch).filter((i) => i.ref === 'ex-t4')).toEqual([]);
  });

  it('requires corporate-action fields by kind', () => {
    const b = clone(exampleBatch);
    b.events.push(
      { ...b.events[1], id: 'ca-split', kind: 'SPLIT', ratio: { new: 1, old: 2 } } as ImportBatch['events'][number],
      { ...b.events[1], id: 'ca-merger', kind: 'MERGER', ratio: { new: 1, old: 1 } } as ImportBatch['events'][number],
      { ...b.events[1], id: 'ca-demerger', kind: 'DEMERGER', toInstrumentId: exampleBatch.instruments[0].id, costApportionment: '1.2' } as ImportBatch['events'][number],
      { ...b.events[1], id: 'ca-buyback', kind: 'BUYBACK', ratio: undefined } as ImportBatch['events'][number],
    );
    expect(codes(b)).toEqual(
      expect.arrayContaining(['CA_SPLIT_RATIO', 'CA_MISSING_TARGET', 'CA_DEMERGER_APPORTIONMENT', 'CA_BUYBACK_INCOMPLETE']),
    );
  });

  it('checks option specs and worthless expiry', () => {
    const b = clone(exampleBatch);
    const opt = b.instruments.find((i) => i.assetClass === 'OPTION')!;
    delete opt.derivative!.strike;
    const ds = b.events.find((e) => e.type === 'DERIVATIVE_SETTLEMENT')!;
    (ds as { settlementPrice: number }).settlementPrice = 100;
    expect(codes(b)).toEqual(expect.arrayContaining(['OPTION_INCOMPLETE', 'WORTHLESS_WITH_PRICE']));
  });

  it('requires holdings lots to add up', () => {
    const b = clone(exampleBatch);
    b.holdings[0].quantity = units(7);
    expect(codes(b)).toContain('LOTS_DONT_SUM');
  });

  it('blocks PAN-shaped values anywhere in a batch', () => {
    const b = clone(exampleBatch);
    b.events[0].note = 'client ABCPE1234F';
    const issues = validateBatch(b);
    expect(issues.map((i) => i.code)).toContain('PERSONAL_DATA_PAN');
    // the message must not echo the full PAN back
    expect(JSON.stringify(issues)).not.toContain('ABCPE1234F');
  });

  it('flags non-INR trades without FX', () => {
    const b = clone(exampleBatch);
    b.instruments.push({ id: instrumentKey({ isin: 'US0378331005' }), assetClass: 'EQUITY_SHARE', segment: 'EQUITY', isin: 'US0378331005', name: 'Apple Inc', currency: 'USD', listed: true });
    b.events.push({
      ...(b.events[0] as TradeEvent), id: 'us-1', instrumentId: instrumentKey({ isin: 'US0378331005' }),
      currency: 'USD', price: '190.00', quantity: units('0.5'), grossValue: rupees('95.00'), charges: {},
    });
    expect(codes(b)).toEqual(['MISSING_FX']);
  });
});

describe('samples/model/example-batch.json', () => {
  it('matches the typed fixture (run `npm run samples` after changing it)', async () => {
    const { readFileSync } = await import('node:fs');
    const json = JSON.parse(readFileSync(new URL('../../samples/model/example-batch.json', import.meta.url), 'utf8'));
    expect(json).toEqual(JSON.parse(JSON.stringify(exampleBatch)));
    expect(validateBatch(json)).toEqual([]);
  });
});
