import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createDefaultMonthConfig } from '../src/default-config.js';
import { calculateMonthEstimate, validateConfig } from '../src/engine.js';
import { extractSheetBundle } from '../src/sheets-adapter.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test('Core per-unit rates (iPhone 8rb, iPad 8rb, MacBook 25rb) and Aksesoris 1% revenue calculate accurately per staff', () => {
  const config = createDefaultMonthConfig({
    monthKey: '2026-12',
    storeTarget: 1_000_000_000,
    bolttechTarget: 100_000_000,
    teamMembers: [{ id: 's1', name: 'Ayu Andira', position: 'Senior ERO', active: true }]
  });

  const txs = [
    { id: 't1', date: '2026-12-02', staffName: 'Ayu Andira', productName: 'iPhone 16 Pro', category: 'iPhone', salesTypeId: 'reguler', quantity: 3, amount: 60_000_000, status: 'valid' },
    { id: 't2', date: '2026-12-03', staffName: 'Ayu Andira', productName: 'iPad Air M2', category: 'iPad', salesTypeId: 'reguler', quantity: 2, amount: 20_000_000, status: 'valid' },
    { id: 't3', date: '2026-12-04', staffName: 'Ayu Andira', productName: 'MacBook Air M3', category: 'MacBook', salesTypeId: 'reguler', quantity: 2, amount: 36_000_000, status: 'valid' },
    { id: 't4', date: '2026-12-05', staffName: 'Ayu Andira', productName: 'Apple Watch Series 10', category: 'Aksesoris', salesTypeId: 'reguler', quantity: 1, amount: 7_000_000, status: 'valid' },
    { id: 't5', date: '2026-12-05', staffName: 'Ayu Andira', productName: 'Adapter 20W', category: 'Aksesoris', salesTypeId: 'reguler', quantity: 2, amount: 1_000_000, status: 'valid' },
    // Operator product must be excluded (Rp 0)
    { id: 't6', date: '2026-12-06', staffName: 'Ayu Andira', productName: 'Telkomsel Halo', category: 'Lainnya (Non-Insentif)', salesTypeId: 'reguler', quantity: 1, amount: 500_000, status: 'valid' }
  ];

  const est = calculateMonthEstimate({ monthKey: '2026-12', transactions: txs, config });
  const ayu = est.teamSummary.find((m) => m.staffName === 'Ayu Andira');

  // iPhone: 3 * 8,000 = 24,000
  // iPad: 2 * 8,000 = 16,000
  // MacBook: 2 * 25,000 = 50,000 -> Core total = 90,000
  // Aksesoris (incl Watch): (7,000,000 + 1,000,000) * 1% = 80,000
  // Operator: 0
  // Total Ayu = 170,000
  assert.equal(ayu.coreIncentive, 90_000);
  assert.equal(ayu.aksesorisIncentive, 80_000);
  assert.equal(ayu.bolttechIncentive, 0);
  assert.equal(ayu.estimatedIncentive, 170_000);
  assert.equal(est.summary.nonEligibleTransactionCount, 1);
});

test('Bolttech uses Store Bolttech Achievement % tiers (1%, 3%, 5% at 112%, 8% at >=115%) for every staff', () => {
  const config = createDefaultMonthConfig({
    monthKey: '2026-12',
    storeTarget: 1_000_000_000,
    bolttechTarget: 100_000_000,
    teamMembers: [
      { id: 's1', name: 'Ayu Andira', position: 'Senior ERO', active: true },
      { id: 's2', name: 'Romin', position: 'Senior ERO', active: true }
    ]
  });

  // Case 1: Store Bolttech = 80M / 100M = 80% -> 0–89.9% => 1%
  const res1 = calculateMonthEstimate({
    monthKey: '2026-12',
    transactions: [
      { id: 'b1', date: '2026-12-01', staffName: 'Ayu Andira', productName: 'Tecprotec', category: 'Bolttech', salesTypeId: 'reguler', quantity: 10, amount: 50_000_000, status: 'valid' },
      { id: 'b2', date: '2026-12-02', staffName: 'Romin', productName: 'Tecprotec', category: 'Bolttech', salesTypeId: 'reguler', quantity: 6, amount: 30_000_000, status: 'valid' }
    ],
    config
  });
  assert.equal(res1.summary.bolttechAchievementPct, 80);
  assert.equal(res1.summary.activeBolttechRate, 1);
  assert.equal(res1.teamSummary.find((m) => m.staffName === 'Ayu Andira').bolttechIncentive, 500_000);
  assert.equal(res1.teamSummary.find((m) => m.staffName === 'Romin').bolttechIncentive, 300_000);

  // Case 2: Store Bolttech = 95M / 100M = 95% -> 90–99.9% => 3%
  const res2 = calculateMonthEstimate({
    monthKey: '2026-12',
    transactions: [
      { id: 'b1', date: '2026-12-01', staffName: 'Ayu Andira', productName: 'Tecprotec', category: 'Bolttech', salesTypeId: 'reguler', quantity: 10, amount: 95_000_000, status: 'valid' }
    ],
    config
  });
  assert.equal(res2.summary.activeBolttechRate, 3);
  assert.equal(res2.teamSummary.find((m) => m.staffName === 'Ayu Andira').bolttechIncentive, 2_850_000);

  // Case 3 (Exact user example): Store Bolttech = 112M / 100M = 112% -> 100–114.9% => 5%
  const res3 = calculateMonthEstimate({
    monthKey: '2026-12',
    transactions: [
      { id: 'b1', date: '2026-12-01', staffName: 'Ayu Andira', productName: 'Tecprotec', category: 'Bolttech', salesTypeId: 'reguler', quantity: 10, amount: 62_000_000, status: 'valid' },
      { id: 'b2', date: '2026-12-02', staffName: 'Romin', productName: 'Tecprotec', category: 'Bolttech', salesTypeId: 'reguler', quantity: 10, amount: 50_000_000, status: 'valid' }
    ],
    config
  });
  assert.ok(Math.abs(res3.summary.bolttechAchievementPct - 112) < 1e-9);
  assert.equal(res3.summary.activeBolttechRate, 5);
  assert.equal(res3.teamSummary.find((m) => m.staffName === 'Ayu Andira').bolttechIncentive, 3_100_000);
  assert.equal(res3.teamSummary.find((m) => m.staffName === 'Romin').bolttechIncentive, 2_500_000);

  // Case 4: Store Bolttech = 120M / 100M = 120% -> 115–999.9% => 8%
  const res4 = calculateMonthEstimate({
    monthKey: '2026-12',
    transactions: [
      { id: 'b1', date: '2026-12-01', staffName: 'Ayu Andira', productName: 'Tecprotec', category: 'Bolttech', salesTypeId: 'reguler', quantity: 10, amount: 120_000_000, status: 'valid' }
    ],
    config
  });
  assert.equal(res4.summary.activeBolttechRate, 8);
  assert.equal(res4.teamSummary.find((m) => m.staffName === 'Ayu Andira').bolttechIncentive, 9_600_000);
});

test('Month isolation, cancellation exclusion, and deduplication work strictly', () => {
  const config = createDefaultMonthConfig({ monthKey: '2026-12' });
  const txs = [
    { id: 'tx_dec', date: '2026-12-10', staffName: 'Ayu Andira', productName: 'iPhone', category: 'iPhone', salesTypeId: 'reguler', quantity: 2, amount: 30_000_000, status: 'valid' },
    { id: 'tx_dec', date: '2026-12-10', staffName: 'Ayu Andira', productName: 'iPhone', category: 'iPhone', salesTypeId: 'reguler', quantity: 2, amount: 30_000_000, status: 'valid' },
    { id: 'tx_cancel', date: '2026-12-11', staffName: 'Ayu Andira', productName: 'iPhone', category: 'iPhone', salesTypeId: 'reguler', quantity: 1, amount: 15_000_000, status: 'cancelled' },
    { id: 'tx_del', date: '2026-12-12', staffName: 'Ayu Andira', productName: 'iPhone', category: 'iPhone', salesTypeId: 'reguler', quantity: 1, amount: 15_000_000, status: 'valid', deleted: true },
    { id: 'tx_ret', date: '2026-12-13', staffName: 'Ayu Andira', productName: 'iPhone', category: 'iPhone', salesTypeId: 'reguler', quantity: -1, amount: -15_000_000, status: 'valid' },
    { id: 'tx_nov', date: '2026-11-28', staffName: 'Ayu Andira', productName: 'iPhone', category: 'iPhone', salesTypeId: 'reguler', quantity: 5, amount: 90_000_000, status: 'valid' }
  ];

  const res = calculateMonthEstimate({ monthKey: '2026-12', transactions: txs, config });
  assert.equal(res.summary.validTransactionCount, 1);
  assert.equal(res.summary.excludedTransactionCount, 3);
  assert.equal(res.summary.duplicateCount, 1);
  assert.equal(res.teamSummary.find((m) => m.staffName === 'Ayu Andira').estimatedIncentive, 16_000);
});

test('Config validation detects invalid storeTarget, bolttechTarget, and tier gaps', () => {
  const config = createDefaultMonthConfig({ monthKey: '2026-12' });
  config.storeTarget = 0;
  config.bolttechTarget = 0;
  config.tiers[0].maxPct = 85;
  const check = validateConfig(config);
  assert.equal(check.valid, false);
  assert.ok(check.errors.some((e) => e.includes('Target penjualan toko')));
  assert.ok(check.errors.some((e) => e.includes('Target Bolttech toko')));
  assert.ok(check.errors.some((e) => e.includes('celah rentang')));
});

test('Bolttech MtD is calculated by Nett (deducts RX returns from store MtD, tier, AR, and staff incentive)', () => {
  const config = createDefaultMonthConfig({
    monthKey: '2026-12',
    storeTarget: 1_000_000_000,
    bolttechTarget: 100_000_000,
    teamMembers: [
      { id: 's1', name: 'Fidyah', position: 'ERO', active: true },
      { id: 's2', name: 'Romin', position: 'Senior ERO', active: true }
    ]
  });

  const txs = [
    // Core devices for AR calculation (10 devices each -> 20 total) — uses Gross
    { id: 'c1', date: '2026-12-05', staffName: 'Fidyah', productName: 'iPhone 16', category: 'iPhone', salesTypeId: 'reguler', quantity: 10, grossAmount: 150_000_000, srpAmount: 166_500_000, status: 'valid' },
    { id: 'c2', date: '2026-12-05', staffName: 'Romin', productName: 'iPhone 16', category: 'iPhone', salesTypeId: 'reguler', quantity: 10, grossAmount: 150_000_000, srpAmount: 166_500_000, status: 'valid' },
    // Aksesoris stays Gross (10M Gross -> 1% = 100k, NOT 11.1M SRP)
    { id: 'a1', date: '2026-12-06', staffName: 'Fidyah', productName: 'Case iPhone', category: 'Aksesoris', salesTypeId: 'reguler', quantity: 1, grossAmount: 10_000_000, srpAmount: 11_100_000, status: 'valid' },
    // Bolttech uses Nett/SRP (42M + 54M = 96M SRP, minus 4M RX => 92M Nett -> Tier 2 = 3%), even though Gross is 82.88M
    { id: 'b1', date: '2026-12-10', staffName: 'Fidyah', productName: 'Tecprotec', category: 'Bolttech', salesTypeId: 'reguler', quantity: 5, grossAmount: 37_837_838, srpAmount: 42_000_000, status: 'valid' },
    { id: 'b2', date: '2026-12-12', staffName: 'Romin', productName: 'Tecprotec', category: 'Bolttech', salesTypeId: 'reguler', quantity: 5, grossAmount: 48_648_649, srpAmount: 54_000_000, status: 'valid' },
    { id: 'rx1', posNumber: 'RX0892612000006', date: '2026-12-21', staffName: 'Fidyah', productName: 'Tecprotec', category: 'Bolttech', salesTypeId: 'reguler', quantity: -1, grossAmount: -3_603_604, srpAmount: -4_000_000, status: 'cancelled', isReturn: true },
    // Manually deleted Bolttech RX must NOT deduct
    { id: 'rx_del', posNumber: 'RX0892612000099', date: '2026-12-22', staffName: 'Romin', productName: 'Tecprotec', category: 'Bolttech', salesTypeId: 'reguler', quantity: -1, grossAmount: -3_603_604, srpAmount: -4_000_000, status: 'cancelled', isReturn: true, deleted: true }
  ];

  const est = calculateMonthEstimate({ monthKey: '2026-12', transactions: txs, config });
  // Store Overall totalSales stays Gross (150M + 150M + 10M + 37,837,838 + 48,648,649 = 396,486,487)
  assert.equal(est.summary.totalSales, 396_486_487);
  // Bolttech Store MtD uses Nett/SRP minus RX (96M - 4M = 92M -> Tier 2 = 3%)
  assert.equal(est.summary.bolttechGrossSales, 96_000_000);
  assert.equal(est.summary.bolttechReturnSales, -4_000_000);
  assert.equal(est.summary.bolttechReturnCount, 1);
  assert.equal(est.summary.bolttechStoreSales, 92_000_000);
  assert.equal(est.summary.bolttechStoreUnits, 9);
  assert.equal(est.summary.bolttechAchievementPct, 92);
  assert.equal(est.summary.activeBolttechRate, 3); // Nett/SRP 92% enters 90-99.9% tier (3%)
  assert.equal(est.summary.arBolttechPct, 45); // 9 Nett Bolttech / 20 Core devices = 45%

  const fidyah = est.teamSummary.find((m) => m.staffName === 'Fidyah');
  const romin = est.teamSummary.find((m) => m.staffName === 'Romin');
  assert.equal(fidyah.aksesorisIncentive, 100_000); // Aksesoris stayed Gross (10M * 1%)
  assert.equal(fidyah.bolttechRevenue, 38_000_000); // 42M - 4M SRP
  assert.equal(fidyah.bolttechUnits, 4);
  assert.equal(fidyah.bolttechReturnUnits, 1);
  assert.equal(fidyah.arBolttechPct, 40); // 4 / 10
  assert.equal(fidyah.bolttechIncentive, 1_140_000); // 38M * 3%
  assert.equal(romin.bolttechRevenue, 54_000_000); // deleted RX did not deduct
  assert.equal(romin.bolttechUnits, 5);
  assert.equal(romin.bolttechIncentive, 1_620_000); // 54M * 3%
});

test('Real Dashboard 2 sheets.json resolves 5 staff photos, Bolttech Nett MtD, and computes Dec 2026 accurately', () => {
  const raw = fs.readFileSync(path.join(__dirname, '..', 'data', 'sheets.json'), 'utf8');
  const bundle = extractSheetBundle(JSON.parse(raw));

  assert.equal(bundle.staff.length, 5);
  assert.equal(bundle.storeTarget, 10_403_947_000);
  assert.equal(bundle.bolttechTarget, 244_149_000);

  for (const s of bundle.staff) {
    assert.ok(s.photoUrl.startsWith('assets/staff/'), `Expected local photo for ${s.name}, got ${s.photoUrl}`);
    const cleanRelPath = s.photoUrl.split('?')[0];
    const fullPath = path.join(__dirname, '..', cleanRelPath);
    assert.ok(fs.existsSync(fullPath), `Photo file missing: ${fullPath}`);
  }

  const config = createDefaultMonthConfig({
    monthKey: '2026-12',
    storeTarget: bundle.storeTarget,
    bolttechTarget: bundle.bolttechTarget,
    teamMembers: bundle.staff
  });

  const est = calculateMonthEstimate({
    monthKey: '2026-12',
    transactions: bundle.transactions,
    config,
    latestDataMonth: '2026-12',
    cloudPhotosMap: { 'romin': 'assets/staff/romin.jpg?v=999' },
    customPhotosMap: { 'ayu andira': 'data:image/jpeg;base64,CUSTOM_TEST' }
  });

  assert.equal(est.validation.valid, true);
  assert.equal(est.summary.unconfiguredTxCount, 0);
  assert.ok(est.summary.daysElapsed >= 26 && est.summary.daysElapsed <= 31);
  assert.equal(est.summary.daysElapsed + est.summary.remainingDays, 31);
  assert.equal(
    est.summary.totalCoreDeviceUnits,
    est.summary.coreUnits.iPhone + est.summary.coreUnits.iPad + est.summary.coreUnits.MacBook
  );
  // Bolttech Nett invariants (RX returns deducted)
  assert.ok(est.summary.bolttechReturnCount >= 2);
  assert.ok(est.summary.bolttechReturnSales < 0);
  assert.equal(
    est.summary.bolttechStoreSales,
    Math.max(0, est.summary.bolttechGrossSales + est.summary.bolttechReturnSales)
  );
  assert.ok(est.summary.bolttechStoreSales < est.summary.bolttechGrossSales);
  assert.ok(
    Math.abs(est.summary.arBolttechPct - (est.summary.bolttechStoreUnits / est.summary.totalCoreDeviceUnits) * 100) < 1e-6
  );
  assert.ok(est.summary.bolttechEstimateClosing >= est.summary.bolttechStoreSales);
  assert.equal(est.storeInsights.length, 3);

  const ayu = est.teamSummary.find((m) => m.staffName === 'Ayu Andira');
  const romin = est.teamSummary.find((m) => m.staffName === 'Romin');
  const fidyah = est.teamSummary.find((m) => m.staffName.toLowerCase().includes('fidyah'));
  assert.equal(ayu.photoUrl, 'data:image/jpeg;base64,CUSTOM_TEST');
  assert.equal(romin.photoUrl, 'assets/staff/romin.jpg?v=999');
  assert.equal(ayu.hasCustomPhoto, true);
  assert.ok(fidyah && fidyah.bolttechReturnUnits >= 1);
  assert.ok(romin && romin.bolttechReturnUnits >= 1);
  assert.ok(ayu.arBolttechPct > 0);
  assert.ok(ayu.dailySummary.activeDays > 0);
  assert.ok(ayu.dailySummary.avgSalesPerActiveDay > 0);
  assert.equal(ayu.insights.length, 3);
  assert.ok(est.teamSummary.every((m) => m.dailySeries.length === 31 && m.byProduct.length === 5));
});
