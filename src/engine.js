/**
 * Pure, deterministic Sales Incentive Estimation Engine (Staff-Centric).
 *
 * Rules:
 *  - Active 5 incentive categories: iPhone (Rp/unit), iPad (Rp/unit), MacBook (Rp/unit),
 *    Aksesoris incl. Apple Watch & lainnya (% revenue), Bolttech (% revenue tiered by
 *    Store Bolttech Achievement %).
 *  - Non-eligible products (e.g., Operator) are cleanly excluded from incentive calculation.
 *  - Per-staff estimation focus: computes complete individual staff breakdowns, daily series,
 *    and Bolttech tier simulations without emphasizing a store-wide accumulated incentive total.
 */

import { formatIDR, formatNumber, formatRatePercent, getDaysInMonth } from './formatters.js';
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
      warnings.push(`Tier terendah dimulai dari ${tiers[0].minPct}%. Pencapaian di bawah ${tiers[0].minPct}% tidak akan mendapat tier.`);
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
      warnings.push(`Terdapat ${missingRateCells} sel rate insentif (Produk × Tipe Penjualan × Tier) yang belum diisi.`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings
  };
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

/**
 * Matches a transaction strictly against configured incentive products.
 * Returns null for non-eligible products (e.g., Operator) so they are excluded
 * cleanly without generating bogus incentives.
 */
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

export function calculateMonthEstimate({
  monthKey,
  transactions = [],
  config,
  simulatedBolttechPct = null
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

  // 2. Separate valid vs excluded (cancelled / deleted / negative returns)
  const validRows = [];
  const excludedRows = [];

  for (const tx of monthTransactions) {
    const resolvedAmount = getTransactionSalesAmount(tx, salesValueBasis);
    const qty = Number(tx.quantity) || 0;
    const isExcluded =
      tx.deleted === true ||
      tx.status === 'cancelled' ||
      tx.status === 'deleted' ||
      qty <= 0 ||
      resolvedAmount < 0;

    if (isExcluded) {
      excludedRows.push({ ...tx, resolvedAmount, eligible: false, estimatedIncentive: 0, trace: null });
    } else {
      const matchedRule = matchProductRule(tx, products);
      validRows.push({ ...tx, resolvedAmount, quantity: qty, matchedRule });
    }
  }

  // 3. Store Overall Sales & Store Bolttech Achievement %
  const totalSales = validRows.reduce((acc, tx) => acc + tx.resolvedAmount, 0);
  const totalUnitsSold = validRows.reduce((acc, tx) => acc + tx.quantity, 0);
  const achievementPct = storeTarget > 0 ? (totalSales / storeTarget) * 100 : 0;
  const remainingTarget = Math.max(0, storeTarget - totalSales);
  const surplusTarget = Math.max(0, totalSales - storeTarget);

  // Store Bolttech Sales (all valid Bolttech transactions across the store)
  const bolttechRows = validRows.filter(
    (tx) => tx.matchedRule?.id === 'prod_bolttech' || String(tx.category || '').toLowerCase() === 'bolttech'
  );
  const bolttechStoreSales = bolttechRows.reduce((acc, tx) => acc + tx.resolvedAmount, 0);
  const bolttechStoreUnits = bolttechRows.reduce((acc, tx) => acc + tx.quantity, 0);
  const bolttechAchievementPct = bolttechTarget > 0 ? (bolttechStoreSales / bolttechTarget) * 100 : 0;
  const bolttechRemaining = Math.max(0, bolttechTarget - bolttechStoreSales);

  const isSimulated = simulatedBolttechPct !== null && simulatedBolttechPct !== undefined && Number.isFinite(Number(simulatedBolttechPct));
  const effectiveBolttechPct = isSimulated ? Math.max(0, Number(simulatedBolttechPct)) : bolttechAchievementPct;
  const tierResolution = resolveActiveTier(effectiveBolttechPct, tiers);
  const activeTier = tierResolution?.tier || null;
  const nextTier = tierResolution?.nextTier || null;
  const bolttechSalesToNextTier = nextTier && bolttechTarget > 0
    ? Math.max(0, (Number(nextTier.minPct) / 100) * bolttechTarget - bolttechStoreSales)
    : 0;

  // Determine headline Bolttech active rate for UI display
  const bolttechRule = products.find((p) => p.id === 'prod_bolttech' || String(p.category || '').toLowerCase() === 'bolttech');
  const activeBolttechRate = bolttechRule && activeTier
    ? Number(bolttechRule.rates?.reguler?.[activeTier.id] ?? Object.values(bolttechRule.rates || {})[0]?.[activeTier.id] ?? 0)
    : 0;

  // 4. Per-transaction incentive calculation
  let eligibleTransactionCount = 0;
  let nonEligibleTransactionCount = 0;
  let unconfiguredTxCount = 0;
  let coreUnits = { iPhone: 0, iPad: 0, MacBook: 0 };
  const posSet = new Set();

  const calculatedTransactions = validRows.map((tx) => {
    if (tx.posNumber) posSet.add(tx.posNumber);
    const rule = tx.matchedRule;
    const stObj = salesTypeMap.get(tx.salesTypeId) || { id: tx.salesTypeId || 'reguler', name: tx.salesTypeName || 'Reguler', active: true };

    if (rule) {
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
      eligibleTransactionCount++;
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
          formulaText = `${formatIDR(tx.resolvedAmount)} × ${formatRatePercent(appliedRate)} = ${formatIDR(estimatedIncentive)}`;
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

  // 5. Daily trend series (Store sales by day)
  const daysInMonth = getDaysInMonth(monthKey);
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
      bucket.sales += tx.resolvedAmount;
      if (tx.trace.productCategory === 'Bolttech') bucket.bolttechSales += tx.resolvedAmount;
      bucket.transactions += 1;
      bucket.units += tx.quantity;
    }
  }
  let runningSales = 0;
  const dailySeries = Array.from(dailyMap.values()).map((d) => {
    runningSales += d.sales;
    return { ...d, cumulativeSales: runningSales };
  });

  // 6. Staff-Centric Incentive Summary (with per-staff daily series & 5-category cards)
  const teamMap = new Map();
  const orderedProductCategories = products.filter((p) => p.active !== false).map((p) => p.category);

  function createEmptyStaffDaily() {
    const map = new Map();
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${monthKey}-${String(d).padStart(2, '0')}`;
      map.set(iso, {
        day: d,
        date: iso,
        sales: 0,
        incentive: 0,
        cumulativeIncentive: 0,
        units: 0,
        transactions: 0,
        coreIncentive: 0,
        aksesorisIncentive: 0,
        bolttechIncentive: 0
      });
    }
    return map;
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
    return {
      id: member.id || member.name,
      nik: member.nik || '',
      staffName: member.name,
      position: member.position || 'Sales / ERO',
      active: member.active !== false,
      photoUrl: resolveStaffPhotoUrl(member.name, member.photoUrl),
      totalSales: 0,
      eligibleSales: 0,
      transactionCount: 0,
      eligibleTxCount: 0,
      unitsSold: 0,
      contributionPct: 0,
      estimatedIncentive: 0,
      coreIncentive: 0,
      aksesorisIncentive: 0,
      bolttechIncentive: 0,
      bolttechRevenue: 0,
      bolttechUnits: 0,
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
    m.totalSales += tx.resolvedAmount;
    m.transactionCount += 1;
    m.unitsSold += tx.quantity;
    m.transactions.push(tx);

    if (tx.eligible) {
      m.eligibleSales += tx.resolvedAmount;
      m.eligibleTxCount += 1;
      m.estimatedIncentive += tx.estimatedIncentive;

      const cat = tx.trace.productCategory;
      if (['iPhone', 'iPad', 'MacBook'].includes(cat)) m.coreIncentive += tx.estimatedIncentive;
      else if (cat === 'Aksesoris') m.aksesorisIncentive += tx.estimatedIncentive;
      else if (cat === 'Bolttech') {
        m.bolttechIncentive += tx.estimatedIncentive;
        m.bolttechRevenue += tx.resolvedAmount;
        m.bolttechUnits += tx.quantity;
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
      bp.transactions += 1;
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
      bst.transactions += 1;
      bst.estimatedIncentive += tx.estimatedIncentive;

      const dBucket = m.dailyMap.get(tx.date);
      if (dBucket) {
        dBucket.sales += tx.resolvedAmount;
        dBucket.incentive += tx.estimatedIncentive;
        dBucket.units += tx.quantity;
        dBucket.transactions += 1;
        if (['iPhone', 'iPad', 'MacBook'].includes(cat)) dBucket.coreIncentive += tx.estimatedIncentive;
        else if (cat === 'Aksesoris') dBucket.aksesorisIncentive += tx.estimatedIncentive;
        else if (cat === 'Bolttech') dBucket.bolttechIncentive += tx.estimatedIncentive;
      }
    }
  }

  const teamSummary = Array.from(teamMap.values())
    .filter((m) => m.active || m.transactionCount > 0)
    .map((m) => {
      let runningInc = 0;
      const staffDailySeries = Array.from(m.dailyMap.values()).map((d) => {
        runningInc += d.incentive;
        return { ...d, cumulativeIncentive: runningInc };
      });

      // Compute Bolttech tier what-if table for this individual staff
      const bolttechTierScenarios = tiers.map((t) => {
        const rate = bolttechRule ? Number(bolttechRule.rates?.reguler?.[t.id] ?? 0) : 0;
        const projBolttech = m.bolttechRevenue * (rate / 100);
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

      return {
        id: m.id,
        nik: m.nik,
        staffName: m.staffName,
        position: m.position,
        active: m.active,
        photoUrl: m.photoUrl,
        totalSales: m.totalSales,
        eligibleSales: m.eligibleSales,
        transactionCount: m.transactionCount,
        eligibleTxCount: m.eligibleTxCount,
        unitsSold: m.unitsSold,
        contributionPct: totalSales > 0 ? (m.totalSales / totalSales) * 100 : 0,
        estimatedIncentive: m.estimatedIncentive,
        coreIncentive: m.coreIncentive,
        aksesorisIncentive: m.aksesorisIncentive,
        bolttechIncentive: m.bolttechIncentive,
        bolttechRevenue: m.bolttechRevenue,
        bolttechUnits: m.bolttechUnits,
        bolttechTierScenarios,
        dailySeries: staffDailySeries,
        byProduct,
        bySalesType: Array.from(m.bySalesTypeMap.values()).sort((a, b) => b.estimatedIncentive - a.estimatedIncentive),
        transactions: m.transactions.sort((a, b) => b.date.localeCompare(a.date))
      };
    })
    .sort((a, b) => b.estimatedIncentive - a.estimatedIncentive || b.totalSales - a.totalSales);

  // 7. Category Summary (focused on the 5 active incentive categories)
  const catMap = new Map();
  for (const p of products.filter((x) => x.active !== false)) {
    catMap.set(p.category, {
      category: p.category,
      totalSales: 0,
      unitsSold: 0,
      transactionCount: 0,
      sharePct: 0
    });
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

  const categorySummary = Array.from(catMap.values())
    .map((c) => ({ ...c, sharePct: eligibleTotalSales > 0 ? (c.totalSales / eligibleTotalSales) * 100 : 0 }))
    .sort((a, b) => b.totalSales - a.totalSales);

  return {
    monthKey,
    salesValueBasis,
    isSimulated,
    simulatedBolttechPct: isSimulated ? effectiveBolttechPct : null,
    summary: {
      totalSales,
      eligibleTotalSales,
      storeTarget,
      achievementPct,
      remainingTarget,
      surplusTarget,
      bolttechStoreSales,
      bolttechStoreUnits,
      bolttechTarget,
      bolttechAchievementPct,
      effectiveBolttechPct,
      bolttechRemaining,
      activeBolttechRate,
      bolttechSalesToNextTier,
      validTransactionCount: calculatedTransactions.length,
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
    },
    dailySeries,
    teamSummary,
    categorySummary,
    transactions: calculatedTransactions,
    excludedTransactions: excludedRows,
    allMonthTransactions: [...calculatedTransactions, ...excludedRows].sort((a, b) => b.date.localeCompare(a.date)),
    validation
  };
}
