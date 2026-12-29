/**
 * Pure, deterministic Sales Incentive Estimation Engine (Staff-Centric).
 *
 * Includes:
 *  - Active 5 categories: iPhone (Rp/unit), iPad (Rp/unit), MacBook (Rp/unit),
 *    Aksesoris incl. Watch (% revenue), Bolttech (% revenue by Store Bolttech tier).
 *  - Run-rate Estimate Closing (Actual MtD / daysElapsed * daysInMonth) for Store & Staff.
 *  - AR Bolttech (Bolttech Units / All Core Device Units [iPhone + iPad + MacBook] * 100%)
 *    for both Store and each individual Staff member.
 *  - Per-staff Daily Actual Sales & Daily Incentive tracking + Daily Summary metrics.
 *  - Supportive, actionable insights tailored for Store and for each Staff member.
 */

import {
  formatCompactIDR,
  formatDateID,
  formatIDR,
  formatNumber,
  formatPercent,
  formatRatePercent,
  getDaysInMonth
} from './formatters.js';
import { resolveStaffPhotoUrl } from './sheets-adapter.js';

export function sortTiers(tiers = []) {
  return [...tiers].sort((a, b) => Number(a.minPct) - Number(b.minPct));
}

export function validateConfig(config) {
  const errors = [];
  const warnings = [];

  if (!config) {
    return { valid: false, errors: ['Konfigurasi bulan belum tersedia.'], warnings };
  }

  if (!Number.isFinite(Number(config.storeTarget)) || Number(config.storeTarget) <= 0) {
    errors.push('Target penjualan toko harus lebih besar dari Rp 0.');
  }

  if (!Number.isFinite(Number(config.bolttechTarget)) || Number(config.bolttechTarget) <= 0) {
    errors.push('Target Bolttech toko harus lebih besar dari Rp 0.');
  }

  const tiers = sortTiers(config.tiers || []);
  if (tiers.length === 0) {
    errors.push('Minimal harus terdapat 1 tier pencapaian Bolttech toko.');
  } else {
    if (Number(tiers[0].minPct) > 0) {
      warnings.push(`Tier terendah dimulai dari ${tiers[0].minPct}%.`);
    }
    for (let i = 0; i < tiers.length; i++) {
      const t = tiers[i];
      const min = Number(t.minPct);
      const max = t.maxPct === null || t.maxPct === '' || t.maxPct === undefined ? null : Number(t.maxPct);
      if (!Number.isFinite(min) || min < 0) {
        errors.push(`Batas bawah tier "${t.label || t.id}" tidak valid.`);
      }
      if (max !== null && (!Number.isFinite(max) || max <= min)) {
        errors.push(`Batas atas tier "${t.label || t.id}" harus lebih besar dari batas bawahnya (${min}%).`);
      }
      if (i < tiers.length - 1) {
        const next = tiers[i + 1];
        const nextMin = Number(next.minPct);
        if (max === null) {
          errors.push(`Tier "${t.label}" tidak memiliki batas atas padahal masih ada tier "${next.label}" setelahnya.`);
        } else if (Math.abs(max - nextMin) > 0.001) {
          if (max < nextMin) {
            errors.push(`Terdapat celah rentang antara tier "${t.label}" (sampai ${max}%) dan "${next.label}" (mulai ${nextMin}%).`);
          } else {
            errors.push(`Terdapat tumpang tindih rentang antara tier "${t.label}" (sampai ${max}%) dan "${next.label}" (mulai ${nextMin}%).`);
          }
        }
      }
    }
  }

  const activeSalesTypes = (config.salesTypes || []).filter((st) => st.active !== false);
  if (activeSalesTypes.length === 0) {
    errors.push('Minimal harus ada 1 tipe penjualan aktif.');
  }

  const products = config.products || [];
  if (products.length === 0) {
    errors.push('Daftar produk/rule insentif tidak boleh kosong.');
  } else {
    let missingRateCells = 0;
    for (const p of products) {
      if (p.active === false) continue;
      if (!['revenue', 'unit'].includes(p.basis)) {
        errors.push(`Basis perhitungan produk "${p.name}" tidak valid.`);
      }
      for (const st of activeSalesTypes) {
        for (const t of tiers) {
          const val = p.rates?.[st.id]?.[t.id];
          if (val === undefined || val === null || val === '' || !Number.isFinite(Number(val)) || Number(val) < 0) {
            missingRateCells++;
          }
        }
      }
    }
    if (missingRateCells > 0) {
      warnings.push(`Terdapat ${missingRateCells} sel rate insentif yang belum diisi.`);
    }
  }

  return { valid: errors.length === 0, errors, warnings };
}

export function resolveActiveTier(achievementPct, tiers = []) {
  const sorted = sortTiers(tiers);
  if (!sorted.length) return null;
  const pct = Math.max(0, Number(achievementPct) || 0);

  for (let i = 0; i < sorted.length; i++) {
    const t = sorted[i];
    const min = Number(t.minPct);
    const max = t.maxPct === null || t.maxPct === '' || t.maxPct === undefined ? null : Number(t.maxPct);
    if (pct >= min && (max === null || pct < max)) {
      return { tier: t, index: i, nextTier: sorted[i + 1] || null };
    }
  }

  const last = sorted[sorted.length - 1];
  if (pct >= Number(last.minPct)) {
    return { tier: last, index: sorted.length - 1, nextTier: null };
  }
  return { tier: null, index: -1, nextTier: sorted[0] || null };
}

export function matchProductRule(tx, products = []) {
  if (!products.length) return null;

  if (tx.productId) {
    const direct = products.find((p) => p.id === tx.productId);
    if (direct) return direct;
  }

  const txCatLower = String(tx.category || '').trim().toLowerCase();
  if (txCatLower === 'lainnya (non-insentif)' || txCatLower === 'operator') {
    return null;
  }

  const txProdLower = String(tx.productName || '').trim().toLowerCase();
  if (txProdLower) {
    const exactName = products.find((p) => String(p.name || '').trim().toLowerCase() === txProdLower);
    if (exactName) return exactName;
  }

  if (txCatLower) {
    const byCat = products.find((p) => {
      const cats = [p.category, ...(p.matchCategories || [])]
        .filter(Boolean)
        .map((c) => String(c).trim().toLowerCase());
      return cats.includes(txCatLower);
    });
    if (byCat) return byCat;
  }

  if (txProdLower) {
    const byKeyword = products.find((p) =>
      (p.matchKeywords || []).some((kw) => kw && txProdLower.includes(String(kw).toLowerCase()))
    );
    if (byKeyword) return byKeyword;
  }

  return null;
}

export function getTransactionSalesAmount(tx, salesValueBasis = 'Gross') {
  if (tx.amount !== null && tx.amount !== undefined && tx.amount !== '') {
    return Number(tx.amount) || 0;
  }
  if (salesValueBasis === 'SRP') {
    return Number(tx.srpAmount ?? tx.grossAmount ?? 0) || 0;
  }
  return Number(tx.grossAmount ?? tx.srpAmount ?? 0) || 0;
}

/**
 * Deterministically computes elapsed days in `monthKey` solely from dataset dates
 * (never from the browser's local system clock or timezone), ensuring identical
 * Estimate Closing & Insights across every phone, laptop, and browser.
 */
function computeDaysElapsed(monthKey, validRows, daysInMonth, latestDataMonth = null) {
  if (latestDataMonth && monthKey < latestDataMonth) {
    return daysInMonth;
  }
  let maxTxDay = 0;
  for (const r of validRows) {
    const d = Number(String(r.date || '').slice(8, 10));
    if (d > maxTxDay) maxTxDay = d;
  }
  if (maxTxDay <= 0) return daysInMonth;
  return Math.min(daysInMonth, maxTxDay);
}

/**
 * Generates supportive, motivating coaching insights for an individual staff member.
 */
function buildStaffInsights(member, summary, remainingDays) {
  const firstName = member.staffName.split(' ')[0];
  const insights = [];

  // 1. Apresiasi Kekuatan Utama (deterministic tie-breaker by category name)
  const sortedProds = [...member.byProduct].sort(
    (a, b) => (b.estimatedIncentive - a.estimatedIncentive) || a.category.localeCompare(b.category)
  );
  const topProd = sortedProds[0];
  if (member.arBolttechPct >= 40) {
    insights.push({
      tag: 'Apresiasi Utama',
      tone: 'success',
      title: `AR Bolttech ${firstName} sangat kuat (${formatPercent(member.arBolttechPct, 1)})`,
      body: `Dari ${formatNumber(member.coreDeviceUnits)} device (iPhone/iPad/MacBook), ${formatNumber(member.bolttechUnits)} unit berhasil diproteksi Bolttech. Pertahankan kebiasaan penawaran proteksi di setiap transaksi device!`
    });
  } else if (topProd && topProd.estimatedIncentive > 0) {
    insights.push({
      tag: 'Kekuatan Utama',
      tone: 'success',
      title: `Kontribusi terkuat di ${topProd.category} (${formatIDR(topProd.estimatedIncentive)})`,
      body: `${firstName} sudah membukukan ${formatIDR(member.totalSales)} penjualan bulan ini dengan kontribusi ${formatPercent(member.contributionPct, 1)} terhadap toko. Ritme penjualan yang solid untuk terus ditingkatkan.`
    });
  } else {
    insights.push({
      tag: 'Mulai Momentum',
      tone: 'accent',
      title: `Peluang terbuka lebar untuk ${firstName}`,
      body: `Setiap penjualan iPhone/iPad (Rp 8rb/unit), MacBook (Rp 25rb/unit), Aksesoris (1%), dan Bolttech langsung menambah estimasi insentif pribadi Anda secara real-time.`
    });
  }

  // 2. Peluang Peningkatan Bolttech & AR
  const unattachedDevices = Math.max(0, member.coreDeviceUnits - member.bolttechUnits);
  const nextScenario = member.bolttechTierScenarios.find((s) => s.tierId === summary.nextTier?.id);
  if (nextScenario && member.bolttechRevenue > 0) {
    const uplift = nextScenario.projectedBolttechIncentive - member.bolttechIncentive;
    insights.push({
      tag: 'Peluang Lonjakan Insentif',
      tone: 'accent',
      title: `Naik ke tier ${nextScenario.tierLabel} menambah +${formatIDR(uplift)} untuk ${firstName}`,
      body: `Jika Bolttech toko tembus ${nextScenario.tierLabel} (${formatRatePercent(nextScenario.rate)}), estimasi Bolttech ${firstName} otomatis naik menjadi ${formatIDR(nextScenario.projectedBolttechIncentive)} (total pribadi ${formatIDR(nextScenario.projectedTotalIncentive)}).`
    });
  } else if (unattachedDevices > 0) {
    insights.push({
      tag: 'Fokus AR Bolttech',
      tone: 'accent',
      title: `Masih ada ${formatNumber(unattachedDevices)} device yang bisa didorong proteksi`,
      body: `AR Bolttech ${firstName} saat ini ${formatPercent(member.arBolttechPct, 1)} (${member.bolttechUnits}/${member.coreDeviceUnits} device). Menawarkan Bolttech di setiap serah terima iPhone, iPad, & MacBook menjadi cara tercepat mengangkat AR sekaligus tier toko.`
    });
  }

  // 3. Fokus Sisa Hari / Aksesoris & Core
  if (remainingDays > 0) {
    const dailyTargetCore = Math.max(1, Math.ceil((member.coreDeviceUnits / Math.max(1, summary.daysElapsed)) * 1.15));
    const aksShare = member.totalSales > 0 ? (member.byProduct.find((p) => p.category === 'Aksesoris')?.sales || 0) / member.totalSales * 100 : 0;
    insights.push({
      tag: `Fokus ${remainingDays} Hari Tersisa`,
      tone: 'neutral',
      title: aksShare < 5
        ? `Bundling aksesoris & Watch bisa mendongkrak insentif harian`
        : `Jaga konsistensi ${dailyTargetCore}+ device/hari menuju closing`,
      body: aksShare < 5
        ? `Aksesoris (termasuk Apple Watch) memberi insentif langsung 1% dari revenue tanpa syarat tier. Menambahkan adapter, case, atau Watch di setiap penjualan device akan terasa langsung di hasil akhir ${firstName}.`
        : `Dengan rata-rata ${formatCompactIDR(member.dailySummary.avgSalesPerActiveDay)} per hari aktif, proyeksi closing ${firstName} berada di ${formatCompactIDR(member.estimatedClosingSales)}. Teruskan momentum positif hingga akhir bulan!`
    });
  } else {
    insights.push({
      tag: 'Rekap Penutupan Bulan',
      tone: 'neutral',
      title: `Total ${formatNumber(member.dailySummary.activeDays)} hari aktif dengan peak ${formatCompactIDR(member.dailySummary.peakSalesDay?.actualSales || 0)}`,
      body: `Terima kasih atas konsistensi ${firstName} sepanjang bulan ini. Jadikan performa terbaik di tanggal ${member.dailySummary.peakSalesDay ? formatDateID(member.dailySummary.peakSalesDay.date) : '-'} sebagai standar baru di bulan berikutnya.`
    });
  }

  return insights;
}

/**
 * Generates concise, actionable Store-level insights for the streamlined Dashboard.
 */
function buildStoreInsights(summary, teamSummary) {
  const insights = [];
  const { remainingDays, bolttechEstimatePct, bolttechAchievementPct, nextTier, bolttechSalesToNextTier, arBolttechPct, totalCoreDeviceUnits, bolttechStoreUnits } = summary;

  // 1. Bolttech Tier & Estimate Closing Insight
  if (nextTier && bolttechSalesToNextTier > 0) {
    const dailyBoltNeeded = remainingDays > 0 ? bolttechSalesToNextTier / remainingDays : bolttechSalesToNextTier;
    insights.push({
      tag: 'Peluang Tier Bolttech',
      tone: bolttechEstimatePct >= Number(nextTier.minPct) ? 'success' : 'accent',
      title: bolttechEstimatePct >= Number(nextTier.minPct)
        ? `On-track menembus tier ${nextTier.label} (Est. ${formatPercent(bolttechEstimatePct, 1)})`
        : `Butuh ${formatCompactIDR(bolttechSalesToNextTier)} lagi untuk naik ke tier ${nextTier.label}`,
      body: remainingDays > 0
        ? `Dengan ${remainingDays} hari tersisa, toko hanya perlu rata-rata ${formatIDR(dailyBoltNeeded)}/hari revenue Bolttech untuk mengunci tier ${nextTier.label} bagi seluruh staff.`
        : `Pencapaian akhir Bolttech berada di ${formatPercent(bolttechAchievementPct, 1)} (${formatIDR(summary.bolttechStoreSales)} dari target ${formatIDR(summary.bolttechTarget)}).`
    });
  } else {
    insights.push({
      tag: 'Tier Bolttech Tertinggi',
      tone: 'success',
      title: `Luar biasa! Bolttech toko sudah di tier puncak (${formatPercent(bolttechAchievementPct, 1)})`,
      body: `Seluruh staff kini menikmati rate Bolttech tertinggi (${formatRatePercent(summary.activeBolttechRate)}). Pertahankan AR Bolttech agar pencapaian terus melampaui target.`
    });
  }

  // 2. Store AR Bolttech Insight (deterministic tie-breaker by staffName)
  const topArStaff = [...teamSummary]
    .filter((m) => m.coreDeviceUnits >= 5)
    .sort((a, b) => (b.arBolttechPct - a.arBolttechPct) || (b.bolttechUnits - a.bolttechUnits) || a.staffName.localeCompare(b.staffName))[0];
  const unattachedStore = Math.max(0, totalCoreDeviceUnits - bolttechStoreUnits);
  insights.push({
    tag: 'Attach Rate (AR) Bolttech',
    tone: arBolttechPct >= 40 ? 'success' : 'accent',
    title: `AR Bolttech toko ${formatPercent(arBolttechPct, 1)} (${bolttechStoreUnits} dari ${totalCoreDeviceUnits} device)`,
    body: topArStaff
      ? `Benchmark terbaik saat ini: ${topArStaff.staffName} (${formatPercent(topArStaff.arBolttechPct, 1)}). Masih ada ${formatNumber(unattachedStore)} unit device non-Bolttech yang bisa dijadikan fokus sharing teknik penawaran tim.`
      : `Masih tersedia ${formatNumber(unattachedStore)} peluang attach Bolttech pada transaksi Core device bulan ini.`
  });

  // 3. Overall Store Run-Rate Insight
  const storeEstPct = summary.storeEstimatePct;
  const dailyStoreNeeded = remainingDays > 0 && summary.remainingTarget > 0 ? summary.remainingTarget / remainingDays : 0;
  insights.push({
    tag: 'Pace Target Toko',
    tone: storeEstPct >= 100 ? 'success' : 'neutral',
    title: `Est. Closing Toko ${formatCompactIDR(summary.storeEstimateClosing)} (${formatPercent(storeEstPct, 1)} dari target)`,
    body: remainingDays > 0 && summary.remainingTarget > 0
      ? `Sisa ${remainingDays} hari di bulan berjalan. Pace yang dibutuhkan untuk 100% target toko adalah ${formatCompactIDR(dailyStoreNeeded)}/hari — optimalkan closing iPhone, iPad, MacBook beserta bundling aksesoris & Bolttech.`
      : `Actual MtD toko telah mencapai ${formatIDR(summary.totalSales)} (${formatPercent(summary.achievementPct, 1)} terhadap target ${formatCompactIDR(summary.storeTarget)}).`
  });

  return insights;
}

export function calculateMonthEstimate({
  monthKey,
  transactions = [],
  config,
  simulatedBolttechPct = null,
  customPhotosMap = {},
  cloudPhotosMap = {},
  latestDataMonth = null
}) {
  const validation = validateConfig(config);
  const salesValueBasis = config?.salesValueBasis || 'Gross';
  const storeTarget = Math.max(0, Number(config?.storeTarget) || 0);
  const bolttechTarget = Math.max(0, Number(config?.bolttechTarget) || 0);
  const tiers = sortTiers(config?.tiers || []);
  const products = config?.products || [];
  const salesTypes = config?.salesTypes || [];
  const salesTypeMap = new Map(salesTypes.map((st) => [st.id, st]));

  // 1. Month isolation + deduplication
  const seenIds = new Set();
  const monthTransactions = [];
  let duplicateCount = 0;

  for (const tx of transactions) {
    if (!tx || !tx.date) continue;
    const txMonth = String(tx.date).slice(0, 7);
    if (txMonth !== monthKey) continue;
    const id = String(tx.id || '');
    if (id && seenIds.has(id)) {
      duplicateCount++;
      continue;
    }
    if (id) seenIds.add(id);
    monthTransactions.push(tx);
  }

  // 2. Separate valid sales, Bolttech Nett return deductions (RX), and excluded rows
  const validRows = [];
  const bolttechReturnRows = [];
  const excludedRows = [];

  for (const tx of monthTransactions) {
    const storeAmount = getTransactionSalesAmount(tx, salesValueBasis);
    const qty = Number(tx.quantity) || 0;
    const isManuallyDeleted = tx.deleted === true || tx.status === 'deleted';
    const matchedRule = isManuallyDeleted ? null : matchProductRule(tx, products);
    const isBolttech = matchedRule?.id === 'prod_bolttech' || String(tx.category || '').toLowerCase() === 'bolttech';
    // Bolttech MtD uses Nett (SRP / consumer price incl. PPN, minus RX returns); all other products & Store Overall stay Gross
    const resolvedAmount = isBolttech ? getTransactionSalesAmount(tx, 'SRP') : storeAmount;
    const isNegativeOrReturn =
      tx.isReturn === true ||
      String(tx.posNumber || '').toUpperCase().startsWith('RX') ||
      qty < 0 ||
      resolvedAmount < 0;

    if (isManuallyDeleted) {
      excludedRows.push({ ...tx, storeAmount, resolvedAmount, eligible: false, estimatedIncentive: 0, trace: null });
    } else if (isBolttech && isNegativeOrReturn && qty !== 0) {
      // Bolttech MtD is calculated BY NETT (SRP minus RX returns)
      const netQty = qty > 0 ? -qty : qty;
      const netAmt = resolvedAmount > 0 ? -resolvedAmount : resolvedAmount;
      bolttechReturnRows.push({
        ...tx,
        storeAmount,
        resolvedAmount: netAmt,
        quantity: netQty,
        matchedRule,
        isBolttechReturn: true
      });
    } else if (tx.status === 'cancelled' || qty <= 0 || storeAmount < 0) {
      excludedRows.push({ ...tx, storeAmount, resolvedAmount, eligible: false, estimatedIncentive: 0, trace: null });
    } else {
      validRows.push({ ...tx, storeAmount, resolvedAmount, quantity: qty, matchedRule, isBolttechReturn: false });
    }
  }

  // 3. Calendar Progress (100% deterministic from dataset dates — never browser clock!)
  const daysInMonth = getDaysInMonth(monthKey);
  const daysElapsed = computeDaysElapsed(monthKey, validRows, daysInMonth, latestDataMonth);
  const remainingDays = Math.max(0, daysInMonth - daysElapsed);
  const runRateFactor = daysElapsed > 0 ? daysInMonth / daysElapsed : 1;

  // 4. Store Overall (Gross) & Bolttech Nett (SRP after RX) MtD + Estimate + AR Bolttech
  const totalSales = validRows.reduce((acc, tx) => acc + tx.storeAmount, 0);
  const totalUnitsSold = validRows.reduce((acc, tx) => acc + tx.quantity, 0);
  const achievementPct = storeTarget > 0 ? (totalSales / storeTarget) * 100 : 0;
  const storeEstimateClosing = totalSales * runRateFactor;
  const storeEstimatePct = storeTarget > 0 ? (storeEstimateClosing / storeTarget) * 100 : 0;
  const remainingTarget = Math.max(0, storeTarget - totalSales);
  const surplusTarget = Math.max(0, totalSales - storeTarget);

  const bolttechPositiveRows = validRows.filter(
    (tx) => tx.matchedRule?.id === 'prod_bolttech' || String(tx.category || '').toLowerCase() === 'bolttech'
  );
  const bolttechGrossSales = bolttechPositiveRows.reduce((acc, tx) => acc + tx.resolvedAmount, 0);
  const bolttechReturnSales = bolttechReturnRows.reduce((acc, tx) => acc + tx.resolvedAmount, 0);
  const bolttechGrossUnits = bolttechPositiveRows.reduce((acc, tx) => acc + tx.quantity, 0);
  const bolttechReturnUnits = bolttechReturnRows.reduce((acc, tx) => acc + tx.quantity, 0);

  // Nett Bolttech MtD = Gross Bolttech Sales + Bolttech Returns (negative RX)
  const bolttechStoreSales = Math.max(0, bolttechGrossSales + bolttechReturnSales);
  const bolttechStoreUnits = Math.max(0, bolttechGrossUnits + bolttechReturnUnits);
  const bolttechReturnCount = bolttechReturnRows.length;
  const bolttechAchievementPct = bolttechTarget > 0 ? (bolttechStoreSales / bolttechTarget) * 100 : 0;
  const bolttechEstimateClosing = bolttechStoreSales * runRateFactor;
  const bolttechEstimatePct = bolttechTarget > 0 ? (bolttechEstimateClosing / bolttechTarget) * 100 : 0;
  const bolttechRemaining = Math.max(0, bolttechTarget - bolttechStoreSales);

  const isSimulated = simulatedBolttechPct !== null && simulatedBolttechPct !== undefined && Number.isFinite(Number(simulatedBolttechPct));
  const effectiveBolttechPct = isSimulated ? Math.max(0, Number(simulatedBolttechPct)) : bolttechAchievementPct;
  const tierResolution = resolveActiveTier(effectiveBolttechPct, tiers);
  const activeTier = tierResolution?.tier || null;
  const nextTier = tierResolution?.nextTier || null;
  const bolttechSalesToNextTier = nextTier && bolttechTarget > 0
    ? Math.max(0, (Number(nextTier.minPct) / 100) * bolttechTarget - bolttechStoreSales)
    : 0;

  const bolttechRule = products.find((p) => p.id === 'prod_bolttech' || String(p.category || '').toLowerCase() === 'bolttech');
  const activeBolttechRate = bolttechRule && activeTier
    ? Number(bolttechRule.rates?.reguler?.[activeTier.id] ?? Object.values(bolttechRule.rates || {})[0]?.[activeTier.id] ?? 0)
    : 0;

  // 5. Per-transaction calculation (valid sales + Bolttech Nett return deductions)
  let eligibleTransactionCount = 0;
  let nonEligibleTransactionCount = 0;
  let unconfiguredTxCount = 0;
  const coreUnits = { iPhone: 0, iPad: 0, MacBook: 0 };
  const posSet = new Set();

  const activeRowsForCalc = [...validRows, ...bolttechReturnRows];

  const calculatedTransactions = activeRowsForCalc.map((tx) => {
    if (tx.posNumber && !tx.isBolttechReturn) posSet.add(tx.posNumber);
    const rule = tx.matchedRule;
    const stObj = salesTypeMap.get(tx.salesTypeId) || { id: tx.salesTypeId || 'reguler', name: tx.salesTypeName || 'Reguler', active: true };

    if (rule && !tx.isBolttechReturn) {
      if (rule.category === 'iPhone') coreUnits.iPhone += tx.quantity;
      else if (rule.category === 'iPad') coreUnits.iPad += tx.quantity;
      else if (rule.category === 'MacBook') coreUnits.MacBook += tx.quantity;
    }

    let estimatedIncentive = 0;
    let appliedRate = null;
    let warning = null;
    let formulaText = '';
    let eligible = Boolean(rule && rule.active !== false);

    if (!rule) {
      nonEligibleTransactionCount++;
      formulaText = 'Di luar 5 kategori insentif aktif → Rp 0';
    } else if (rule.active === false) {
      nonEligibleTransactionCount++;
      formulaText = `Produk "${rule.name}" nonaktif → Rp 0`;
    } else if (stObj.active === false) {
      eligible = false;
      nonEligibleTransactionCount++;
      formulaText = `Tipe penjualan "${stObj.name}" nonaktif → Rp 0`;
    } else if (!activeTier) {
      eligibleTransactionCount++;
      warning = 'Tier pencapaian Bolttech toko tidak ditemukan.';
      unconfiguredTxCount++;
    } else {
      if (!tx.isBolttechReturn) eligibleTransactionCount++;
      const rawRate = rule.rates?.[stObj.id]?.[activeTier.id];
      if (rawRate === undefined || rawRate === null || rawRate === '' || !Number.isFinite(Number(rawRate)) || Number(rawRate) < 0) {
        warning = `Rate belum diatur untuk ${rule.name} × ${stObj.name} × ${activeTier.label}.`;
        unconfiguredTxCount++;
        formulaText = 'Rate belum diatur → Rp 0';
      } else {
        appliedRate = Number(rawRate);
        if (rule.basis === 'unit') {
          estimatedIncentive = tx.quantity * appliedRate;
          formulaText = `${formatNumber(tx.quantity)} unit × ${formatIDR(appliedRate)}/unit = ${formatIDR(estimatedIncentive)}`;
        } else {
          estimatedIncentive = tx.resolvedAmount * (appliedRate / 100);
          formulaText = tx.isBolttechReturn
            ? `Retur Nett: ${formatIDR(tx.resolvedAmount)} × ${formatRatePercent(appliedRate)} = ${formatIDR(estimatedIncentive)}`
            : `${formatIDR(tx.resolvedAmount)} × ${formatRatePercent(appliedRate)} = ${formatIDR(estimatedIncentive)}`;
        }
      }
    }

    const trace = {
      bolttechAchievementPct: effectiveBolttechPct,
      isSimulated,
      usesStoreTier: Boolean(rule?.usesStoreTier),
      activeTierId: activeTier?.id || null,
      activeTierLabel: rule?.usesStoreTier ? (activeTier?.label || '-') : 'Rate Tetap',
      productRuleId: rule?.id || null,
      productRuleName: rule?.name || 'Non-Insentif',
      productCategory: rule?.category || tx.category || 'Lainnya (Non-Insentif)',
      productActive: Boolean(rule && rule.active !== false),
      salesTypeId: stObj.id,
      salesTypeName: stObj.name,
      basis: rule?.basis || 'revenue',
      baseValue: rule?.basis === 'unit' ? tx.quantity : tx.resolvedAmount,
      appliedRate,
      rateDisplay: !rule
        ? 'Non-Insentif'
        : appliedRate === null
          ? 'Belum diatur'
          : (rule.basis === 'unit' ? `${formatIDR(appliedRate)} / unit` : formatRatePercent(appliedRate)),
      formulaText: formulaText || warning || '-',
      warning
    };

    const { matchedRule: _drop, ...cleanTx } = tx;
    return {
      ...cleanTx,
      eligible,
      salesTypeName: stObj.name,
      matchedRuleName: rule?.name || null,
      estimatedIncentive,
      trace
    };
  });

  const totalCoreDeviceUnits = coreUnits.iPhone + coreUnits.iPad + coreUnits.MacBook;
  // AR Bolttech = (Bolttech Units / All Core Device Units [iPhone + iPad + MacBook]) * 100%
  const arBolttechPct = totalCoreDeviceUnits > 0 ? (bolttechStoreUnits / totalCoreDeviceUnits) * 100 : 0;

  // 6. Store Daily Series
  const dailyMap = new Map();
  for (let d = 1; d <= daysInMonth; d++) {
    const iso = `${monthKey}-${String(d).padStart(2, '0')}`;
    dailyMap.set(iso, {
      day: d,
      date: iso,
      sales: 0,
      bolttechSales: 0,
      transactions: 0,
      units: 0,
      cumulativeSales: 0,
      targetPaceCumulative: storeTarget > 0 ? (storeTarget / daysInMonth) * d : 0
    });
  }
  for (const tx of calculatedTransactions) {
    const bucket = dailyMap.get(tx.date);
    if (bucket) {
      if (!tx.isBolttechReturn) {
        bucket.sales += tx.storeAmount;
        bucket.transactions += 1;
        bucket.units += tx.quantity;
      }
      if (tx.trace.productCategory === 'Bolttech') bucket.bolttechSales += tx.resolvedAmount;
    }
  }
  let runningSales = 0;
  const dailySeries = Array.from(dailyMap.values()).map((d) => {
    runningSales += d.sales;
    return { ...d, cumulativeSales: runningSales };
  });

  // 7. Staff-Centric Aggregation (with Nett Bolttech, AR Bolttech, Daily Actual Sales, Daily Summary & Insights)
  const teamMap = new Map();
  const orderedProductCategories = products.filter((p) => p.active !== false).map((p) => p.category);

  function createEmptyStaffDaily() {
    const map = new Map();
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${monthKey}-${String(d).padStart(2, '0')}`;
      map.set(iso, {
        day: d,
        date: iso,
        actualSales: 0,
        cumulativeSales: 0,
        eligibleSales: 0,
        incentive: 0,
        cumulativeIncentive: 0,
        units: 0,
        coreUnits: 0,
        bolttechUnits: 0,
        transactions: 0,
        coreIncentive: 0,
        aksesorisIncentive: 0,
        bolttechIncentive: 0
      });
    }
    return map;
  }

  function resolveMemberPhoto(name, rawUrl) {
    const key = String(name || '').trim().toLowerCase();
    if (customPhotosMap && customPhotosMap[key]) return customPhotosMap[key];
    if (cloudPhotosMap && cloudPhotosMap[key]) return cloudPhotosMap[key];
    return resolveStaffPhotoUrl(name, rawUrl);
  }

  function initMember(member) {
    const catBreakdownMap = new Map();
    for (const p of products.filter((x) => x.active !== false)) {
      catBreakdownMap.set(p.category, {
        productId: p.id,
        category: p.category,
        productRuleName: p.name,
        group: p.group || p.category,
        basis: p.basis,
        usesStoreTier: Boolean(p.usesStoreTier),
        rateDisplay: p.basis === 'unit'
          ? `${formatIDR(p.rates?.reguler?.[activeTier?.id] ?? p.baseRate)} / unit`
          : formatRatePercent(p.rates?.reguler?.[activeTier?.id] ?? p.baseRate),
        sales: 0,
        units: 0,
        transactions: 0,
        estimatedIncentive: 0
      });
    }
    const key = String(member.name || '').trim().toLowerCase();
    return {
      id: member.id || member.name,
      nik: member.nik || '',
      staffName: member.name,
      position: member.position || 'Sales / ERO',
      active: member.active !== false,
      photoUrl: resolveMemberPhoto(member.name, member.photoUrl),
      hasCustomPhoto: Boolean(customPhotosMap && customPhotosMap[key]),
      totalSales: 0,
      eligibleSales: 0,
      transactionCount: 0,
      eligibleTxCount: 0,
      unitsSold: 0,
      coreDeviceUnits: 0,
      contributionPct: 0,
      estimatedIncentive: 0,
      coreIncentive: 0,
      aksesorisIncentive: 0,
      bolttechIncentive: 0,
      bolttechRevenue: 0,
      bolttechUnits: 0,
      bolttechReturnUnits: 0,
      byProductMap: catBreakdownMap,
      bySalesTypeMap: new Map(),
      dailyMap: createEmptyStaffDaily(),
      transactions: []
    };
  }

  for (const member of config?.teamMembers || []) {
    if (!member?.name) continue;
    teamMap.set(member.name, initMember(member));
  }

  for (const tx of calculatedTransactions) {
    const name = tx.staffName || 'Unassigned';
    if (!teamMap.has(name)) {
      teamMap.set(name, initMember({
        id: `ero_${name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
        name,
        position: 'Sales / ERO',
        active: true
      }));
    }
    const m = teamMap.get(name);
    if (!tx.isBolttechReturn) {
      m.totalSales += tx.storeAmount;
      m.transactionCount += 1;
      m.unitsSold += tx.quantity;
    }
    m.transactions.push(tx);

    const dBucket = m.dailyMap.get(tx.date);
    if (dBucket && !tx.isBolttechReturn) {
      dBucket.actualSales += tx.storeAmount;
      dBucket.transactions += 1;
      dBucket.units += tx.quantity;
    }

    if (tx.eligible) {
      m.eligibleSales += tx.resolvedAmount;
      if (!tx.isBolttechReturn) m.eligibleTxCount += 1;

      const cat = tx.trace.productCategory;
      if (['iPhone', 'iPad', 'MacBook'].includes(cat)) {
        m.coreIncentive += tx.estimatedIncentive;
        m.coreDeviceUnits += tx.quantity;
        if (dBucket) {
          dBucket.coreIncentive += tx.estimatedIncentive;
          dBucket.coreUnits += tx.quantity;
        }
      } else if (cat === 'Aksesoris') {
        m.aksesorisIncentive += tx.estimatedIncentive;
        if (dBucket) dBucket.aksesorisIncentive += tx.estimatedIncentive;
      } else if (cat === 'Bolttech') {
        m.bolttechIncentive += tx.estimatedIncentive;
        m.bolttechRevenue += tx.resolvedAmount;
        m.bolttechUnits += tx.quantity;
        if (tx.isBolttechReturn) m.bolttechReturnUnits += Math.abs(tx.quantity);
        if (dBucket) {
          dBucket.bolttechIncentive += tx.estimatedIncentive;
          dBucket.bolttechUnits += tx.quantity;
        }
      }

      if (dBucket) {
        dBucket.eligibleSales += tx.resolvedAmount;
        dBucket.incentive += tx.estimatedIncentive;
      }

      if (!m.byProductMap.has(cat)) {
        m.byProductMap.set(cat, {
          productId: tx.trace.productRuleId,
          category: cat,
          productRuleName: tx.trace.productRuleName,
          group: cat,
          basis: tx.trace.basis,
          usesStoreTier: tx.trace.usesStoreTier,
          rateDisplay: tx.trace.rateDisplay,
          sales: 0,
          units: 0,
          transactions: 0,
          estimatedIncentive: 0
        });
      }
      const bp = m.byProductMap.get(cat);
      bp.sales += tx.resolvedAmount;
      bp.units += tx.quantity;
      if (!tx.isBolttechReturn) bp.transactions += 1;
      bp.estimatedIncentive += tx.estimatedIncentive;

      const stKey = tx.trace.salesTypeId;
      if (!m.bySalesTypeMap.has(stKey)) {
        m.bySalesTypeMap.set(stKey, {
          salesTypeId: stKey,
          salesTypeName: tx.trace.salesTypeName,
          sales: 0,
          units: 0,
          transactions: 0,
          estimatedIncentive: 0
        });
      }
      const bst = m.bySalesTypeMap.get(stKey);
      bst.sales += tx.resolvedAmount;
      bst.units += tx.quantity;
      if (!tx.isBolttechReturn) bst.transactions += 1;
      bst.estimatedIncentive += tx.estimatedIncentive;
    }
  }

  const summaryObj = {
    daysInMonth,
    daysElapsed,
    remainingDays,
    totalSales,
    eligibleTotalSales: 0,
    storeTarget,
    achievementPct,
    storeEstimateClosing,
    storeEstimatePct,
    remainingTarget,
    surplusTarget,
    bolttechGrossSales,
    bolttechReturnSales,
    bolttechReturnCount,
    bolttechStoreSales,
    bolttechStoreUnits,
    bolttechTarget,
    bolttechAchievementPct,
    bolttechEstimateClosing,
    bolttechEstimatePct,
    effectiveBolttechPct,
    bolttechRemaining,
    activeBolttechRate,
    bolttechSalesToNextTier,
    totalCoreDeviceUnits,
    arBolttechPct,
    validTransactionCount: validRows.length,
    eligibleTransactionCount,
    nonEligibleTransactionCount,
    excludedTransactionCount: excludedRows.length,
    duplicateCount,
    uniquePosCount: posSet.size,
    totalUnitsSold,
    coreUnits,
    activeTier,
    nextTier,
    unconfiguredTxCount
  };

  const teamSummary = Array.from(teamMap.values())
    .filter((m) => m.active || m.transactionCount > 0)
    .map((m) => {
      // Clamp Nett Bolttech at 0 so returns never produce negative personal incentive
      const netBolttechRevenue = Math.max(0, m.bolttechRevenue);
      const netBolttechUnits = Math.max(0, m.bolttechUnits);
      const netBolttechIncentive = Math.max(0, m.bolttechIncentive);
      const totalEstIncentive = m.coreIncentive + m.aksesorisIncentive + netBolttechIncentive;

      const boltProd = m.byProductMap.get('Bolttech');
      if (boltProd) {
        boltProd.sales = netBolttechRevenue;
        boltProd.units = netBolttechUnits;
        boltProd.estimatedIncentive = netBolttechIncentive;
      }

      let runningInc = 0;
      let runningStaffSales = 0;
      const staffDailySeries = Array.from(m.dailyMap.values()).map((d) => {
        runningInc = Math.max(0, runningInc + d.incentive);
        runningStaffSales += d.actualSales;
        return { ...d, cumulativeIncentive: runningInc, cumulativeSales: runningStaffSales };
      });

      const activeDailyRows = staffDailySeries.filter((d) => d.actualSales > 0 || d.incentive !== 0);
      const activeDays = activeDailyRows.length;
      const avgSalesPerActiveDay = activeDays > 0 ? m.totalSales / activeDays : 0;
      const avgIncentivePerActiveDay = activeDays > 0 ? totalEstIncentive / activeDays : 0;
      const peakSalesDay = activeDailyRows.length
        ? activeDailyRows.reduce((best, cur) => (cur.actualSales > best.actualSales ? cur : best), activeDailyRows[0])
        : null;
      const peakIncentiveDay = activeDailyRows.length
        ? activeDailyRows.reduce((best, cur) => (cur.incentive > best.incentive ? cur : best), activeDailyRows[0])
        : null;

      const arBolttechMemberPct = m.coreDeviceUnits > 0 ? (netBolttechUnits / m.coreDeviceUnits) * 100 : 0;
      const estimatedClosingSales = m.totalSales * runRateFactor;

      const bolttechTierScenarios = tiers.map((t) => {
        const rate = bolttechRule ? Number(bolttechRule.rates?.reguler?.[t.id] ?? 0) : 0;
        const projBolttech = netBolttechRevenue * (rate / 100);
        return {
          tierId: t.id,
          tierLabel: t.label,
          rate,
          isActive: activeTier && activeTier.id === t.id,
          projectedBolttechIncentive: projBolttech,
          projectedTotalIncentive: m.coreIncentive + m.aksesorisIncentive + projBolttech
        };
      });

      const byProduct = orderedProductCategories
        .filter((cat) => m.byProductMap.has(cat))
        .map((cat) => m.byProductMap.get(cat));

      const builtMember = {
        id: m.id,
        nik: m.nik,
        staffName: m.staffName,
        position: m.position,
        active: m.active,
        photoUrl: m.photoUrl,
        hasCustomPhoto: m.hasCustomPhoto,
        totalSales: m.totalSales,
        estimatedClosingSales,
        eligibleSales: m.eligibleSales,
        transactionCount: m.transactionCount,
        eligibleTxCount: m.eligibleTxCount,
        unitsSold: m.unitsSold,
        coreDeviceUnits: m.coreDeviceUnits,
        arBolttechPct: arBolttechMemberPct,
        contributionPct: totalSales > 0 ? (m.totalSales / totalSales) * 100 : 0,
        estimatedIncentive: totalEstIncentive,
        coreIncentive: m.coreIncentive,
        aksesorisIncentive: m.aksesorisIncentive,
        bolttechIncentive: netBolttechIncentive,
        bolttechRevenue: netBolttechRevenue,
        bolttechUnits: netBolttechUnits,
        bolttechReturnUnits: m.bolttechReturnUnits,
        bolttechTierScenarios,
        dailySeries: staffDailySeries,
        dailySummary: {
          activeDays,
          avgSalesPerActiveDay,
          avgIncentivePerActiveDay,
          peakSalesDay,
          peakIncentiveDay,
          activeDailyRows: [...activeDailyRows].reverse()
        },
        byProduct,
        bySalesType: Array.from(m.bySalesTypeMap.values()).sort((a, b) => b.estimatedIncentive - a.estimatedIncentive),
        transactions: m.transactions.sort((a, b) => b.date.localeCompare(a.date))
      };

      builtMember.insights = buildStaffInsights(builtMember, summaryObj, remainingDays);
      return builtMember;
    })
    .sort((a, b) => (b.estimatedIncentive - a.estimatedIncentive) || (b.totalSales - a.totalSales) || a.staffName.localeCompare(b.staffName));

  // 8. Category Summary
  const catMap = new Map();
  for (const p of products.filter((x) => x.active !== false)) {
    catMap.set(p.category, { category: p.category, totalSales: 0, unitsSold: 0, transactionCount: 0, sharePct: 0 });
  }
  let eligibleTotalSales = 0;
  for (const tx of calculatedTransactions) {
    if (!tx.eligible) continue;
    eligibleTotalSales += tx.resolvedAmount;
    const cat = tx.trace.productCategory;
    if (!catMap.has(cat)) {
      catMap.set(cat, { category: cat, totalSales: 0, unitsSold: 0, transactionCount: 0, sharePct: 0 });
    }
    const c = catMap.get(cat);
    c.totalSales += tx.resolvedAmount;
    c.unitsSold += tx.quantity;
    c.transactionCount += 1;
  }
  summaryObj.eligibleTotalSales = eligibleTotalSales;

  const categorySummary = Array.from(catMap.values())
    .map((c) => ({ ...c, sharePct: eligibleTotalSales > 0 ? (c.totalSales / eligibleTotalSales) * 100 : 0 }))
    .sort((a, b) => b.totalSales - a.totalSales);

  const storeInsights = buildStoreInsights(summaryObj, teamSummary);

  return {
    monthKey,
    salesValueBasis,
    isSimulated,
    simulatedBolttechPct: isSimulated ? effectiveBolttechPct : null,
    summary: summaryObj,
    storeInsights,
    dailySeries,
    teamSummary,
    categorySummary,
    transactions: calculatedTransactions,
    excludedTransactions: excludedRows,
    allMonthTransactions: [...calculatedTransactions, ...excludedRows].sort((a, b) => b.date.localeCompare(a.date)),
    validation
  };
}
