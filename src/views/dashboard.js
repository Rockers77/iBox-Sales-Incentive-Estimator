/**
 * Dashboard Utama View — Staff-Centric Overview + Store Bolttech Tier Monitor.
 * NOTE: Intentionally omits store-wide accumulated incentive total; incentives
 * are presented strictly per individual staff member.
 */

import { renderCategoryDonut, renderDailyTrendChart } from '../charts.js';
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

export function renderDashboardView({ estimate, config, uiState, sheetMeta }) {
  const { summary, dailySeries, teamSummary, categorySummary, validation, isSimulated, simulatedBolttechPct } = estimate;
  const tiers = [...(config.tiers || [])].sort((a, b) => Number(a.minPct) - Number(b.minPct));

  // Bolttech Store Target Progress Bar scale (up to 130% so 90%, 100%, 115% markers stay cleanly spaced)
  const scaleMax = 130;
  const barPct = Math.min(100, (summary.effectiveBolttechPct / scaleMax) * 100);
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
              title="Klik untuk simulasi tier Bolttech toko ${escapeHtml(t.label)} (${formatRatePercent(tierRate)})">
        ${escapeHtml(t.label)} · <strong>${formatRatePercent(tierRate)}</strong>
      </button>
    `;
  }).join('');

  const nextTierMessage = isSimulated
    ? `Mode simulasi aktif pada pencapaian Bolttech toko ${formatPercent(simulatedBolttechPct, 1)} (rate ${formatRatePercent(summary.activeBolttechRate)}). Data asli tidak berubah.`
    : summary.nextTier
      ? `Butuh <strong>${formatIDR(summary.bolttechSalesToNextTier)}</strong> revenue Bolttech lagi untuk naik ke tier <strong>${escapeHtml(summary.nextTier.label)}</strong>.`
      : `Pencapaian Bolttech toko sudah berada pada <strong>tier tertinggi</strong> (${escapeHtml(summary.activeTier?.label || '-')}).`;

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
          <strong>Mode Simulasi Bolttech Toko Aktif (${formatPercent(simulatedBolttechPct, 1)})</strong> — Seluruh staff disimulasikan memakai rate Bolttech <strong>${formatRatePercent(summary.activeBolttechRate)}</strong> (${escapeHtml(summary.activeTier?.label || '-')}). Aktual Bolttech toko: ${formatPercent(summary.bolttechAchievementPct, 2)}.
        </div>
        <button class="btn btn-primary btn-sm" data-action="reset-simulation">Kembali ke Aktual</button>
      </div>
    `
    : '';

  const maxIncentive = Math.max(...teamSummary.map((m) => m.estimatedIncentive), 1);
  const teamBarsHtml = teamSummary.length
    ? teamSummary.map((m) => {
        const w = Math.max(m.estimatedIncentive > 0 ? 4 : 0, (m.estimatedIncentive / maxIncentive) * 100);
        return `
          <div class="rank-item" data-action="select-staff-spotlight" data-staff="${escapeHtml(m.staffName)}" role="button" tabindex="0">
            <div class="rank-item-head">
              <div class="rank-member">
                ${renderAvatarHtml(m, 'sm')}
                <div style="min-width:0">
                  <div class="rank-name">${escapeHtml(m.staffName)}</div>
                  <div class="rank-role tabular">
                    Core ${formatCompactIDR(m.coreIncentive)} · Aks ${formatCompactIDR(m.aksesorisIncentive)} · Bolt ${formatCompactIDR(m.bolttechIncentive)}
                  </div>
                </div>
              </div>
              <div class="rank-val tabular">
                <div class="rank-incentive">${formatIDR(m.estimatedIncentive)}</div>
                <div class="rank-sales-sub">Sales ${formatCompactIDR(m.totalSales)}</div>
              </div>
            </div>
            <div class="bar-track">
              <div class="bar-fill" style="width:${w.toFixed(1)}%"></div>
            </div>
          </div>
        `;
      }).join('')
    : '<div class="empty-state"><p>Belum ada data staff pada periode ini.</p></div>';

  const totalCoreUnits = summary.coreUnits.iPhone + summary.coreUnits.iPad + summary.coreUnits.MacBook;

  return `
    <section class="stack-lg">
      <div class="page-header">
        <div>
          <div class="page-eyebrow">Ringkasan Periode · ${escapeHtml(formatMonthID(estimate.monthKey))}</div>
          <h1 class="page-title">Dashboard Performa &amp; Insentif Staff</h1>
          <p class="page-subtitle">
            Pemantauan pencapaian target toko, klasifikasi tier Bolttech toko, dan estimasi insentif masing-masing staff dari <strong>${escapeHtml(sheetMeta.spreadsheetTitle || 'Dashboard 2')}</strong>.
          </p>
        </div>
        <div class="page-actions">
          <button class="btn btn-secondary" data-nav="team">Tampilan per Staff</button>
          <button class="btn btn-primary" data-action="open-tx-modal">+ Tambah Transaksi</button>
        </div>
      </div>

      <div class="estimate-banner">
        <div class="estimate-banner-left">
          <span class="estimate-pill">Estimasi per Staff</span>
          <span>
            Insentif dihitung khusus untuk <strong>5 kategori aktif</strong> (iPhone, iPad, MacBook per unit; Aksesoris termasuk Watch 1% revenue; Bolttech mengikuti tier pencapaian Bolttech toko) dan <strong>bukan nilai final pembayaran</strong>.
          </span>
        </div>
        <span class="badge badge-neutral">Basis: ${escapeHtml(config.salesValueBasis || 'Gross')}</span>
      </div>

      ${validationBanner}
      ${simBanner}

      <!-- Hero Bolttech Store Achievement & Tier Card (Drives every staff's Bolttech %) -->
      <div class="target-hero">
        <div class="target-hero-top">
          <div>
            <div class="kpi-label" style="margin-bottom:8px;">Pencapaian Target Bolttech Toko (Penentu Rate Bolttech Tiap Staff)</div>
            <div class="target-pct-block">
              <span class="target-pct-value tabular">${formatPercent(summary.effectiveBolttechPct, 2)}</span>
              <span class="badge ${isBolttechMet ? 'badge-success' : 'badge-accent'}">
                Rate Bolttech Aktif: ${formatRatePercent(summary.activeBolttechRate)} (${escapeHtml(summary.activeTier?.label || '-')})
              </span>
            </div>
          </div>

          <div class="target-metrics-row tabular">
            <div class="target-metric-item">
              <span class="label">Revenue Bolttech Toko</span>
              <span class="val">${formatIDR(summary.bolttechStoreSales)}</span>
            </div>
            <div class="target-metric-item">
              <span class="label">Target Bolttech Toko</span>
              <span class="val">${formatIDR(summary.bolttechTarget)}</span>
            </div>
            <div class="target-metric-item">
              <span class="label">${summary.bolttechRemaining > 0 ? 'Sisa Target Bolttech' : 'Surplus Bolttech'}</span>
              <span class="val" style="color:${summary.bolttechRemaining > 0 ? 'var(--text-primary)' : 'var(--success)'}">
                ${summary.bolttechRemaining > 0 ? formatIDR(summary.bolttechRemaining) : `+${formatIDR(summary.bolttechStoreSales - summary.bolttechTarget)}`}
              </span>
            </div>
          </div>
        </div>

        <div class="tier-progress-wrap">
          <div class="tier-progress-track">
            <div class="tier-progress-fill ${isBolttechMet ? 'met' : ''}" style="width:${barPct.toFixed(2)}%"></div>
            ${tierMarkersHtml}
          </div>
          <div class="tier-scale-spacer"></div>
        </div>

        <div class="tier-pills-row">
          <div style="font-size:13px;color:var(--text-secondary);">
            ${nextTierMessage}
          </div>
          <div class="tier-chips" aria-label="Simulasi cepat tier Bolttech toko">
            <span style="font-size:11.5px;color:var(--text-tertiary);margin-right:2px;">Simulasi Bolttech:</span>
            ${tierChipsHtml}
            ${isSimulated ? '<button class="btn btn-ghost btn-sm" data-action="reset-simulation">Reset</button>' : ''}
          </div>
        </div>
      </div>

      <!-- Core KPI Grid (NO Store Accumulated Incentive Total!) -->
      <div class="grid-kpi">
        <div class="kpi-card">
          <div class="kpi-label-row">
            <span class="kpi-label">Total Sales Toko</span>
            <span class="badge badge-neutral">${formatPercent(summary.achievementPct, 1)}</span>
          </div>
          <div class="kpi-value tabular">${formatIDR(summary.totalSales)}</div>
          <div class="kpi-meta tabular">Target Toko: ${formatCompactIDR(summary.storeTarget)}</div>
        </div>

        <div class="kpi-card">
          <div class="kpi-label-row">
            <span class="kpi-label">Sisa Target Penjualan Toko</span>
          </div>
          <div class="kpi-value tabular" style="color:${summary.remainingTarget > 0 ? 'var(--text-primary)' : 'var(--success)'}">
            ${summary.remainingTarget > 0 ? formatIDR(summary.remainingTarget) : `+${formatIDR(summary.surplusTarget)}`}
          </div>
          <div class="kpi-meta tabular">${summary.remainingTarget > 0 ? 'Menuju 100% target keseluruhan' : 'Target toko bulan ini tercapai'}</div>
        </div>

        <div class="kpi-card">
          <div class="kpi-label-row">
            <span class="kpi-label">Unit Core Terjual</span>
            <span class="badge badge-accent">Per Unit</span>
          </div>
          <div class="kpi-value tabular">${formatNumber(totalCoreUnits)} <span style="font-size:14px;font-weight:500;color:var(--text-secondary)">unit</span></div>
          <div class="kpi-meta tabular">iPhone ${summary.coreUnits.iPhone} · iPad ${summary.coreUnits.iPad} · MacBook ${summary.coreUnits.MacBook}</div>
        </div>

        <div class="kpi-card">
          <div class="kpi-label-row">
            <span class="kpi-label">Transaksi Valid</span>
            ${summary.excludedTransactionCount > 0
              ? `<span class="badge badge-neutral">${summary.excludedTransactionCount} retur</span>`
              : ''}
          </div>
          <div class="kpi-value tabular">${formatNumber(summary.eligibleTransactionCount)} <span style="font-size:13px;font-weight:500;color:var(--text-secondary)">item insentif</span></div>
          <div class="kpi-meta tabular">Dari ${formatNumber(summary.validTransactionCount)} trx valid (${summary.nonEligibleTransactionCount} non-insentif)</div>
        </div>
      </div>

      <!-- Daily Store Sales Trend Chart -->
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Tren Penjualan Harian Toko</h2>
            <p class="card-subtitle">
              Pergerakan penjualan tanggal 1 s.d. akhir ${escapeHtml(formatMonthID(estimate.monthKey))}. Arahkan kursor untuk rincian harian.
            </p>
          </div>
          <div class="segmented" role="tablist">
            <button class="segmented-btn ${uiState.trendMode === 'daily' ? 'active' : ''}" data-action="set-trend-mode" data-mode="daily">Harian</button>
            <button class="segmented-btn ${uiState.trendMode === 'cumulative' ? 'active' : ''}" data-action="set-trend-mode" data-mode="cumulative">Kumulatif vs Target</button>
          </div>
        </div>
        ${renderDailyTrendChart(dailySeries, { mode: uiState.trendMode })}
      </div>

      <!-- Bottom 2-Column Visualizations -->
      <div class="grid-2">
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Estimasi Insentif per Staff</h2>
              <p class="card-subtitle">Estimasi pribadi masing-masing staff. Klik nama untuk buka tampilan 1 layar penuh.</p>
            </div>
            <button class="btn btn-ghost btn-sm" data-nav="team">Halaman Staff →</button>
          </div>
          <div class="rank-list">${teamBarsHtml}</div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Kontribusi 5 Kategori Insentif</h2>
              <p class="card-subtitle">Distribusi penjualan pada iPhone, iPad, MacBook, Aksesoris (+Watch), dan Bolttech.</p>
            </div>
            <button class="btn btn-ghost btn-sm" data-nav="sales">Data Penjualan →</button>
          </div>
          ${renderCategoryDonut(categorySummary, summary.eligibleTotalSales)}
        </div>
      </div>
    </section>
  `;
}
