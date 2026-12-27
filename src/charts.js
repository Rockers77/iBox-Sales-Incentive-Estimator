/**
 * Minimalist, high-DPI SVG Charts tailored to Apple's visual language.
 * Zero external chart dependencies for instant loading and rock-solid offline reliability.
 */

import { escapeHtml, formatCompactIDR, formatDateID, formatIDR, formatNumber, formatPercent } from './formatters.js';

// Restrained Apple-like neutral + single accent spectrum for category breakdown
const CATEGORY_PALETTE = [
  '#0071e3', // Apple Blue (primary)
  '#3a3a3c', // Graphite
  '#636366', // Steel Gray
  '#8e8e93', // Muted Slate
  '#4f9cf9', // Soft Sky Blue
  '#aeaeb2', // Silver Gray
  '#2c2c2e', // Charcoal
  '#a1c7f8', // Pale Blue
  '#c7c7cc', // Mist Gray
  '#d1d1d6'  // Light Stone
];

export function getCategoryColor(index) {
  return CATEGORY_PALETTE[index % CATEGORY_PALETTE.length];
}

/**
 * Renders Daily or Cumulative Sales Trend SVG Chart with interactive hover points.
 */
export function renderDailyTrendChart(dailySeries = [], { mode = 'daily' } = {}) {
  if (!dailySeries.length) {
    return '<div class="empty-state"><p>Belum ada data transaksi pada periode ini.</p></div>';
  }

  const W = 820;
  const H = 250;
  const pad = { top: 18, right: 20, bottom: 32, left: 72 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const values = dailySeries.map((d) => (mode === 'cumulative' ? d.cumulativeSales : d.sales));
  const paceValues = mode === 'cumulative' ? dailySeries.map((d) => d.targetPaceCumulative) : [];
  const rawMax = Math.max(...values, ...paceValues, 1);
  const maxY = rawMax * 1.12;

  const n = dailySeries.length;
  const xFor = (i) => pad.left + (n === 1 ? plotW / 2 : (i / (n - 1)) * plotW);
  const yFor = (v) => pad.top + plotH - (Math.max(0, v) / maxY) * plotH;

  // Horizontal grid lines (4 steps)
  const gridLines = [0, 0.25, 0.5, 0.75, 1].map((frac) => {
    const val = maxY * frac;
    const y = yFor(val);
    return `
      <line x1="${pad.left}" y1="${y.toFixed(1)}" x2="${W - pad.right}" y2="${y.toFixed(1)}"
            stroke="rgba(0,0,0,0.06)" stroke-width="1" />
      <text x="${pad.left - 10}" y="${(y + 4).toFixed(1)}" text-anchor="end"
            font-size="11" fill="#86868b" class="tabular">${escapeHtml(formatCompactIDR(val))}</text>
    `;
  }).join('');

  // X-axis day ticks (every 5 days + last day, avoiding crowding like 30 & 31)
  const xTicks = dailySeries
    .map((d, i) => ({ d, i }))
    .filter(({ d, i }) => i === 0 || i === n - 1 || (d.day % 5 === 0 && n - 1 - i >= 2))
    .map(({ d, i }) => {
      const x = xFor(i);
      return `<text x="${x.toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="11" fill="#86868b" class="tabular">${d.day}</text>`;
    }).join('');

  // Build path or bars
  let seriesSvg = '';
  if (mode === 'daily') {
    const barGap = 4;
    const barW = Math.max(6, Math.min(20, (plotW / n) - barGap));
    seriesSvg = dailySeries.map((d, i) => {
      const x = xFor(i) - barW / 2;
      const y = yFor(d.sales);
      const h = Math.max(d.sales > 0 ? 2 : 0, pad.top + plotH - y);
      return `
        <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}"
              rx="4" fill="${d.sales > 0 ? '#0071e3' : 'rgba(0,0,0,0.06)'}" fill-opacity="${d.sales > 0 ? '0.86' : '1'}" />
      `;
    }).join('');
  } else {
    // Pace dashed reference line
    const pacePath = dailySeries.map((d, i) => `${i === 0 ? 'M' : 'L'}${xFor(i).toFixed(1)},${yFor(d.targetPaceCumulative).toFixed(1)}`).join(' ');
    const linePath = dailySeries.map((d, i) => `${i === 0 ? 'M' : 'L'}${xFor(i).toFixed(1)},${yFor(d.cumulativeSales).toFixed(1)}`).join(' ');
    const areaPath = `${linePath} L${xFor(n - 1).toFixed(1)},${(pad.top + plotH).toFixed(1)} L${xFor(0).toFixed(1)},${(pad.top + plotH).toFixed(1)} Z`;

    seriesSvg = `
      <defs>
        <linearGradient id="appleAreaGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#0071e3" stop-opacity="0.16" />
          <stop offset="100%" stop-color="#0071e3" stop-opacity="0.01" />
        </linearGradient>
      </defs>
      <path d="${pacePath}" fill="none" stroke="#86868b" stroke-width="1.4" stroke-dasharray="4 4" />
      <path d="${areaPath}" fill="url(#appleAreaGrad)" />
      <path d="${linePath}" fill="none" stroke="#0071e3" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
    `;
  }

  // Interactive transparent hover columns for crisp tooltip
  const colW = plotW / n;
  const hoverTargets = dailySeries.map((d, i) => {
    const cx = xFor(i);
    const cy = yFor(mode === 'cumulative' ? d.cumulativeSales : d.sales);
    const tipData = escapeHtml(JSON.stringify({
      title: formatDateID(d.date),
      rows: [
        ['Penjualan Harian', formatIDR(d.sales)],
        ['Kumulatif Bulan', formatIDR(d.cumulativeSales)],
        ['Estimasi Insentif', formatIDR(d.incentive)],
        ['Transaksi / Unit', `${formatNumber(d.transactions)} trx · ${formatNumber(d.units)} unit`]
      ]
    }));
    return `
      <g class="chart-hover-col" data-tooltip="${tipData}">
        <rect x="${(cx - colW / 2).toFixed(1)}" y="${pad.top}" width="${colW.toFixed(1)}" height="${plotH}"
              fill="transparent" style="cursor:pointer" />
        ${mode === 'cumulative' && d.sales > 0
          ? `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="3.2" fill="#ffffff" stroke="#0071e3" stroke-width="2" />`
          : ''}
      </g>
    `;
  }).join('');

  const legend = mode === 'cumulative'
    ? `<div style="display:flex;gap:16px;font-size:12px;color:#6e6e73;margin-top:8px;">
         <span style="display:inline-flex;align-items:center;gap:6px;"><span style="width:12px;height:2.5px;background:#0071e3;border-radius:2px;"></span>Aktual Kumulatif</span>
         <span style="display:inline-flex;align-items:center;gap:6px;"><span style="width:12px;height:0;border-top:1.5px dashed #86868b;"></span>Garis Target Linear</span>
       </div>`
    : '';

  return `
    <div class="chart-container">
      <svg class="chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Grafik tren penjualan harian">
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
 * Renders minimalist Category Sales Donut Chart + Legend.
 */
export function renderCategoryDonut(categorySummary = [], totalSales = 0) {
  if (!categorySummary.length || totalSales <= 0) {
    return '<div class="empty-state"><p>Belum ada kontribusi kategori pada bulan ini.</p></div>';
  }

  const size = 156;
  const cx = size / 2;
  const cy = size / 2;
  const r = 58;
  const strokeW = 18;
  const C = 2 * Math.PI * r;

  // Group top 6 categories + merge rest into "Lainnya" for ultra-clean donut
  const top = categorySummary.slice(0, 6);
  const rest = categorySummary.slice(6);
  const segments = [...top];
  if (rest.length) {
    segments.push({
      category: 'Kategori Lainnya',
      totalSales: rest.reduce((s, x) => s + x.totalSales, 0),
      unitsSold: rest.reduce((s, x) => s + x.unitsSold, 0),
      estimatedIncentive: rest.reduce((s, x) => s + x.estimatedIncentive, 0),
      sharePct: rest.reduce((s, x) => s + x.sharePct, 0)
    });
  }

  let offset = 0;
  const circles = segments.map((seg, i) => {
    const frac = Math.max(0, seg.totalSales / totalSales);
    const len = frac * C;
    const dash = `${Math.max(0, len - 1.5).toFixed(2)} ${(C - Math.max(0, len - 1.5)).toFixed(2)}`;
    const dashOffset = (-offset).toFixed(2);
    offset += len;
    const color = getCategoryColor(i);
    const tipData = escapeHtml(JSON.stringify({
      title: seg.category,
      rows: [
        ['Penjualan', formatIDR(seg.totalSales)],
        ['Kontribusi', formatPercent(seg.sharePct, 1)],
        ['Unit Terjual', `${formatNumber(seg.unitsSold)} unit`],
        ['Est. Insentif', formatIDR(seg.estimatedIncentive)]
      ]
    }));
    return `
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${color}" stroke-width="${strokeW}"
              stroke-dasharray="${dash}" stroke-dashoffset="${dashOffset}"
              transform="rotate(-90 ${cx} ${cy})" class="chart-hover-col" data-tooltip="${tipData}"
              style="cursor:pointer;transition:opacity 0.15s ease" />
    `;
  }).join('');

  const legendRows = segments.map((seg, i) => `
    <div class="cat-row">
      <span class="cat-dot" style="background:${getCategoryColor(i)}"></span>
      <div style="min-width:0">
        <div class="cat-name">${escapeHtml(seg.category)}</div>
        <div class="cat-sub tabular">${formatNumber(seg.unitsSold)} unit · Est. ${formatCompactIDR(seg.estimatedIncentive)}</div>
      </div>
      <div class="cat-right tabular">
        <div style="font-weight:600;color:var(--text-primary)">${formatPercent(seg.sharePct, 1)}</div>
        <div class="cat-sub">${formatCompactIDR(seg.totalSales)}</div>
      </div>
    </div>
  `).join('');

  return `
    <div class="cat-layout">
      <div style="display:flex;justify-content:center;">
        <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" role="img" aria-label="Kontribusi kategori produk">
          <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#f0f0f3" stroke-width="${strokeW}" />
          ${circles}
          <text x="${cx}" y="${cy - 4}" text-anchor="middle" font-size="11" fill="#86868b">Kategori</text>
          <text x="${cx}" y="${cy + 14}" text-anchor="middle" font-size="17" font-weight="600" fill="#1d1d1f" class="tabular">${categorySummary.length}</text>
        </svg>
      </div>
      <div class="cat-legend">${legendRows}</div>
    </div>
  `;
}
