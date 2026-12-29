/**
 * Minimalist, high-DPI Interactive SVG Charts tailored to Apple's visual language.
 * Includes:
 *  - Staff Daily Incentive Trend (Harian Stacked / Kumulatif)
 *  - Staff Daily Actual Sales Trend (Harian with Avg line / Kumulatif)
 *  - Staff 5-Category Incentive Mix Donut
 *  - Staff 4-Tier Bolttech Projection Bars (clickable live simulator)
 *  - Staff Comparison Stacked Bars
 */

import {
  escapeHtml,
  formatCompactIDR,
  formatDateID,
  formatIDR,
  formatNumber,
  formatPercent,
  formatRatePercent
} from './formatters.js';

const CATEGORY_COLORS = {
  iPhone: '#0071e3',
  iPad: '#4f9cf9',
  MacBook: '#1d1d1f',
  Aksesoris: '#6e6e73',
  Bolttech: '#1d7a46'
};

const FALLBACK_PALETTE = ['#0071e3', '#3a3a3c', '#636366', '#8e8e93', '#4f9cf9', '#aeaeb2'];

export function getCategoryColor(categoryOrIndex, fallbackIdx = 0) {
  if (typeof categoryOrIndex === 'string' && CATEGORY_COLORS[categoryOrIndex]) {
    return CATEGORY_COLORS[categoryOrIndex];
  }
  const idx = typeof categoryOrIndex === 'number' ? categoryOrIndex : fallbackIdx;
  return FALLBACK_PALETTE[idx % FALLBACK_PALETTE.length];
}

/**
 * Interactive Staff Daily Incentive Trend Chart (Harian Stacked Core/Aksesoris/Bolttech OR Kumulatif).
 */
export function renderStaffDailyIncentiveChart(staffDaily = [], { mode = 'daily' } = {}) {
  if (!staffDaily.length) {
    return '<div class="empty-state"><p>Belum ada data harian untuk staff ini.</p></div>';
  }

  const W = 620;
  const H = 220;
  const pad = { top: 16, right: 16, bottom: 28, left: 66 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const pickVal = (d) => (mode === 'cumulative' ? d.cumulativeIncentive : d.incentive);
  const maxY = Math.max(...staffDaily.map(pickVal), 1) * 1.15;
  const n = staffDaily.length;
  const xFor = (i) => pad.left + (n === 1 ? plotW / 2 : (i / (n - 1)) * plotW);
  const yFor = (v) => pad.top + plotH - (Math.max(0, v) / maxY) * plotH;

  const gridLines = [0, 0.33, 0.66, 1].map((frac) => {
    const val = maxY * frac;
    const y = yFor(val);
    return `
      <line x1="${pad.left}" y1="${y.toFixed(1)}" x2="${W - pad.right}" y2="${y.toFixed(1)}"
            stroke="rgba(0,0,0,0.06)" stroke-width="1" />
      <text x="${pad.left - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end"
            font-size="10.5" fill="#86868b" class="tabular">${escapeHtml(formatCompactIDR(val))}</text>
    `;
  }).join('');

  const xTicks = staffDaily
    .map((d, i) => ({ d, i }))
    .filter(({ d, i }) => i === 0 || i === n - 1 || (d.day % 5 === 0 && n - 1 - i >= 2))
    .map(({ d, i }) => `<text x="${xFor(i).toFixed(1)}" y="${H - 7}" text-anchor="middle" font-size="10.5" fill="#86868b" class="tabular">${d.day}</text>`)
    .join('');

  let seriesSvg = '';
  if (mode === 'cumulative') {
    const linePath = staffDaily.map((d, i) => `${i === 0 ? 'M' : 'L'}${xFor(i).toFixed(1)},${yFor(d.cumulativeIncentive).toFixed(1)}`).join(' ');
    const areaPath = `${linePath} L${xFor(n - 1).toFixed(1)},${(pad.top + plotH).toFixed(1)} L${xFor(0).toFixed(1)},${(pad.top + plotH).toFixed(1)} Z`;
    seriesSvg = `
      <defs>
        <linearGradient id="staffIncGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#0071e3" stop-opacity="0.18" />
          <stop offset="100%" stop-color="#0071e3" stop-opacity="0.01" />
        </linearGradient>
      </defs>
      <path d="${areaPath}" fill="url(#staffIncGrad)" />
      <path d="${linePath}" fill="none" stroke="#0071e3" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
    `;
  } else {
    const barW = Math.max(6, Math.min(16, (plotW / n) - 3.5));
    seriesSvg = staffDaily.map((d, i) => {
      const x = xFor(i) - barW / 2;
      const base = pad.top + plotH;
      const hCore = (Math.max(0, d.coreIncentive) / maxY) * plotH;
      const hAcc = (Math.max(0, d.aksesorisIncentive) / maxY) * plotH;
      const hBolt = (Math.max(0, d.bolttechIncentive) / maxY) * plotH;
      const yCore = base - hCore;
      const yAcc = yCore - hAcc;
      const yBolt = yAcc - hBolt;
      if (d.incentive <= 0) {
        return `<rect x="${x.toFixed(1)}" y="${(base - 2).toFixed(1)}" width="${barW.toFixed(1)}" height="2" rx="1" fill="${d.incentive < 0 ? 'rgba(180,83,9,0.45)' : 'rgba(0,0,0,0.06)'}" />`;
      }
      return `
        ${hCore > 0 ? `<rect x="${x.toFixed(1)}" y="${yCore.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(1.5, hCore).toFixed(1)}" rx="2" fill="#0071e3" />` : ''}
        ${hAcc > 0 ? `<rect x="${x.toFixed(1)}" y="${yAcc.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(1.5, hAcc).toFixed(1)}" rx="2" fill="#6e6e73" />` : ''}
        ${hBolt > 0 ? `<rect x="${x.toFixed(1)}" y="${yBolt.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(1.5, hBolt).toFixed(1)}" rx="2" fill="#1d7a46" />` : ''}
      `;
    }).join('');
  }

  const colW = plotW / n;
  const hoverTargets = staffDaily.map((d, i) => {
    const cx = xFor(i);
    const cy = yFor(pickVal(d));
    const tipData = escapeHtml(JSON.stringify({
      title: formatDateID(d.date),
      rows: [
        ['Est. Insentif Hari Ini', formatIDR(d.incentive)],
        ['Core (iPhone/iPad/Mac)', formatIDR(d.coreIncentive)],
        ['Aksesoris (+Watch)', formatIDR(d.aksesorisIncentive)],
        ['Bolttech', formatIDR(d.bolttechIncentive)],
        ['Kumulatif Insentif', formatIDR(d.cumulativeIncentive)]
      ]
    }));
    return `
      <g class="chart-hover-col" data-tooltip="${tipData}">
        <rect x="${(cx - colW / 2).toFixed(1)}" y="${pad.top}" width="${colW.toFixed(1)}" height="${plotH}" fill="transparent" style="cursor:pointer" />
        ${mode === 'cumulative' && d.incentive > 0
          ? `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="3.2" fill="#ffffff" stroke="#0071e3" stroke-width="2" />`
          : ''}
      </g>
    `;
  }).join('');

  const legend = mode === 'daily'
    ? `<div style="display:flex;gap:14px;font-size:11.5px;color:#6e6e73;margin-top:8px;flex-wrap:wrap;">
         <span style="display:inline-flex;align-items:center;gap:5px;"><span class="cat-dot" style="background:#0071e3"></span>Core (Per Unit)</span>
         <span style="display:inline-flex;align-items:center;gap:5px;"><span class="cat-dot" style="background:#6e6e73"></span>Aksesoris (1%)</span>
         <span style="display:inline-flex;align-items:center;gap:5px;"><span class="cat-dot" style="background:#1d7a46"></span>Bolttech (Tier Toko)</span>
       </div>`
    : `<div style="display:flex;gap:14px;font-size:11.5px;color:#6e6e73;margin-top:8px;">
         <span style="display:inline-flex;align-items:center;gap:6px;"><span style="width:12px;height:2.5px;background:#0071e3;border-radius:2px;"></span>Akumulasi Estimasi Insentif</span>
       </div>`;

  return `
    <div class="chart-container">
      <svg class="chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Grafik Daily Trend Insentif Staff">
        ${gridLines}
        ${seriesSvg}
        ${xTicks}
        ${hoverTargets}
      </svg>
      ${legend}
    </div>
  `;
}

/**
 * Interactive Staff Daily Actual Sales Chart (Harian with Avg line OR Kumulatif).
 */
export function renderStaffDailySalesChart(staffDaily = [], { mode = 'daily', avgDailySales = 0 } = {}) {
  if (!staffDaily.length) {
    return '<div class="empty-state"><p>Belum ada data penjualan harian untuk staff ini.</p></div>';
  }

  const W = 620;
  const H = 220;
  const pad = { top: 16, right: 16, bottom: 28, left: 66 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const pickVal = (d) => (mode === 'cumulative' ? d.cumulativeSales : d.actualSales);
  const maxY = Math.max(...staffDaily.map(pickVal), mode === 'daily' ? avgDailySales : 0, 1) * 1.15;
  const n = staffDaily.length;
  const xFor = (i) => pad.left + (n === 1 ? plotW / 2 : (i / (n - 1)) * plotW);
  const yFor = (v) => pad.top + plotH - (Math.max(0, v) / maxY) * plotH;

  const gridLines = [0, 0.33, 0.66, 1].map((frac) => {
    const val = maxY * frac;
    const y = yFor(val);
    return `
      <line x1="${pad.left}" y1="${y.toFixed(1)}" x2="${W - pad.right}" y2="${y.toFixed(1)}"
            stroke="rgba(0,0,0,0.06)" stroke-width="1" />
      <text x="${pad.left - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end"
            font-size="10.5" fill="#86868b" class="tabular">${escapeHtml(formatCompactIDR(val))}</text>
    `;
  }).join('');

  const xTicks = staffDaily
    .map((d, i) => ({ d, i }))
    .filter(({ d, i }) => i === 0 || i === n - 1 || (d.day % 5 === 0 && n - 1 - i >= 2))
    .map(({ d, i }) => `<text x="${xFor(i).toFixed(1)}" y="${H - 7}" text-anchor="middle" font-size="10.5" fill="#86868b" class="tabular">${d.day}</text>`)
    .join('');

  let seriesSvg = '';
  if (mode === 'cumulative') {
    const linePath = staffDaily.map((d, i) => `${i === 0 ? 'M' : 'L'}${xFor(i).toFixed(1)},${yFor(d.cumulativeSales).toFixed(1)}`).join(' ');
    const areaPath = `${linePath} L${xFor(n - 1).toFixed(1)},${(pad.top + plotH).toFixed(1)} L${xFor(0).toFixed(1)},${(pad.top + plotH).toFixed(1)} Z`;
    seriesSvg = `
      <defs>
        <linearGradient id="staffSalesGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#1d1d1f" stop-opacity="0.14" />
          <stop offset="100%" stop-color="#1d1d1f" stop-opacity="0.01" />
        </linearGradient>
      </defs>
      <path d="${areaPath}" fill="url(#staffSalesGrad)" />
      <path d="${linePath}" fill="none" stroke="#1d1d1f" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
    `;
  } else {
    const barW = Math.max(6, Math.min(16, (plotW / n) - 3.5));
    const bars = staffDaily.map((d, i) => {
      const x = xFor(i) - barW / 2;
      const y = yFor(d.actualSales);
      const h = Math.max(d.actualSales > 0 ? 2 : 0, pad.top + plotH - y);
      const isAboveAvg = avgDailySales > 0 && d.actualSales >= avgDailySales;
      return `
        <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}"
              rx="3" fill="${d.actualSales > 0 ? (isAboveAvg ? '#1d1d1f' : '#8e8e93') : 'rgba(0,0,0,0.06)'}" />
      `;
    }).join('');

    const avgLine = avgDailySales > 0
      ? `<line x1="${pad.left}" y1="${yFor(avgDailySales).toFixed(1)}" x2="${W - pad.right}" y2="${yFor(avgDailySales).toFixed(1)}"
               stroke="#0071e3" stroke-width="1.4" stroke-dasharray="4 4" />`
      : '';

    seriesSvg = `${bars}${avgLine}`;
  }

  const colW = plotW / n;
  const hoverTargets = staffDaily.map((d, i) => {
    const cx = xFor(i);
    const cy = yFor(pickVal(d));
    const dayAr = d.coreUnits > 0 ? `${formatPercent((d.bolttechUnits / d.coreUnits) * 100, 1)} (${d.bolttechUnits}/${d.coreUnits})` : '-';
    const tipData = escapeHtml(JSON.stringify({
      title: formatDateID(d.date),
      rows: [
        ['Sales Actual Hari Ini', formatIDR(d.actualSales)],
        ['Kumulatif Sales MtD', formatIDR(d.cumulativeSales)],
        ['Transaksi / Unit', `${formatNumber(d.transactions)} trx · ${formatNumber(d.units)} unit`],
        ['Core / Bolttech', `${formatNumber(d.coreUnits)} device · ${formatNumber(d.bolttechUnits)} Bolttech`],
        ['AR Bolttech Hari Ini', dayAr]
      ]
    }));
    return `
      <g class="chart-hover-col" data-tooltip="${tipData}">
        <rect x="${(cx - colW / 2).toFixed(1)}" y="${pad.top}" width="${colW.toFixed(1)}" height="${plotH}" fill="transparent" style="cursor:pointer" />
        ${mode === 'cumulative' && d.actualSales > 0
          ? `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="3.2" fill="#ffffff" stroke="#1d1d1f" stroke-width="2" />`
          : ''}
      </g>
    `;
  }).join('');

  const legend = mode === 'daily'
    ? `<div style="display:flex;gap:14px;font-size:11.5px;color:#6e6e73;margin-top:8px;flex-wrap:wrap;">
         <span style="display:inline-flex;align-items:center;gap:5px;"><span class="cat-dot" style="background:#1d1d1f"></span>Di atas rata-rata harian</span>
         <span style="display:inline-flex;align-items:center;gap:5px;"><span class="cat-dot" style="background:#8e8e93"></span>Di bawah rata-rata</span>
         <span style="display:inline-flex;align-items:center;gap:6px;"><span style="width:12px;height:0;border-top:1.5px dashed #0071e3;"></span>Rata-rata (${formatCompactIDR(avgDailySales)})</span>
       </div>`
    : `<div style="display:flex;gap:14px;font-size:11.5px;color:#6e6e73;margin-top:8px;">
         <span style="display:inline-flex;align-items:center;gap:6px;"><span style="width:12px;height:2.5px;background:#1d1d1f;border-radius:2px;"></span>Kumulatif Actual Sales Staff</span>
       </div>`;

  return `
    <div class="chart-container">
      <svg class="chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Grafik Daily Sales Actual Staff">
        ${gridLines}
        ${seriesSvg}
        ${xTicks}
        ${hoverTargets}
      </svg>
      ${legend}
    </div>
  `;
}

/**
 * Interactive 5-Product Incentive Mix Donut for an individual staff member.
 */
export function renderStaffIncentiveMixChart(byProduct = [], totalIncentive = 0) {
  const nonZero = byProduct.filter((p) => p.estimatedIncentive > 0);
  if (!nonZero.length || totalIncentive <= 0) {
    return '<div class="empty-state" style="padding:28px 16px;"><p>Belum ada estimasi insentif untuk staff ini pada periode ini.</p></div>';
  }

  const size = 160;
  const cx = size / 2;
  const cy = size / 2;
  const r = 60;
  const strokeW = 19;
  const C = 2 * Math.PI * r;

  let offset = 0;
  const circles = nonZero.map((seg, i) => {
    const frac = Math.max(0, seg.estimatedIncentive / totalIncentive);
    const len = frac * C;
    const dash = `${Math.max(0, len - 1.5).toFixed(2)} ${(C - Math.max(0, len - 1.5)).toFixed(2)}`;
    const dashOffset = (-offset).toFixed(2);
    offset += len;
    const color = getCategoryColor(seg.category, i);
    const share = (seg.estimatedIncentive / totalIncentive) * 100;
    const tipData = escapeHtml(JSON.stringify({
      title: seg.category,
      rows: [
        ['Estimasi Insentif', formatIDR(seg.estimatedIncentive)],
        ['Porsi Insentif', formatPercent(share, 1)],
        ['Basis & Rate', `${seg.basis === 'unit' ? `${formatNumber(seg.units)} unit` : formatIDR(seg.sales)} · ${seg.rateDisplay}`]
      ]
    }));
    return `
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${color}" stroke-width="${strokeW}"
              stroke-dasharray="${dash}" stroke-dashoffset="${dashOffset}"
              transform="rotate(-90 ${cx} ${cy})" class="chart-hover-col" data-tooltip="${tipData}"
              style="cursor:pointer" />
    `;
  }).join('');

  const legendRows = byProduct.map((seg, i) => {
    const share = totalIncentive > 0 ? (seg.estimatedIncentive / totalIncentive) * 100 : 0;
    return `
      <div class="cat-row">
        <span class="cat-dot" style="background:${getCategoryColor(seg.category, i)}"></span>
        <div style="min-width:0">
          <div class="cat-name">${escapeHtml(seg.category)}</div>
          <div class="cat-sub tabular">${seg.basis === 'unit' ? `${formatNumber(seg.units)} unit × ${seg.rateDisplay}` : `${formatCompactIDR(seg.sales)} × ${seg.rateDisplay}`}</div>
        </div>
        <div class="cat-right tabular">
          <div style="font-weight:600;color:var(--text-primary)">${formatIDR(seg.estimatedIncentive)}</div>
          <div class="cat-sub">${formatPercent(share, 1)}</div>
        </div>
      </div>
    `;
  }).join('');

  return `
    <div class="cat-layout">
      <div style="display:flex;justify-content:center;">
        <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" role="img" aria-label="Komposisi insentif staff per produk">
          <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#f0f0f3" stroke-width="${strokeW}" />
          ${circles}
          <text x="${cx}" y="${cy - 5}" text-anchor="middle" font-size="10.5" fill="#86868b">Est. Pribadi</text>
          <text x="${cx}" y="${cy + 13}" text-anchor="middle" font-size="13.5" font-weight="700" fill="#0071e3" class="tabular">${escapeHtml(formatCompactIDR(totalIncentive))}</text>
        </svg>
      </div>
      <div class="cat-legend">${legendRows}</div>
    </div>
  `;
}

/**
 * Interactive 4-Tier Bolttech What-If Bar Chart for an individual staff member.
 */
export function renderStaffBolttechTierChart(scenarios = [], bolttechRevenue = 0) {
  if (!scenarios.length) return '';
  const maxVal = Math.max(...scenarios.map((s) => s.projectedBolttechIncentive), 1);

  return `
    <div class="bolttech-tier-grid">
      ${scenarios.map((s) => {
        const pctH = Math.max(s.projectedBolttechIncentive > 0 ? 12 : 4, (s.projectedBolttechIncentive / maxVal) * 100);
        const simPct = s.tierId === 'tier_1' ? 80 : s.tierId === 'tier_2' ? 95 : s.tierId === 'tier_3' ? 112 : 120;
        const tipData = escapeHtml(JSON.stringify({
          title: `Tier Bolttech Toko: ${s.tierLabel}`,
          rows: [
            ['Rate Bolttech', formatRatePercent(s.rate)],
            ['Revenue Bolttech Staff', formatIDR(bolttechRevenue)],
            ['Est. Insentif Bolttech', formatIDR(s.projectedBolttechIncentive)],
            ['Est. Total Insentif Staff', formatIDR(s.projectedTotalIncentive)]
          ]
        }));
        return `
          <button class="bolttech-tier-card ${s.isActive ? 'active' : ''} chart-hover-col"
                  data-action="simulate-bolttech-tier" data-pct="${simPct}" data-tooltip="${tipData}">
            <div class="bolttech-tier-top">
              <span class="badge ${s.isActive ? 'badge-accent' : 'badge-neutral'}">${escapeHtml(formatRatePercent(s.rate))}</span>
              ${s.isActive ? '<span style="font-size:11px;font-weight:600;color:var(--accent);">Aktif</span>' : ''}
            </div>
            <div class="bolttech-bar-stage">
              <div class="bolttech-bar-fill ${s.isActive ? 'active' : ''}" style="height:${pctH.toFixed(1)}%"></div>
            </div>
            <div class="bolttech-tier-val tabular">${formatIDR(s.projectedBolttechIncentive)}</div>
            <div class="bolttech-tier-label">${escapeHtml(s.tierLabel)}</div>
          </button>
        `;
      }).join('')}
    </div>
  `;
}

/**
 * Interactive Horizontal Stacked Comparison Chart across staff (NO store total sum!).
 */
export function renderStaffComparisonChart(teamSummary = []) {
  if (!teamSummary.length) return '';
  const maxInc = Math.max(...teamSummary.map((m) => m.estimatedIncentive), 1);

  return `
    <div class="stack-lg" style="gap:12px;">
      <div style="display:flex;gap:14px;font-size:12px;color:var(--text-secondary);flex-wrap:wrap;">
        <span style="display:inline-flex;align-items:center;gap:6px;"><span class="cat-dot" style="background:#0071e3"></span>Core (iPhone · iPad · MacBook)</span>
        <span style="display:inline-flex;align-items:center;gap:6px;"><span class="cat-dot" style="background:#6e6e73"></span>Aksesoris (+Watch)</span>
        <span style="display:inline-flex;align-items:center;gap:6px;"><span class="cat-dot" style="background:#1d7a46"></span>Bolttech</span>
      </div>
      ${teamSummary.map((m) => {
        const wCore = (m.coreIncentive / maxInc) * 100;
        const wAcc = (m.aksesorisIncentive / maxInc) * 100;
        const wBolt = (m.bolttechIncentive / maxInc) * 100;
        const tipData = escapeHtml(JSON.stringify({
          title: m.staffName,
          rows: [
            ['Estimasi Pribadi', formatIDR(m.estimatedIncentive)],
            ['Core (Per Unit)', formatIDR(m.coreIncentive)],
            ['Aksesoris (1%)', formatIDR(m.aksesorisIncentive)],
            ['Bolttech (Tier Toko)', formatIDR(m.bolttechIncentive)],
            ['AR Bolttech', `${formatPercent(m.arBolttechPct, 1)} (${m.bolttechUnits}/${m.coreDeviceUnits})`]
          ]
        }));
        return `
          <div class="compare-row chart-hover-col" data-action="select-staff-spotlight" data-staff="${escapeHtml(m.staffName)}" data-tooltip="${tipData}" role="button" tabindex="0">
            <div class="compare-head">
              <span style="font-weight:600;font-size:13.5px;color:var(--text-primary)">${escapeHtml(m.staffName)}</span>
              <strong class="tabular" style="color:var(--accent);font-size:14px;">${formatIDR(m.estimatedIncentive)}</strong>
            </div>
            <div class="stacked-track">
              ${wCore > 0 ? `<div class="stacked-seg" style="width:${wCore.toFixed(2)}%;background:#0071e3;"></div>` : ''}
              ${wAcc > 0 ? `<div class="stacked-seg" style="width:${wAcc.toFixed(2)}%;background:#6e6e73;"></div>` : ''}
              ${wBolt > 0 ? `<div class="stacked-seg" style="width:${wBolt.toFixed(2)}%;background:#1d7a46;"></div>` : ''}
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}
