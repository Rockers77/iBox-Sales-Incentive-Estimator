/**
 * Dashboard Utama View — Clean Apple-inspired Executive Overview.
 */

import { renderCategoryDonut, renderDailyTrendChart } from '../charts.js';
import {
  escapeHtml,
  formatCompactIDR,
  formatIDR,
  formatMonthID,
  formatNumber,
  formatPercent,
  getInitials
} from '../formatters.js';

export function renderDashboardView({ estimate, config, uiState, sheetMeta }) {
  const { summary, dailySeries, teamSummary, categorySummary, validation, isSimulated, simulatedAchievementPct } = estimate;
  const tiers = [...(config.tiers || [])].sort((a, b) => Number(a.minPct) - Number(b.minPct));

  // Progress bar scale goes up to max(120, highestTierMin + 15) so 110%+ tier marker stays cleanly visible
  const highestMin = tiers.length ? Number(tiers[tiers.length - 1].minPct) : 110;
  const scaleMax = Math.max(120, highestMin + 15);
  const barPct = Math.min(100, (summary.effectiveAchievementPct / scaleMax) * 100);
  const isTargetMet = summary.effectiveAchievementPct >= 100;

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
    const simTarget = t.maxPct === null ? Number(t.minPct) + 2 : (Number(t.minPct) + Number(t.maxPct)) / 2;
    return `
      <button class="tier-chip ${isActive ? (isSimulated ? 'simulated' : 'active') : ''}"
              data-action="simulate-tier" data-pct="${simTarget}"
              title="Klik untuk simulasi tier ${escapeHtml(t.label)}">
        ${escapeHtml(t.label)}
      </button>
    `;
  }).join('');

  const nextTierMessage = isSimulated
    ? `Mode simulasi aktif pada pencapaian ${formatPercent(simulatedAchievementPct, 1)}. Seluruh estimasi di bawah memakai tier ini sementara tanpa mengubah data asli.`
    : summary.nextTier
      ? `Butuh <strong>${formatIDR(summary.salesToNextTier)}</strong> lagi untuk masuk ke tier <strong>${escapeHtml(summary.nextTier.label)}</strong>.`
      : `Toko sudah berada pada <strong>tier tertinggi</strong> (${escapeHtml(summary.activeTier?.label || '-')}).`;

  const validationBanner = (!validation.valid || summary.unconfiguredTxCount > 0)
    ? `
      <div class="alert-banner ${validation.valid ? 'warning' : 'error'}">
        <div>
          <strong>${validation.valid ? 'Perhatian Konfigurasi Rate' : 'Konfigurasi Belum Lengkap'}</strong>
          <ul class="alert-list">
            ${validation.errors.map((e) => `<li>${escapeHtml(e)}</li>`).join('')}
            ${summary.unconfiguredTxCount > 0 ? `<li>${formatNumber(summary.unconfiguredTxCount)} transaksi belum memiliki rate lengkap (dihitung Rp 0 sementara).</li>` : ''}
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
          <strong>Mode Simulasi Tier Aktif (${formatPercent(simulatedAchievementPct, 1)})</strong> — Menampilkan proyeksi estimasi insentif apabila toko mencapai tier <strong>${escapeHtml(summary.activeTier?.label || '-')}</strong>. Pencapaian aktual bulan ini: ${formatPercent(summary.achievementPct, 2)}.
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
          <div class="rank-item" data-action="open-member" data-staff="${escapeHtml(m.staffName)}" role="button" tabindex="0">
            <div class="rank-item-head">
              <div class="rank-member">
                <span class="avatar">${escapeHtml(getInitials(m.staffName))}</span>
                <div style="min-width:0">
                  <div class="rank-name">${escapeHtml(m.staffName)}</div>
                  <div class="rank-role">${escapeHtml(m.position)} · ${formatNumber(m.transactionCount)} trx · ${formatPercent(m.contributionPct, 1)} toko</div>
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
    : '<div class="empty-state"><p>Belum ada data anggota tim pada periode ini.</p></div>';

  const activeStaffCount = teamSummary.filter((m) => m.transactionCount > 0).length;
  const avgIncentive = activeStaffCount > 0 ? summary.totalEstimatedIncentive / activeStaffCount : 0;
  const avgBasket = summary.validTransactionCount > 0 ? summary.totalSales / summary.validTransactionCount : 0;

  return `
    <section class="stack-lg">
      <div class="page-header">
        <div>
          <div class="page-eyebrow">Ringkasan Periode · ${escapeHtml(formatMonthID(estimate.monthKey))}</div>
          <h1 class="page-title">Dashboard Insentif Tim</h1>
          <p class="page-subtitle">
            Pemantauan pencapaian target toko dan estimasi insentif otomatis dari tanggal 1 hingga akhir bulan berdasarkan data <strong>${escapeHtml(sheetMeta.spreadsheetTitle || 'Dashboard 2')}</strong>.
          </p>
        </div>
        <div class="page-actions">
          <button class="btn btn-secondary" data-nav="products">Atur Rate Produk</button>
          <button class="btn btn-primary" data-action="open-tx-modal">+ Tambah Transaksi</button>
        </div>
      </div>

      <div class="estimate-banner">
        <div class="estimate-banner-left">
          <span class="estimate-pill">Estimasi</span>
          <span>
            Seluruh angka insentif merupakan <strong>estimasi berjalan</strong> mengikuti tier target toko bulan ini (${escapeHtml(summary.activeTier?.label || '-')}) dan <strong>bukan nilai final pembayaran</strong>.
          </span>
        </div>
        <span class="badge badge-neutral">Basis Penjualan: ${escapeHtml(config.salesValueBasis || 'Gross')}</span>
      </div>

      ${validationBanner}
      ${simBanner}

      <!-- Hero Store Target Achievement & Tier Card -->
      <div class="target-hero">
        <div class="target-hero-top">
          <div>
            <div class="kpi-label" style="margin-bottom:8px;">Pencapaian Target Penjualan Toko</div>
            <div class="target-pct-block">
              <span class="target-pct-value tabular">${formatPercent(summary.effectiveAchievementPct, 2)}</span>
              <span class="badge ${isTargetMet ? 'badge-success' : 'badge-accent'}">
                Tier Aktif: ${escapeHtml(summary.activeTier?.label || 'Belum Ditentukan')}
              </span>
            </div>
          </div>

          <div class="target-metrics-row tabular">
            <div class="target-metric-item">
              <span class="label">Total Sales Bulan Berjalan</span>
              <span class="val">${formatIDR(summary.totalSales)}</span>
            </div>
            <div class="target-metric-item">
              <span class="label">Target Penjualan Toko</span>
              <span class="val">${formatIDR(summary.storeTarget)}</span>
            </div>
            <div class="target-metric-item">
              <span class="label">${summary.remainingTarget > 0 ? 'Sisa Target Harus Dicapai' : 'Surplus Di Atas Target'}</span>
              <span class="val" style="color:${summary.remainingTarget > 0 ? 'var(--text-primary)' : 'var(--success)'}">
                ${summary.remainingTarget > 0 ? formatIDR(summary.remainingTarget) : `+${formatIDR(summary.surplusTarget)}`}
              </span>
            </div>
          </div>
        </div>

        <div class="tier-progress-wrap">
          <div class="tier-progress-track">
            <div class="tier-progress-fill ${isTargetMet ? 'met' : ''}" style="width:${barPct.toFixed(2)}%"></div>
            ${tierMarkersHtml}
          </div>
          <div class="tier-scale-spacer"></div>
        </div>

        <div class="tier-pills-row">
          <div style="font-size:13px;color:var(--text-secondary);">
            ${nextTierMessage}
          </div>
          <div class="tier-chips" aria-label="Simulasi cepat tier pencapaian">
            <span style="font-size:11.5px;color:var(--text-tertiary);margin-right:2px;">Pratinjau Tier:</span>
            ${tierChipsHtml}
            ${isSimulated ? '<button class="btn btn-ghost btn-sm" data-action="reset-simulation">Reset</button>' : ''}
          </div>
        </div>
      </div>

      <!-- Core KPI Grid -->
      <div class="grid-kpi">
        <div class="kpi-card">
          <div class="kpi-label-row">
            <span class="kpi-label">Total Estimasi Insentif Tim</span>
            <span class="badge badge-accent">Estimasi</span>
          </div>
          <div class="kpi-value accent tabular">${formatIDR(summary.totalEstimatedIncentive)}</div>
          <div class="kpi-meta tabular">Rata-rata ${formatIDR(avgIncentive)} / anggota aktif (${activeStaffCount} orang)</div>
        </div>

        <div class="kpi-card">
          <div class="kpi-label-row">
            <span class="kpi-label">Total Sales Bulan Berjalan</span>
            <span class="badge badge-neutral">${escapeHtml(config.salesValueBasis)}</span>
          </div>
          <div class="kpi-value tabular">${formatIDR(summary.totalSales)}</div>
          <div class="kpi-meta tabular">Target: ${formatCompactIDR(summary.storeTarget)} (${formatPercent(summary.achievementPct, 1)})</div>
        </div>

        <div class="kpi-card">
          <div class="kpi-label-row">
            <span class="kpi-label">Jumlah Transaksi Valid</span>
            ${summary.excludedTransactionCount > 0
              ? `<span class="badge badge-neutral" title="Transaksi retur/dibatalkan otomatis dikecualikan">${summary.excludedTransactionCount} dikecualikan</span>`
              : ''}
          </div>
          <div class="kpi-value tabular">${formatNumber(summary.validTransactionCount)}</div>
          <div class="kpi-meta tabular">${summary.uniquePosCount > 0 ? `${formatNumber(summary.uniquePosCount)} struk POS · ` : ''}Rata-rata ${formatCompactIDR(avgBasket)}/item</div>
        </div>

        <div class="kpi-card">
          <div class="kpi-label-row">
            <span class="kpi-label">Total Produk Terjual</span>
          </div>
          <div class="kpi-value tabular">${formatNumber(summary.totalUnitsSold)} <span style="font-size:14px;font-weight:500;color:var(--text-secondary)">unit</span></div>
          <div class="kpi-meta tabular">${categorySummary.length} kategori produk aktif terjual</div>
        </div>
      </div>

      <!-- Daily Sales Trend Chart -->
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Tren Penjualan Harian</h2>
            <p class="card-subtitle">
              Pergerakan penjualan dari tanggal 1 s.d. akhir ${escapeHtml(formatMonthID(estimate.monthKey))}. Arahkan kursor pada grafik untuk rincian harian.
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
              <h2 class="card-title">Estimasi Insentif per Anggota Tim</h2>
              <p class="card-subtitle">Klik nama anggota untuk melihat rincian transaksi &amp; rumus insentif.</p>
            </div>
            <button class="btn btn-ghost btn-sm" data-nav="team">Lihat Semua →</button>
          </div>
          <div class="rank-list">${teamBarsHtml}</div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Kontribusi Kategori Produk</h2>
              <p class="card-subtitle">Distribusi penjualan dan estimasi insentif berdasarkan kategori.</p>
            </div>
            <button class="btn btn-ghost btn-sm" data-nav="sales">Detail Transaksi →</button>
          </div>
          ${renderCategoryDonut(categorySummary, summary.totalSales)}
        </div>
      </div>
    </section>
  `;
}
