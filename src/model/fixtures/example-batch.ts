/**
 * A small, fully synthetic batch covering each record type. No real person,
 * account or statement is behind any of it: owner/account IDs are opaque,
 * hashes are made up, and quantities/prices are illustrative.
 * Infosys and Reliance ISINs are public security identifiers; the mutual
 * fund ISIN INF999Z01AB9 is fictional (valid check digit, no such scheme).
 */
import { instrumentKey } from '../instrument.js';
import type { AccountId, ImportBatch, Instrument, OwnerId, Provenance } from '../types.js';
import { MODEL_SCHEMA_VERSION } from '../types.js';
import { isoDate, paise, rupees, units } from '../units.js';

const OWNER = 'owner-self' as OwnerId;
const ZERODHA = 'acct-broker-1' as AccountId;
const CAMS = 'acct-rta-1' as AccountId;
const FILE = '0'.repeat(63) + '1';

const src = (parser: string, ...rows: number[]): Provenance => ({ parser, fileSha256: FILE, rows });

const infy = instrumentKey({ isin: 'INE009A01021' });
const ril = instrumentKey({ isin: 'INE002A01018' });
const mf = instrumentKey({ isin: 'INF999Z01AB9' });
const niftyOpt = instrumentKey({
  exchange: 'NSE',
  derivative: { underlying: 'NIFTY', expiry: isoDate('2026-01-27'), optionType: 'CE', strike: rupees('24000') },
});

export const instruments: Instrument[] = [
  { id: infy, assetClass: 'EQUITY_SHARE', segment: 'EQUITY', isin: 'INE009A01021', symbol: 'INFY', exchange: 'NSE', name: 'Infosys Ltd', listed: true, currency: 'INR' },
  { id: ril, assetClass: 'EQUITY_SHARE', segment: 'EQUITY', isin: 'INE002A01018', symbol: 'RELIANCE', exchange: 'NSE', name: 'Reliance Industries Ltd', listed: true, currency: 'INR' },
  { id: mf, assetClass: 'MF_EQUITY_ORIENTED', segment: 'NONE', isin: 'INF999Z01AB9', name: 'Example Flexi Cap Fund - Direct Growth (fictional)', currency: 'INR' },
  {
    id: niftyOpt, assetClass: 'OPTION', segment: 'EQUITY', symbol: 'NIFTY26JAN24000CE', exchange: 'NSE', name: 'NIFTY 27-Jan-2026 24000 CE', listed: true, currency: 'INR',
    derivative: { underlying: 'NIFTY', expiry: isoDate('2026-01-27'), optionType: 'CE', strike: rupees('24000'), lotSize: units(75) },
  },
];

export const exampleBatch: ImportBatch = {
  schemaVersion: MODEL_SCHEMA_VERSION,
  parser: 'example@1',
  fileSha256: FILE,
  instruments,
  events: [
    {
      id: 'ex-t1', type: 'TRADE', ownerId: OWNER, accountId: ZERODHA, provenance: src('zerodha-tradebook@1', 2),
      instrumentId: infy, side: 'BUY', tradeDate: isoDate('2024-05-10'), settlementDate: isoDate('2024-05-13'),
      quantity: units(10), price: '1432.50', grossValue: rupees('14325.00'),
      charges: { stt: rupees('14.33'), exchange: rupees('0.43'), stampDuty: rupees('2.15'), gst: rupees('0.08'), sebi: rupees('0.01') },
      product: 'DELIVERY', currency: 'INR', orderId: 'ORD-0001', tradeId: 'TRD-0001',
    },
    {
      id: 'ex-ca1', type: 'CORPORATE_ACTION', ownerId: OWNER, accountId: ZERODHA, provenance: src('manual@1', 1),
      kind: 'BONUS', instrumentId: ril, date: isoDate('2024-10-28'), ratio: { new: 1, old: 1 },
    },
    {
      id: 'ex-t2', type: 'TRADE', ownerId: OWNER, accountId: ZERODHA, provenance: src('zerodha-tradebook@1', 9),
      instrumentId: infy, side: 'SELL', tradeDate: isoDate('2026-06-15'), settlementDate: isoDate('2026-06-16'),
      quantity: units(4), price: '1610.00', grossValue: rupees('6440.00'),
      charges: { stt: rupees('6.44'), exchange: rupees('0.19'), gst: rupees('0.04'), dpCharges: rupees('15.34') },
      product: 'DELIVERY', currency: 'INR',
    },
    {
      id: 'ex-t3', type: 'TRADE', ownerId: OWNER, accountId: ZERODHA, provenance: src('zerodha-tradebook@1', 12),
      instrumentId: niftyOpt, side: 'BUY', tradeDate: isoDate('2026-01-20'),
      quantity: units(75), price: '42.15', grossValue: rupees('3161.25'),
      charges: { brokerage: rupees('20.00'), exchange: rupees('1.12'), gst: rupees('3.80'), stampDuty: rupees('0.09') },
      product: 'CARRYFORWARD', currency: 'INR',
    },
    {
      id: 'ex-ds1', type: 'DERIVATIVE_SETTLEMENT', ownerId: OWNER, accountId: ZERODHA, provenance: src('zerodha-tradebook@1', 13),
      instrumentId: niftyOpt, kind: 'EXPIRED_WORTHLESS', date: isoDate('2026-01-27'), quantity: units(75),
      position: 'LONG', settlementPrice: paise(0), charges: {},
    },
    {
      id: 'ex-i1', type: 'INCOME', ownerId: OWNER, accountId: ZERODHA, provenance: src('manual@1', 2),
      kind: 'DIVIDEND', instrumentId: infy, date: isoDate('2026-06-30'), recordDate: isoDate('2026-05-30'),
      gross: rupees('220.00'), taxWithheld: paise(0), currency: 'INR',
    },
    {
      id: 'ex-t4', type: 'TRADE', ownerId: OWNER, accountId: CAMS, provenance: src('cams-cas@1', 40),
      instrumentId: mf, side: 'BUY', tradeDate: isoDate('2026-04-07'),
      quantity: units('123.449'), price: '40.5005', grossValue: rupees('4999.75'),
      charges: { stampDuty: rupees('0.25') }, product: 'DELIVERY', currency: 'INR',
    },
  ],
  realisedLots: [
    {
      id: 'ex-r1', ownerId: OWNER, accountId: ZERODHA, instrumentId: infy, provenance: src('zerodha-taxpnl@1', 7),
      quantity: units(4), buyDate: isoDate('2024-05-10'), sellDate: isoDate('2026-06-15'),
      buyValue: rupees('5730.00'), sellValue: rupees('6440.00'), sourceCategory: 'Long Term',
    },
  ],
  holdings: [
    {
      id: 'ex-h1', ownerId: OWNER, accountId: ZERODHA, instrumentId: infy, provenance: src('zerodha-holdings@1', 3),
      asOf: isoDate('2026-06-30'), quantity: units(6),
      lots: [{ quantity: units(6), acquisitionDate: isoDate('2024-05-10'), cost: rupees('8595.00') }],
    },
  ],
  warnings: [],
};
