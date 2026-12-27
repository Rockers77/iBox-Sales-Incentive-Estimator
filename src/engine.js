/**
 * Pure, deterministic Sales Incentive Estimation Engine.
 *
 * Guarantees:
 *  - Month isolation: only transactions inside `monthKey` (day 1..last day) are counted.
 *  - Validity: cancelled/deleted/return/non-positive transactions are excluded.
 *  - Deduplication: duplicate transaction IDs are never counted twice.
 *  - Store-target tiering: all valid transactions in the month use the store's
 *    current achievement tier (Total Store Sales / Store Target * 100%).
 *  - Full traceability: every transaction includes its exact formula breakdown.
 */

import { formatIDR, formatNumber, formatRatePercent, getDaysInMonth } from './formatters.js';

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

  const tiers = sortTiers(config.tiers || []);
  if (tiers.length === 0) {
    errors.push('Minimal harus terdapat 1 tier pencapaian target toko.');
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
      } else if (max !== null) {
        warnings.push(`Tier tertinggi "${t.label}" berhenti di ${max}%. Pencapaian ≥ ${max}% disarankan menggunakan batas atas terbuka.`);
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
      warnings.push(`Terdapat ${missingRateCells} sel rate insentif (Produk × Tipe Penjualan × Tier) yang belum diisi atau tidak valid.`);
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

  // Fallback if pct exceeds finite top bound
  const last = sorted[sorted.length - 1];
  if (pct >= Number(last.minPct)) {
    return { tier: last, index: sorted.length - 1, nextTier: null };
  }
  return { tier: null, index: -1, nextTier: sorted[0] || null };
}

export function matchProductRule(tx, products = []) {
  if (!products.length) return null;

  // 1. Direct explicit product rule assignment
  if (tx.productId) {
    const direct = products.find((p) => p.id === tx.productId);
    if (direct) return direct;
  }

  // 2. Exact product name match
  const txProdLower = String(tx.productName || '').trim().toLowerCase();
  if (txProdLower) {
    const exactName = products.find((p) => String(p.name || '').trim().toLowerCase() === txProdLower);
    if (exactName) return exactName;
  }

  // 3. Category match (prefer active rule in that category)
  const txCatLower = String(tx.category || '').trim().toLowerCase();
  if (txCatLower) {
    const byCat = products.find((p) => {
      const cats = [p.category, ...(p.matchCategories || [])]
        .filter(Boolean)
        .map((c) => String(c).trim().toLowerCase());
      return cats.includes(txCatLower);
    });
    if (byCat) return byCat;
  }

  // 4. Keyword match on product name
  if (txProdLower) {
    const byKeyword = products.find((p) =>
      (p.matchKeywords || []).some((kw) => kw && txProdLower.includes(String(kw).toLowerCase()))
    );
    if (byKeyword) return byKeyword;
  }

  // 5. Fallback "Lainnya" rule if present
  return products.find((p) => String(p.category || '').toLowerCase() === 'lainnya') || null;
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
  simulatedAchievementPct = null
}) {
  const validation = validateConfig(config);
  const salesValueBasis = config?.salesValueBasis || 'Gross';
  const storeTarget = Math.max(0, Number(config?.storeTarget) || 0);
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
      excludedRows.push({ ...tx, resolvedAmount, estimatedIncentive: 0, trace: null });
    } else {
      validRows.push({ ...tx, resolvedAmount, quantity: qty });
    }
  }

  // 3. Store total sales & achievement %
  const totalSales = validRows.reduce((acc, tx) => acc + tx.resolvedAmount, 0);
  const totalUnitsSold = validRows.reduce((acc, tx) => acc + tx.quantity, 0);
  const achievementPct = storeTarget > 0 ? (totalSales / storeTarget) * 100 : 0;
  const remainingTarget = Math.max(0, storeTarget - totalSales);
  const surplusTarget = Math.max(0, totalSales - storeTarget);

  const isSimulated = simulatedAchievementPct !== null && simulatedAchievementPct !== undefined && Number.isFinite(Number(simulatedAchievementPct));
  const effectiveAchievementPct = isSimulated ? Math.max(0, Number(simulatedAchievementPct)) : achievementPct;
  const tierResolution = resolveActiveTier(effectiveAchievementPct, tiers);
  const activeTier = tierResolution?.tier || null;
  const nextTier = tierResolution?.nextTier || null;
  const salesToNextTier = nextTier && storeTarget > 0
    ? Math.max(0, (Number(nextTier.minPct) / 100) * storeTarget - totalSales)
    : 0;

  // 4. Per-transaction incentive calculation using current store tier
  let totalEstimatedIncentive = 0;
  let unconfiguredTxCount = 0;
  const posSet = new Set();

  const calculatedTransactions = validRows.map((tx) => {
    if (tx.posNumber) posSet.add(tx.posNumber);
    const rule = matchProductRule(tx, products);
    const stObj = salesTypeMap.get(tx.salesTypeId) || { id: tx.salesTypeId || 'reguler', name: tx.salesTypeName || 'Reguler', active: true };

    let estimatedIncentive = 0;
    let appliedRate = null;
    let warning = null;
    let formulaText = '';

    if (!activeTier) {
      warning = 'Tier pencapaian target toko tidak ditemukan untuk persentase saat ini.';
      unconfiguredTxCount++;
    } else if (!rule) {
      warning = `Rule produk untuk "${tx.productName}" (${tx.category}) belum dikonfigurasi.`;
      unconfiguredTxCount++;
    } else if (rule.active === false) {
      warning = `Rule produk "${rule.name}" berstatus Nonaktif (insentif Rp 0).`;
      formulaText = `Produk nonaktif → Rp 0`;
    } else if (stObj.active === false) {
      warning = `Tipe penjualan "${stObj.name}" berstatus Nonaktif (insentif Rp 0).`;
      formulaText = `Tipe penjualan nonaktif → Rp 0`;
    } else {
      const rawRate = rule.rates?.[stObj.id]?.[activeTier.id];
      if (rawRate === undefined || rawRate === null || rawRate === '' || !Number.isFinite(Number(rawRate)) || Number(rawRate) < 0) {
        warning = `Rate belum diatur untuk ${rule.name} × ${stObj.name} × ${activeTier.label}.`;
        unconfiguredTxCount++;
        formulaText = `Rate belum diatur → Rp 0`;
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

    totalEstimatedIncentive += estimatedIncentive;

    const trace = {
      storeAchievementPct: effectiveAchievementPct,
      isSimulated,
      activeTierId: activeTier?.id || null,
      activeTierLabel: activeTier?.label || 'Tidak Ada Tier',
      productRuleId: rule?.id || null,
      productRuleName: rule?.name || 'Belum Dipetakan',
      productActive: rule ? rule.active !== false : false,
      salesTypeId: stObj.id,
      salesTypeName: stObj.name,
      basis: rule?.basis || 'revenue',
      baseValue: rule?.basis === 'unit' ? tx.quantity : tx.resolvedAmount,
      appliedRate,
      rateDisplay: appliedRate === null
        ? 'Belum diatur'
        : (rule?.basis === 'unit' ? `${formatIDR(appliedRate)} / unit` : formatRatePercent(appliedRate)),
      formulaText: formulaText || warning || '-',
      warning
    };

    return {
      ...tx,
      salesTypeName: stObj.name,
      matchedRuleName: rule?.name || null,
      estimatedIncentive,
      trace
    };
  });

  // 5. Daily trend series (Day 1 to last day of monthKey)
  const daysInMonth = getDaysInMonth(monthKey);
  const dailyMap = new Map();
  for (let d = 1; d <= daysInMonth; d++) {
    const iso = `${monthKey}-${String(d).padStart(2, '0')}`;
    dailyMap.set(iso, {
      day: d,
      date: iso,
      sales: 0,
      incentive: 0,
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
      bucket.incentive += tx.estimatedIncentive;
      bucket.transactions += 1;
      bucket.units += tx.quantity;
    }
  }
  let runningSales = 0;
  const dailySeries = Array.from(dailyMap.values()).map((d) => {
    runningSales += d.sales;
    return { ...d, cumulativeSales: runningSales };
  });

  // 6. Team Incentive Summary (seeded with configured active staff + anyone with transactions)
  const teamMap = new Map();
  for (const member of config?.teamMembers || []) {
    if (!member?.name) continue;
    teamMap.set(member.name, {
      id: member.id || member.name,
      nik: member.nik || '',
      staffName: member.name,
      position: member.position || 'Sales / ERO',
      active: member.active !== false,
      photoUrl: member.photoUrl || '',
      totalSales: 0,
      transactionCount: 0,
      unitsSold: 0,
      contributionPct: 0,
      estimatedIncentive: 0,
      byProductMap: new Map(),
      bySalesTypeMap: new Map(),
      transactions: []
    });
  }

  for (const tx of calculatedTransactions) {
    const name = tx.staffName || 'Unassigned';
    if (!teamMap.has(name)) {
      teamMap.set(name, {
        id: `ero_${name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
        nik: '',
        staffName: name,
        position: 'Sales / ERO',
        active: true,
        photoUrl: '',
        totalSales: 0,
        transactionCount: 0,
        unitsSold: 0,
        contributionPct: 0,
        estimatedIncentive: 0,
        byProductMap: new Map(),
        bySalesTypeMap: new Map(),
        transactions: []
      });
    }
    const m = teamMap.get(name);
    m.totalSales += tx.resolvedAmount;
    m.transactionCount += 1;
    m.unitsSold += tx.quantity;
    m.estimatedIncentive += tx.estimatedIncentive;
    m.transactions.push(tx);

    const pKey = tx.trace.productRuleName || tx.category || 'Lainnya';
    if (!m.byProductMap.has(pKey)) {
      m.byProductMap.set(pKey, {
        productRuleName: pKey,
        category: tx.category,
        sales: 0,
        units: 0,
        transactions: 0,
        estimatedIncentive: 0
      });
    }
    const bp = m.byProductMap.get(pKey);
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
  }

  const teamSummary = Array.from(teamMap.values())
    // Keep active staff OR anyone with transactions in the selected month
    .filter((m) => m.active || m.transactionCount > 0)
    .map((m) => ({
      id: m.id,
      nik: m.nik,
      staffName: m.staffName,
      position: m.position,
      active: m.active,
      photoUrl: m.photoUrl,
      totalSales: m.totalSales,
      transactionCount: m.transactionCount,
      unitsSold: m.unitsSold,
      contributionPct: totalSales > 0 ? (m.totalSales / totalSales) * 100 : 0,
      estimatedIncentive: m.estimatedIncentive,
      byProduct: Array.from(m.byProductMap.values()).sort((a, b) => b.estimatedIncentive - a.estimatedIncentive),
      bySalesType: Array.from(m.bySalesTypeMap.values()).sort((a, b) => b.estimatedIncentive - a.estimatedIncentive),
      transactions: m.transactions.sort((a, b) => b.date.localeCompare(a.date))
    }))
    .sort((a, b) => b.estimatedIncentive - a.estimatedIncentive || b.totalSales - a.totalSales);

  // 7. Category & Sales Type Summaries
  const catMap = new Map();
  const stSummaryMap = new Map();

  for (const tx of calculatedTransactions) {
    const cat = tx.category || 'Lainnya';
    if (!catMap.has(cat)) {
      catMap.set(cat, { category: cat, totalSales: 0, unitsSold: 0, transactionCount: 0, estimatedIncentive: 0, sharePct: 0 });
    }
    const c = catMap.get(cat);
    c.totalSales += tx.resolvedAmount;
    c.unitsSold += tx.quantity;
    c.transactionCount += 1;
    c.estimatedIncentive += tx.estimatedIncentive;

    const stId = tx.trace.salesTypeId;
    if (!stSummaryMap.has(stId)) {
      stSummaryMap.set(stId, {
        salesTypeId: stId,
        salesTypeName: tx.trace.salesTypeName,
        totalSales: 0,
        unitsSold: 0,
        transactionCount: 0,
        estimatedIncentive: 0,
        sharePct: 0
      });
    }
    const st = stSummaryMap.get(stId);
    st.totalSales += tx.resolvedAmount;
    st.unitsSold += tx.quantity;
    st.transactionCount += 1;
    st.estimatedIncentive += tx.estimatedIncentive;
  }

  const categorySummary = Array.from(catMap.values())
    .map((c) => ({ ...c, sharePct: totalSales > 0 ? (c.totalSales / totalSales) * 100 : 0 }))
    .sort((a, b) => b.totalSales - a.totalSales);

  const salesTypeSummary = Array.from(stSummaryMap.values())
    .map((st) => ({ ...st, sharePct: totalSales > 0 ? (st.totalSales / totalSales) * 100 : 0 }))
    .sort((a, b) => b.totalSales - a.totalSales);

  return {
    monthKey,
    salesValueBasis,
    isSimulated,
    simulatedAchievementPct: isSimulated ? effectiveAchievementPct : null,
    summary: {
      totalSales,
      storeTarget,
      achievementPct,
      effectiveAchievementPct,
      remainingTarget,
      surplusTarget,
      totalEstimatedIncentive,
      validTransactionCount: calculatedTransactions.length,
      excludedTransactionCount: excludedRows.length,
      duplicateCount,
      uniquePosCount: posSet.size,
      totalUnitsSold,
      activeTier,
      nextTier,
      salesToNextTier,
      unconfiguredTxCount
    },
    dailySeries,
    teamSummary,
    categorySummary,
    salesTypeSummary,
    transactions: calculatedTransactions,
    excludedTransactions: excludedRows,
    allMonthTransactions: [...calculatedTransactions, ...excludedRows].sort((a, b) => b.date.localeCompare(a.date)),
    validation
  };
}
