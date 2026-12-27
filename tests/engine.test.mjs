import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createDefaultMonthConfig } from '../src/default-config.js';
import { calculateMonthEstimate, validateConfig } from '../src/engine.js';
import { extractSheetBundle } from '../src/sheets-adapter.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test('Store tier switching recalculates ALL valid transactions in the active month', () => {
  const config = createDefaultMonthConfig({
    monthKey: '2026-12',
    storeTarget: 100_000_000,
    teamMembers: [{ id: 's1', name: 'Ayu Andira', position: 'Senior ERO', active: true }]
  });

  // Set clear known rates for iPhone Reguler across tiers
  const iphone = config.products.find((p) => p.id === 'prod_iphone');
  iphone.rates.reguler = {
    tier_1: 0.5, // < 80%
    tier_2: 1.0, // 80 - 89.99%
    tier_3: 1.5, // 90 - 99.99%
    tier_4: 2.0, // 100 - 109.99%
    tier_5: 2.5  // >= 110%
  };

  // Scenario A: 50M / 100M = 50% -> tier_1 (0.5%) -> 250,000
  const tx1 = {
    id: 'tx_1',
    date: '2026-12-05',
    staffName: 'Ayu Andira',
    productName: 'iPhone 16 Pro',
    category: 'iPhone',
    productId: 'prod_iphone',
    salesTypeId: 'reguler',
    quantity: 2,
    amount: 50_000_000,
    status: 'valid'
  };

  const resA = calculateMonthEstimate({ monthKey: '2026-12', transactions: [tx1], config });
  assert.equal(resA.summary.achievementPct, 50);
  assert.equal(resA.summary.activeTier.id, 'tier_1');
  assert.equal(resA.summary.totalEstimatedIncentive, 250_000);

  // Scenario B: Adding another 55M pushes store to 105M / 100M = 105% -> tier_4 (2.0%)
  // BOTH tx1 and tx2 must use tier_4 (2.0%) -> 105M * 2% = 2,100,000
  const tx2 = {
    ...tx1,
    id: 'tx_2',
    date: '2026-12-20',
    amount: 55_000_000
  };
  const resB = calculateMonthEstimate({ monthKey: '2026-12', transactions: [tx1, tx2], config });
  assert.equal(resB.summary.achievementPct, 105);
  assert.equal(resB.summary.activeTier.id, 'tier_4');
  assert.equal(resB.summary.totalEstimatedIncentive, 2_100_000);
  assert.equal(resB.transactions[0].trace.appliedRate, 2.0);
  assert.equal(resB.transactions[1].trace.appliedRate, 2.0);
});

test('Same product supports different rates per sales type and both revenue & unit bases', () => {
  const config = createDefaultMonthConfig({
    monthKey: '2026-12',
    storeTarget: 100_000_000,
    teamMembers: [{ id: 's1', name: 'Romin', position: 'Senior ERO', active: true }]
  });

  const iphone = config.products.find((p) => p.id === 'prod_iphone');
  iphone.rates.reguler.tier_4 = 1.0;
  iphone.rates.financing.tier_4 = 1.5;

  const boltech = config.products.find((p) => p.id === 'prod_boltech');
  boltech.basis = 'unit';
  boltech.rates.reguler.tier_4 = 30_000;

  const txs = [
    {
      id: 't1', date: '2026-12-02', staffName: 'Romin', productName: 'iPhone 16',
      category: 'iPhone', productId: 'prod_iphone', salesTypeId: 'reguler',
      quantity: 2, amount: 50_000_000, status: 'valid'
    },
    {
      id: 't2', date: '2026-12-03', staffName: 'Romin', productName: 'iPhone 16',
      category: 'iPhone', productId: 'prod_iphone', salesTypeId: 'financing',
      quantity: 2, amount: 50_000_000, status: 'valid'
    },
    {
      id: 't3', date: '2026-12-04', staffName: 'Romin', productName: 'Tecprotec 12M',
      category: 'Boltech / Insurance', productId: 'prod_boltech', salesTypeId: 'reguler',
      quantity: 3, amount: 3_000_000, status: 'valid'
    }
  ];

  // Store total = 103M -> 103% -> tier_4
  // Expected: 50M*1% (500k) + 50M*1.5% (750k) + 3 units * 30k (90k) = 1,340,000
  const res = calculateMonthEstimate({ monthKey: '2026-12', transactions: txs, config });
  assert.equal(res.summary.activeTier.id, 'tier_4');
  assert.equal(res.summary.totalEstimatedIncentive, 1_340_000);
});

test('Month isolation, cancellation exclusion, and deduplication work strictly', () => {
  const config = createDefaultMonthConfig({
    monthKey: '2026-12',
    storeTarget: 100_000_000
  });
  const iphone = config.products.find((p) => p.id === 'prod_iphone');
  iphone.rates.reguler.tier_1 = 1.0;

  const txs = [
    // Valid December tx
    { id: 'tx_dec', date: '2026-12-10', staffName: 'Ayu Andira', productName: 'iPhone', category: 'iPhone', productId: 'prod_iphone', salesTypeId: 'reguler', quantity: 1, amount: 20_000_000, status: 'valid' },
    // Exact duplicate ID (must be ignored)
    { id: 'tx_dec', date: '2026-12-10', staffName: 'Ayu Andira', productName: 'iPhone', category: 'iPhone', productId: 'prod_iphone', salesTypeId: 'reguler', quantity: 1, amount: 20_000_000, status: 'valid' },
    // Cancelled tx (must be excluded)
    { id: 'tx_cancel', date: '2026-12-11', staffName: 'Ayu Andira', productName: 'iPhone', category: 'iPhone', productId: 'prod_iphone', salesTypeId: 'reguler', quantity: 1, amount: 20_000_000, status: 'cancelled' },
    // Deleted tx (must be excluded)
    { id: 'tx_del', date: '2026-12-12', staffName: 'Ayu Andira', productName: 'iPhone', category: 'iPhone', productId: 'prod_iphone', salesTypeId: 'reguler', quantity: 1, amount: 20_000_000, status: 'valid', deleted: true },
    // Return negative qty (must be excluded)
    { id: 'tx_ret', date: '2026-12-13', staffName: 'Ayu Andira', productName: 'iPhone', category: 'iPhone', productId: 'prod_iphone', salesTypeId: 'reguler', quantity: -1, amount: -20_000_000, status: 'valid' },
    // Previous month tx (must NOT affect December)
    { id: 'tx_nov', date: '2026-11-28', staffName: 'Ayu Andira', productName: 'iPhone', category: 'iPhone', productId: 'prod_iphone', salesTypeId: 'reguler', quantity: 5, amount: 90_000_000, status: 'valid' }
  ];

  const res = calculateMonthEstimate({ monthKey: '2026-12', transactions: txs, config });
  assert.equal(res.summary.validTransactionCount, 1);
  assert.equal(res.summary.excludedTransactionCount, 3);
  assert.equal(res.summary.duplicateCount, 1);
  assert.equal(res.summary.totalSales, 20_000_000);
  assert.equal(res.summary.totalEstimatedIncentive, 200_000);
});

test('Config validation detects invalid store target and tier gaps/overlaps', () => {
  const config = createDefaultMonthConfig({ monthKey: '2026-12' });
  config.storeTarget = 0;
  config.tiers[0].maxPct = 75; // creates gap with tier 2 starting at 80
  const check = validateConfig(config);
  assert.equal(check.valid, false);
  assert.ok(check.errors.some((e) => e.includes('Target penjualan toko')));
  assert.ok(check.errors.some((e) => e.includes('celah rentang')));
});

test('Real Dashboard 2 sheets.json parses and computes December 2026 accurately', () => {
  const raw = fs.readFileSync(path.join(__dirname, '..', 'data', 'sheets.json'), 'utf8');
  const bundle = extractSheetBundle(JSON.parse(raw));

  assert.equal(bundle.staff.length, 5);
  assert.equal(bundle.storeTarget, 10_403_947_000);
  assert.ok(bundle.availableMonths.includes('2026-12'));
  assert.ok(bundle.transactions.length > 5000);

  const config = createDefaultMonthConfig({
    monthKey: '2026-12',
    storeTarget: bundle.storeTarget,
    teamMembers: bundle.staff
  });

  const est = calculateMonthEstimate({
    monthKey: '2026-12',
    transactions: bundle.transactions,
    config
  });

  assert.equal(est.validation.valid, true);
  assert.ok(est.summary.validTransactionCount > 700);
  assert.ok(est.summary.totalSales > 6_000_000_000);
  assert.ok(est.summary.totalEstimatedIncentive > 0);
  assert.equal(est.summary.unconfiguredTxCount, 0);
  assert.ok(est.teamSummary.length >= 5);
  assert.equal(est.dailySeries.length, 31);
});
