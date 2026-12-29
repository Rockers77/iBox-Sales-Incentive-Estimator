/**
 * Streamlined Dashboard Utama View.
 * Shows ONLY:
 *  1. Target, Actual MtD, Estimate (Closing), and AR Bolttech (Bolttech & Store reference)
 *  2. Summary Estimasi Rekapan Insentif Staff (per staff — NO store accumulated incentive total)
 *  3. Insight untuk Store (actionable, supportive store coaching insights)
 */

import {
  escapeHtml,
  formatCompactIDR,
  formatIDR,
  formatMonthID,
  formatNumber,
  formatPercent,
  formatRatePercent
} from '../formatters.js';
import { renderAvatarHtml } from './team.js';

export function renderDashboardView({ estimate, config, sheetMeta }) {
  const { summary, storeInsights, teamSummary, validation, isSimulated, simulatedBolttechPct } = estimate;
  const tiers = [...(config.tiers || [])].sort((a, b) => Number(a.minPct) - Number(b.minPct));

  const scaleMax = 130;
  const barPct = Math.min(100, (summary.effectiveBolttechPct / scaleMax) * 100);
  const estMarkerPct = Math.min(100, (summary.bolttechEstimatePct / scaleMax) * 100);
  const isBolttechMet = summary.effectiveBolttechPct >= 100;

  const tierMarkersHtml = tiers
    .filter((t) => Number(t.minPct) > 0 && Number(t.minPct) < scaleMax)
    .map((t) => {
      const left = (Number(t.minPct) / scaleMax) * 100;
      return `
        <div class="tier-marker" style="left:${left.toFixed(2)}%">
          <span class="tier-marker-label tabular">${Number(t.minPct)}%</span>
        </div>
      `;
    }).join('');

  const tierChipsHtml = tiers.map((t) => {
    const isActive = summary.activeTier && summary.activeTier.id === t.id;
    const boltRule = (config.products || []).find((p) => p.id === 'prod_bolttech');
    const tierRate = boltRule ? Number(boltRule.rates?.reguler?.[t.id] ?? t.defaultBolttechRate ?? 0) : (t.defaultBolttechRate ?? 0);
    const simTarget = t.id === 'tier_1' ? 80 : t.id === 'tier_2' ? 95 : t.id === 'tier_3' ? 112 : 120;
    return `
      <button class="tier-chip ${isActive ? (isSimulated ? 'simulated' : 'active') : ''}"
              data-action="simulate-bolttech-tier" data-pct="${simTarget}"
              title="Simulasi tier Bolttech toko ${escapeHtml(t.label)} (${formatRatePercent(tierRate)})">
        ${escapeHtml(t.label)} · <strong>${formatRatePercent(tierRate)}</strong>
      </button>
    `;
  }).join('');

  const validationBanner = (!validation.valid || summary.unconfiguredTxCount > 0)
    ? `
      <div class="alert-banner ${validation.valid ? 'warning' : 'error'}">
        <div>
          <strong>${validation.valid ? 'Perhatian Konfigurasi Rate' : 'Konfigurasi Belum Lengkap'}</strong>
          <ul class="alert-list">
            ${validation.errors.map((e) => `<li>${escapeHtml(e)}</li>`).join('')}
            ${summary.unconfiguredTxCount > 0 ? `<li>${formatNumber(summary.unconfiguredTxCount)} transaksi belum memiliki rate lengkap.</li>` : ''}
          </ul>
        </div>
        <button class="btn btn-secondary btn-sm" data-nav="settings">Buka Pengaturan</button>
      </div>
    `
    : '';

  const simBanner = isSimulated
    ? `
      <div class="alert-banner info">
        <div>
          <strong>Mode Simulasi Bolttech Toko Aktif (${formatPercent(simulatedBolttechPct, 1)})</strong> — Seluruh staff disimulasikan memakai rate Bolttech <strong>${formatRatePercent(summary.activeBolttechRate)}</strong> (${escapeHtml(summary.activeTier?.label || '-')}). Aktual MtD Bolttech: ${formatPercent(summary.bolttechAchievementPct, 2)}.
        </div>
        <button class="btn btn-primary btn-sm" data-action="reset-simulation">Kembali ke Aktual</button>
      </div>
    `
    : '';

  const staffRecapRows = teamSummary.length
    ? teamSummary.map((m) => `
        <tr class="clickable" data-action="select-staff-spotlight" data-staff="${escapeHtml(m.staffName)}">
          <td>
            <div style="display:flex;align-items:center;gap:12px;">
              ${renderAvatarHtml(m, 'sm')}
              <div>
                <div class="cell-primary">${escapeHtml(m.staffName)}</div>
                <div class="cell-sub">${escapeHtml(m.position)}</div>
              </div>
            </div>
          </td>
          <td class="num tabular">
            <div class="cell-primary">${formatIDR(m.totalSales)}</div>
            <div class="cell-sub">Est. ${formatCompactIDR(m.estimatedClosingSales)}</div>
          </td>
          <td class="num tabular">
            <div class="cell-primary" style="color:${m.arBolttechPct >= 40 ? 'var(--success)' : 'var(--text-primary)'}">${formatPercent(m.arBolttechPct, 1)}</div>
            <div class="cell-sub">${m.bolttechUnits}/${m.coreDeviceUnits} device</div>
          </td>
          <td class="num tabular">${formatIDR(m.coreIncentive)}</td>
          <td class="num tabular">${formatIDR(m.aksesorisIncentive)}</td>
          <td class="num tabular">${formatIDR(m.bolttechIncentive)}</td>
          <td class="num tabular">
            <div class="cell-primary" style="color:var(--accent);font-weight:700;font-size:15px;">${formatIDR(m.estimatedIncentive)}</div>
            <div class="cell-sub">Buka profil →</div>
          </td>
        </tr>
      `).join('')
    : '<tr><td colspan="7" class="empty-state"><p>Belum ada data staff pada periode ini.</p></td></tr>';

  const storeInsightsHtml = storeInsights.map((ins) => `
    <article class="insight-card tone-${escapeHtml(ins.tone || 'neutral')}">
      <div class="insight-tag">${escapeHtml(ins.tag)}</div>
      <h3 class="insight-title">${escapeHtml(ins.title)}</h3>
      <p class="insight-body">${escapeHtml(ins.body)}</p>
    </article>
  `).join('');

  return `
    <section class="stack-lg">
      <div class="page-header">
        <div>
          <div class="page-eyebrow">Dashboard Ringkas · ${escapeHtml(formatMonthID(estimate.monthKey))} · Hari ke-${summary.daysElapsed}/${summary.daysInMonth}</div>
          <h1 class="page-title">Ringkasan Store &amp; Rekapan Staff</h1>
          <p class="page-subtitle">
            Target, Actual MtD, Estimate Closing, AR Bolttech, rekapan estimasi insentif masing-masing staff, dan insight untuk store dari <strong>${escapeHtml(sheetMeta.spreadsheetTitle || 'Dashboard 2')}</strong>.
          </p>
        </div>
        <div class="page-actions">
          <button class="btn btn-secondary" data-nav="team">Halaman Staff (1 Layar Full)</button>
          <button class="btn btn-primary" data-action="open-tx-modal">+ Tambah Transaksi</button>
        </div>
      </div>

      <div class="estimate-banner">
        <div class="estimate-banner-left">
          <span class="estimate-pill">Estimasi per Staff</span>
          <span>
            Nilai insentif ditampilkan per masing-masing staff berdasarkan 5 kategori aktif (Core per unit, Aksesoris 1%, Bolttech mengikuti tier toko) dan <strong>bukan nilai final pembayaran</strong>.
          </span>
        </div>
        <span class="badge badge-neutral">Bolttech: Nett / SRP (setelah RX) · Lainnya: ${escapeHtml(config.salesValueBasis || 'Gross')}</span>
      </div>

      ${validationBanner}
      ${simBanner}

      <!-- 4 Core Dashboard Metrics: Target, Actual MtD (Nett), Estimate, AR Bolttech -->
      <div class="grid-kpi">
        <div class="kpi-card">
          <div class="kpi-label-row">
            <span class="kpi-label">Target</span>
            <span class="badge badge-neutral">Bolttech &amp; Store</span>
          </div>
          <div class="kpi-value tabular">${formatIDR(summary.bolttechTarget)}</div>
          <div class="kpi-meta tabular">Target Store Overall: <strong>${formatCompactIDR(summary.storeTarget)}</strong></div>
        </div>

        <div class="kpi-card">
          <div class="kpi-label-row">
            <span class="kpi-label">Actual MtD (Nett)</span>
            <span class="badge ${isBolttechMet ? 'badge-success' : 'badge-accent'} tabular">${formatPercent(summary.effectiveBolttechPct, 1)}</span>
          </div>
          <div class="kpi-value tabular">${formatIDR(summary.bolttechStoreSales)}</div>
          <div class="kpi-meta tabular">
            Store MtD: <strong>${formatCompactIDR(summary.totalSales)}</strong> (${formatPercent(summary.achievementPct, 1)})${summary.bolttechReturnCount > 0 ? ` · Nett (−${formatNumber(summary.bolttechReturnCount)} retur RX)` : ''}
          </div>
        </div>

        <div class="kpi-card">
          <div class="kpi-label-row">
            <span class="kpi-label">Estimate (Closing)</span>
            <span class="badge ${summary.bolttechEstimatePct >= 100 ? 'badge-success' : 'badge-neutral'} tabular">${formatPercent(summary.bolttechEstimatePct, 1)}</span>
          </div>
          <div class="kpi-value accent tabular">${formatIDR(summary.bolttechEstimateClosing)}</div>
          <div class="kpi-meta tabular">Est. Store Closing: <strong>${formatCompactIDR(summary.storeEstimateClosing)}</strong> (${formatPercent(summary.storeEstimatePct, 1)})</div>
        </div>

        <div class="kpi-card">
          <div class="kpi-label-row">
            <span class="kpi-label">AR Bolttech</span>
            <span class="badge ${summary.arBolttechPct >= 40 ? 'badge-success' : 'badge-accent'}">Attach Rate</span>
          </div>
          <div class="kpi-value tabular" style="color:${summary.arBolttechPct >= 40 ? 'var(--success)' : 'var(--text-primary)'}">${formatPercent(summary.arBolttechPct, 1)}</div>
          <div class="kpi-meta tabular">${formatNumber(summary.bolttechStoreUnits)} Bolttech Nett ÷ ${formatNumber(summary.totalCoreDeviceUnits)} Device (iPhone ${summary.coreUnits.iPhone} · iPad ${summary.coreUnits.iPad} · Mac ${summary.coreUnits.MacBook})</div>
        </div>
      </div>

      <!-- Bolttech Tier Progress Bar & Simulator -->
      <div class="target-hero" style="padding:20px 24px;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;">
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            <span style="font-size:13.5px;font-weight:600;color:var(--text-primary);">Tier Pencapaian Bolttech Toko (Nett)</span>
            <span class="badge ${isBolttechMet ? 'badge-success' : 'badge-accent'}">
              Rate Aktif: ${formatRatePercent(summary.activeBolttechRate)} (${escapeHtml(summary.activeTier?.label || '-')})
            </span>
          </div>
          <div class="tier-chips" aria-label="Simulasi tier Bolttech toko">
            <span style="font-size:11.5px;color:var(--text-tertiary);">Simulasi Tier:</span>
            ${tierChipsHtml}
            ${isSimulated ? '<button class="btn btn-ghost btn-sm" data-action="reset-simulation">Reset</button>' : ''}
          </div>
        </div>

        <div class="tier-progress-wrap" style="margin:18px 0 6px;">
          <div class="tier-progress-track">
            <div class="tier-progress-fill ${isBolttechMet ? 'met' : ''}" style="width:${barPct.toFixed(2)}%"></div>
            ${!isSimulated && summary.bolttechEstimatePct > summary.bolttechAchievementPct
              ? `<div class="est-marker" style="left:${estMarkerPct.toFixed(2)}%" title="Proyeksi Estimate Closing Bolttech: ${formatPercent(summary.bolttechEstimatePct, 1)}"></div>`
              : ''}
            ${tierMarkersHtml}
          </div>
          <div class="tier-scale-spacer"></div>
        </div>
      </div>

      <!-- Summary Estimasi Rekapan Insentif Staff -->
      <div class="card" style="padding:0;overflow:hidden;">
        <div style="padding:20px 24px 14px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;">
          <div>
            <h2 class="card-title">Summary Estimasi Rekapan Insentif Staff</h2>
            <p class="card-subtitle">Rekapan per masing-masing staff. Klik baris staff untuk membuka grafik harian, AR Bolttech, dan mode 1 Layar Full.</p>
          </div>
          <button class="btn btn-ghost btn-sm" data-nav="team">Buka Halaman Staff →</button>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Staff</th>
                <th class="num">Actual MtD</th>
                <th class="num">AR Bolttech</th>
                <th class="num">Core (Unit)</th>
                <th class="num">Aksesoris (1%)</th>
                <th class="num">Bolttech (${formatRatePercent(summary.activeBolttechRate)})</th>
                <th class="num">Estimasi Insentif</th>
              </tr>
            </thead>
            <tbody>${staffRecapRows}</tbody>
          </table>
        </div>
      </div>

      <!-- Insight untuk Store -->
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Insight untuk Store</h2>
            <p class="card-subtitle">Analisis cepat peluang peningkatan tier Bolttech, AR Bolttech, dan pace penutupan bulan untuk seluruh tim toko.</p>
          </div>
        </div>
        <div class="insights-grid">
          ${storeInsightsHtml}
        </div>
      </div>
    </section>
  `;
}
