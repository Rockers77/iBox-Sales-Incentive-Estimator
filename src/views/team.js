/**
 * Halaman Staff (Insentif per Staff) — Redesign lengkap dengan:
 *  - Foto staff lebih besar & dapat diubah langsung di website (auto-resize, tersimpan persisten)
 *  - Toggle cepat per staff & Mode 1 Layar Full (Fullscreen Spotlight)
 *  - AR Bolttech per staff (Bolttech ÷ All Core Device [iPhone + iPad + MacBook])
 *  - Dual Grafik Harian berdampingan: Daily Trend Insentif + Daily Sales Actual
 *  - Bagan Summary Penjualan & Insentif Harian di bawah grafik
 *  - Insight Suportif & Motivasi Personal untuk mendorong angka masing-masing staff
 */

import {
  renderStaffBolttechTierChart,
  renderStaffComparisonChart,
  renderStaffDailyIncentiveChart,
  renderStaffDailySalesChart,
  renderStaffIncentiveMixChart
} from '../charts.js';
import {
  escapeHtml,
  formatCompactIDR,
  formatDateID,
  formatIDR,
  formatMonthID,
  formatNumber,
  formatPercent,
  formatRatePercent,
  getInitials
} from '../formatters.js';

export function renderAvatarHtml(member, sizeClass = '') {
  const name = member.staffName || member.name || '';
  const initials = escapeHtml(getInitials(name));
  if (member.photoUrl) {
    return `
      <span class="avatar-photo ${sizeClass}">
        <img src="${escapeHtml(member.photoUrl)}"
             alt="Foto ${escapeHtml(name)}"
             loading="lazy"
             onerror="this.style.display='none';this.nextElementSibling.style.display='grid';" />
        <span class="avatar-fallback">${initials}</span>
      </span>
    `;
  }
  return `<span class="avatar ${sizeClass}">${initials}</span>`;
}

function renderStaffToggleBar({ teamSummary, selectedStaff, isFullscreen }) {
  const pills = teamSummary.map((m) => {
    const active = selectedStaff === m.staffName;
    return `
      <button class="staff-toggle-pill ${active ? 'active' : ''}"
              data-action="select-staff-spotlight"
              data-staff="${escapeHtml(m.staffName)}">
        ${renderAvatarHtml(m, 'xs')}
        <span class="staff-toggle-name">${escapeHtml(m.staffName)}</span>
      </button>
    `;
  }).join('');

  return `
    <div class="staff-switcher-bar ${isFullscreen ? 'fullscreen-bar' : ''}">
      <div class="staff-switcher-pills" role="tablist" aria-label="Pilih anggota staff">
        ${!isFullscreen
          ? `<button class="staff-toggle-pill ${!selectedStaff ? 'active' : ''}" data-action="select-staff-overview">
               <span>Semua Staff (${teamSummary.length})</span>
             </button>`
          : ''}
        ${pills}
      </div>
      <div class="staff-switcher-actions">
        ${selectedStaff
          ? `<button class="btn ${isFullscreen ? 'btn-secondary' : 'btn-primary'} btn-sm"
                     data-action="toggle-staff-fullscreen"
                     title="${isFullscreen ? 'Keluar dari mode 1 layar penuh (Esc)' : 'Tampilkan profil & grafik staff ini dalam 1 layar penuh'}">
               ${isFullscreen ? '✕ Keluar Layar Penuh' : '⛶ 1 Layar Full'}
             </button>`
          : ''}
      </div>
    </div>
  `;
}

function renderInsightCards(insights = []) {
  return `
    <div class="insights-grid">
      ${insights.map((ins) => `
        <article class="insight-card tone-${escapeHtml(ins.tone || 'neutral')}">
          <div class="insight-tag">${escapeHtml(ins.tag)}</div>
          <h3 class="insight-title">${escapeHtml(ins.title)}</h3>
          <p class="insight-body">${escapeHtml(ins.body)}</p>
        </article>
      `).join('')}
    </div>
  `;
}

function renderSingleStaffSpotlight({ estimate, member, uiState }) {
  const { summary, isSimulated } = estimate;
  const incChartMode = uiState.staffIncChartMode || 'daily';
  const salesChartMode = uiState.staffSalesChartMode || 'daily';
  const catFilter = uiState.staffTxCategory || 'all';
  const ds = member.dailySummary;

  const eligibleTx = member.transactions.filter((tx) => tx.eligible);
  const filteredTx = catFilter === 'all'
    ? eligibleTx
    : eligibleTx.filter((tx) => tx.trace.productCategory === catFilter);

  const fiveCardsHtml = member.byProduct.map((p) => {
    const isUnit = p.basis === 'unit';
    const isBolttech = p.category === 'Bolttech';
    return `
      <div class="five-cat-card ${isBolttech ? 'highlight-bolttech' : ''}">
        <div class="five-cat-head">
          <span class="five-cat-name">${escapeHtml(p.category)}</span>
          <span class="badge ${isBolttech ? 'badge-success' : 'badge-neutral'}">${escapeHtml(p.rateDisplay)}</span>
        </div>
        <div class="five-cat-val tabular">${formatIDR(p.estimatedIncentive)}</div>
        <div class="five-cat-meta tabular">
          ${isUnit
            ? `${formatNumber(p.units)} unit terjual`
            : isBolttech
              ? `Nett ${formatCompactIDR(p.sales)} (${formatNumber(p.units)} unit${member.bolttechReturnUnits > 0 ? ` · −${formatNumber(member.bolttechReturnUnits)} retur` : ''})`
              : `Revenue ${formatCompactIDR(p.sales)} (${formatNumber(p.units)} unit)`}
        </div>
      </div>
    `;
  }).join('');

  const dailySummaryTableRows = ds.activeDailyRows.length
    ? ds.activeDailyRows.map((d) => {
        const dayAr = d.coreUnits > 0 ? formatPercent((d.bolttechUnits / d.coreUnits) * 100, 1) : '-';
        return `
          <tr>
            <td class="cell-primary tabular" style="white-space:nowrap">${escapeHtml(formatDateID(d.date))}</td>
            <td class="num tabular cell-primary">${formatIDR(d.actualSales)}</td>
            <td class="num tabular">${formatNumber(d.transactions)}</td>
            <td class="num tabular">${formatNumber(d.coreUnits)}</td>
            <td class="num tabular">${formatNumber(d.bolttechUnits)}</td>
            <td class="num tabular">${escapeHtml(dayAr)}</td>
            <td class="num tabular" style="color:${d.incentive < 0 ? 'var(--warning)' : 'var(--accent)'};font-weight:600;">${formatIDR(d.incentive)}</td>
          </tr>
        `;
      }).join('')
    : '<tr><td colspan="7" class="empty-state"><p>Belum ada aktivitas penjualan harian pada periode ini.</p></td></tr>';

  const txRowsHtml = filteredTx.length
    ? filteredTx.map((tx) => {
        const isRet = Boolean(tx.isBolttechReturn);
        return `
        <tr>
          <td class="tabular" style="white-space:nowrap">
            <div class="cell-primary">${escapeHtml(formatDateID(tx.date))}</div>
            <div class="cell-sub">${escapeHtml(tx.posNumber || 'Manual')}</div>
          </td>
          <td>
            <div class="cell-primary">
              ${escapeHtml(tx.productName)}
              ${isRet ? ' <span class="badge badge-warning" style="margin-left:6px;font-size:10.5px;">Retur Nett (RX)</span>' : ''}
            </div>
            <div class="cell-sub">${escapeHtml(tx.trace.productCategory)} · ${escapeHtml(tx.trace.salesTypeName)}</div>
          </td>
          <td class="num tabular" style="${isRet ? 'color:var(--warning);font-weight:600;' : ''}">${formatNumber(tx.quantity)}</td>
          <td class="num tabular" style="${isRet ? 'color:var(--warning);font-weight:600;' : ''}">${formatIDR(tx.resolvedAmount)}</td>
          <td class="tabular">
            <div class="cell-primary">${escapeHtml(tx.trace.rateDisplay)}</div>
            <div class="cell-sub">${escapeHtml(tx.trace.activeTierLabel)}</div>
          </td>
          <td style="font-family:var(--font-mono);font-size:11.5px;color:var(--text-secondary)">
            ${escapeHtml(tx.trace.formulaText)}
          </td>
          <td class="num tabular" style="font-weight:600;color:${isRet ? 'var(--warning)' : 'var(--accent)'}">
            ${formatIDR(tx.estimatedIncentive)}
          </td>
        </tr>
      `;
      }).join('')
    : `<tr><td colspan="7" class="empty-state"><p>Tidak ada transaksi pada kategori ini untuk ${escapeHtml(member.staffName)}.</p></td></tr>`;

  const simStrip = isSimulated
    ? `
      <div class="alert-banner info" style="margin-bottom:0;">
        <div>
          <strong>Simulasi Tier Bolttech Toko (${formatPercent(summary.effectiveBolttechPct, 1)} → ${formatRatePercent(summary.activeBolttechRate)})</strong> — Menampilkan proyeksi insentif ${escapeHtml(member.staffName)} pada tier tersebut. Aktual Bolttech toko: ${formatPercent(summary.bolttechAchievementPct, 2)}.
        </div>
        <button class="btn btn-primary btn-sm" data-action="reset-simulation">Kembali ke Aktual</button>
      </div>
    `
    : '';

  return `
    <div class="stack-lg">
      ${simStrip}

      <!-- Staff Spotlight Hero Card with Larger Editable Photo & AR Bolttech -->
      <div class="staff-hero-card">
        <div class="staff-hero-left">
          <div class="portrait-editor">
            ${renderAvatarHtml(member, 'xl')}
            <div class="portrait-actions">
              <button class="btn btn-secondary btn-xs"
                      data-action="change-staff-photo"
                      data-staff="${escapeHtml(member.staffName)}"
                      title="Ganti foto profil langsung dari perangkat">
                Ubah Foto
              </button>
              ${member.hasCustomPhoto
                ? `<button class="btn btn-ghost btn-xs"
                           data-action="reset-staff-photo"
                           data-staff="${escapeHtml(member.staffName)}"
                           title="Kembalikan ke foto default Drive">
                     Reset
                   </button>`
                : ''}
            </div>
          </div>

          <div class="staff-hero-info">
            <div class="page-eyebrow">
              ${escapeHtml(member.position)}${member.nik ? ` · NIK ${escapeHtml(member.nik)}` : ''} · ${escapeHtml(formatMonthID(estimate.monthKey))}
            </div>
            <h1 class="staff-hero-name">${escapeHtml(member.staffName)}</h1>
            <div class="staff-hero-badges">
              <span class="badge badge-accent">Estimasi Pribadi</span>
              <span class="badge ${member.arBolttechPct >= 40 ? 'badge-success' : 'badge-neutral'} tabular"
                    title="Attach Rate Bolttech = Unit Bolttech ÷ All Core Device (iPhone + iPad + MacBook)">
                AR Bolttech: ${formatPercent(member.arBolttechPct, 1)} (${member.bolttechUnits}/${member.coreDeviceUnits} device)
              </span>
              <span class="badge badge-success">
                Tier Bolttech Toko: ${formatRatePercent(summary.activeBolttechRate)} (${formatPercent(summary.effectiveBolttechPct, 1)})
              </span>
            </div>
          </div>
        </div>

        <div class="staff-hero-right">
          <div class="staff-hero-est-label">Estimasi Insentif Pribadi</div>
          <div class="staff-hero-est-value tabular">${formatIDR(member.estimatedIncentive)}</div>
          <div class="staff-hero-est-sub tabular">
            Sales MtD: <strong>${formatIDR(member.totalSales)}</strong> · Est. Closing: <strong>${formatCompactIDR(member.estimatedClosingSales)}</strong>
          </div>
          <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:10px;flex-wrap:wrap;">
            <button class="btn btn-secondary btn-sm" data-action="export-member-csv" data-staff="${escapeHtml(member.staffName)}">Export CSV Staff</button>
          </div>
        </div>
      </div>

      <!-- 5 Eligible Product Incentive Cards -->
      <div class="five-cat-grid">
        ${fiveCardsHtml}
      </div>

      <!-- Dual Interactive Daily Charts: Daily Trend Insentif + Daily Sales Actual -->
      <div class="grid-2">
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Daily Trend Estimasi Insentif</h2>
              <p class="card-subtitle">Pergerakan estimasi insentif harian ${escapeHtml(member.staffName.split(' ')[0])} (Core, Aksesoris, &amp; Bolttech).</p>
            </div>
            <div class="segmented">
              <button class="segmented-btn ${incChartMode === 'daily' ? 'active' : ''}" data-action="set-staff-inc-mode" data-mode="daily">Harian</button>
              <button class="segmented-btn ${incChartMode === 'cumulative' ? 'active' : ''}" data-action="set-staff-inc-mode" data-mode="cumulative">Kumulatif</button>
            </div>
          </div>
          ${renderStaffDailyIncentiveChart(member.dailySeries, { mode: incChartMode })}
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Daily Sales Actual</h2>
              <p class="card-subtitle">Nilai penjualan aktual ${escapeHtml(member.staffName.split(' ')[0])} setiap hari beserta garis rata-rata harian.</p>
            </div>
            <div class="segmented">
              <button class="segmented-btn ${salesChartMode === 'daily' ? 'active' : ''}" data-action="set-staff-sales-mode" data-mode="daily">Harian</button>
              <button class="segmented-btn ${salesChartMode === 'cumulative' ? 'active' : ''}" data-action="set-staff-sales-mode" data-mode="cumulative">Kumulatif</button>
            </div>
          </div>
          ${renderStaffDailySalesChart(member.dailySeries, { mode: salesChartMode, avgDailySales: ds.avgSalesPerActiveDay })}
        </div>
      </div>

      <!-- Bagan Summary Penjualan & Insentif Harian (di bawah grafik) -->
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Bagan Summary Harian ${escapeHtml(member.staffName)}</h2>
            <p class="card-subtitle">Ringkasan performa harian MtD (${summary.daysElapsed} hari berjalan dari ${summary.daysInMonth} hari bulan ${escapeHtml(formatMonthID(estimate.monthKey))}).</p>
          </div>
        </div>

        <div class="summary-strip-grid tabular">
          <div class="summary-tile">
            <span class="summary-tile-label">Hari Aktif Transaksi</span>
            <strong class="summary-tile-val">${formatNumber(ds.activeDays)} hari</strong>
            <span class="summary-tile-sub">Dari ${summary.daysElapsed} hari berjalan</span>
          </div>
          <div class="summary-tile">
            <span class="summary-tile-label">Rata-rata Sales / Hari Aktif</span>
            <strong class="summary-tile-val">${formatCompactIDR(ds.avgSalesPerActiveDay)}</strong>
            <span class="summary-tile-sub">Est. Closing ${formatCompactIDR(member.estimatedClosingSales)}</span>
          </div>
          <div class="summary-tile">
            <span class="summary-tile-label">Peak Sales Harian</span>
            <strong class="summary-tile-val">${ds.peakSalesDay ? formatCompactIDR(ds.peakSalesDay.actualSales) : 'Rp 0'}</strong>
            <span class="summary-tile-sub">${ds.peakSalesDay ? formatDateID(ds.peakSalesDay.date) : '-'}</span>
          </div>
          <div class="summary-tile">
            <span class="summary-tile-label">AR Bolttech Staff</span>
            <strong class="summary-tile-val" style="color:${member.arBolttechPct >= 40 ? 'var(--success)' : 'var(--accent)'}">${formatPercent(member.arBolttechPct, 1)}</strong>
            <span class="summary-tile-sub">${member.bolttechUnits} Bolttech ÷ ${member.coreDeviceUnits} Core Device</span>
          </div>
          <div class="summary-tile">
            <span class="summary-tile-label">Rata-rata Insentif / Hari Aktif</span>
            <strong class="summary-tile-val" style="color:var(--accent)">${formatIDR(ds.avgIncentivePerActiveDay)}</strong>
            <span class="summary-tile-sub">Peak ${ds.peakIncentiveDay ? formatIDR(ds.peakIncentiveDay.incentive) : 'Rp 0'}</span>
          </div>
          <div class="summary-tile">
            <span class="summary-tile-label">Kontribusi ke Toko</span>
            <strong class="summary-tile-val">${formatPercent(member.contributionPct, 1)}</strong>
            <span class="summary-tile-sub">${formatNumber(member.transactionCount)} trx valid</span>
          </div>
        </div>

        <div class="table-wrap" style="margin-top:18px;max-height:260px;overflow-y:auto;border:1px solid var(--border-hairline);border-radius:12px;">
          <table class="data-table">
            <thead>
              <tr>
                <th>Tanggal</th>
                <th class="num">Actual Sales</th>
                <th class="num">Trx</th>
                <th class="num">Core Device</th>
                <th class="num">Bolttech</th>
                <th class="num">AR Harian</th>
                <th class="num">Est. Insentif</th>
              </tr>
            </thead>
            <tbody>${dailySummaryTableRows}</tbody>
          </table>
        </div>
      </div>

      <!-- Insight Suportif & Motivasi Personal untuk Staff -->
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Insight &amp; Motivasi untuk ${escapeHtml(member.staffName)}</h2>
            <p class="card-subtitle">Rekomendasi suportif berbasis angka aktual untuk membantu memaksimalkan pencapaian dan insentif bulan ini.</p>
          </div>
        </div>
        ${renderInsightCards(member.insights)}
      </div>

      <!-- Komposisi 5 Kategori + Simulasi 4 Tier Bolttech -->
      <div class="grid-2">
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Komposisi Insentif 5 Kategori</h2>
              <p class="card-subtitle">Proporsi iPhone, iPad, MacBook, Aksesoris (+Watch), &amp; Bolttech.</p>
            </div>
          </div>
          ${renderStaffIncentiveMixChart(member.byProduct, member.estimatedIncentive)}
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Simulasi Tier Bolttech Pribadi</h2>
              <p class="card-subtitle">
                Revenue Bolttech Nett ${escapeHtml(member.staffName.split(' ')[0])}: <strong class="tabular">${formatIDR(member.bolttechRevenue)}</strong>. Klik tier untuk simulasi.
              </p>
            </div>
            ${isSimulated ? '<button class="btn btn-ghost btn-sm" data-action="reset-simulation">Reset</button>' : ''}
          </div>
          ${renderStaffBolttechTierChart(member.bolttechTierScenarios, member.bolttechRevenue)}
        </div>
      </div>

      <!-- Rincian Transaksi & Rumus -->
      <div class="card" style="padding:0;overflow:hidden;">
        <div style="padding:20px 24px 14px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;">
          <div>
            <h2 class="card-title">Rincian Transaksi &amp; Rumus (${formatNumber(filteredTx.length)})</h2>
            <p class="card-subtitle">Seluruh transaksi pada 5 kategori insentif aktif lengkap dengan rate &amp; rumus perhitungan.</p>
          </div>
          <div class="segmented" style="flex-wrap:wrap;">
            ${['all', 'iPhone', 'iPad', 'MacBook', 'Aksesoris', 'Bolttech'].map((cat) => `
              <button class="segmented-btn ${catFilter === cat ? 'active' : ''}"
                      data-action="set-staff-tx-cat" data-cat="${escapeHtml(cat)}">
                ${cat === 'all' ? 'Semua' : escapeHtml(cat)}
              </button>
            `).join('')}
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Tanggal</th>
                <th>Produk &amp; Tipe</th>
                <th class="num">Qty</th>
                <th class="num">Nilai</th>
                <th>Rate &amp; Tier</th>
                <th>Rumus Perhitungan</th>
                <th class="num">Est. Insentif</th>
              </tr>
            </thead>
            <tbody>${txRowsHtml}</tbody>
          </table>
        </div>
      </div>
    </div>
  `;
}

export function renderTeamSummaryView({ estimate, uiState }) {
  const { teamSummary, summary } = estimate;
  const selectedStaff = uiState.selectedStaffSpotlight || null;
  const isFullscreen = Boolean(uiState.staffFullscreen && selectedStaff);

  if (selectedStaff) {
    const member = teamSummary.find((m) => m.staffName === selectedStaff) || teamSummary[0];
    if (member) {
      const content = `
        ${renderStaffToggleBar({ teamSummary, selectedStaff: member.staffName, isFullscreen })}
        ${renderSingleStaffSpotlight({ estimate, member, uiState })}
      `;

      if (isFullscreen) {
        return `
          <div class="staff-fullscreen-overlay" id="staff-fullscreen-overlay">
            <div class="staff-fullscreen-inner">
              ${content}
            </div>
          </div>
        `;
      }

      return `<section class="stack-lg">${content}</section>`;
    }
  }

  // Overview Mode ("Semua Staff")
  const sortBy = uiState.teamSortBy || 'estimatedIncentive';
  const sortDir = uiState.teamSortDir || 'desc';
  const sorted = [...teamSummary].sort((a, b) => {
    const dir = sortDir === 'asc' ? 1 : -1;
    if (sortBy === 'staffName') return dir * a.staffName.localeCompare(b.staffName);
    return dir * ((Number(a[sortBy]) || 0) - (Number(b[sortBy]) || 0));
  });
  const sortArrow = (col) => (sortBy === col ? (sortDir === 'asc' ? ' ↑' : ' ↓') : '');

  const staffCardsHtml = sorted.map((m) => `
    <div class="staff-overview-card">
      <div class="staff-overview-top">
        <div style="display:flex;align-items:center;gap:14px;min-width:0;">
          ${renderAvatarHtml(m, 'md')}
          <div style="min-width:0;">
            <div class="staff-overview-name">${escapeHtml(m.staffName)}</div>
            <div class="cell-sub">${escapeHtml(m.position)}${m.nik ? ` · ${escapeHtml(m.nik)}` : ''}</div>
            <div style="margin-top:4px;display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
              <span class="badge ${m.arBolttechPct >= 40 ? 'badge-success' : 'badge-neutral'} tabular" style="font-size:11px;">
                AR Bolttech ${formatPercent(m.arBolttechPct, 1)}
              </span>
              <button class="link-subtle" data-action="change-staff-photo" data-staff="${escapeHtml(m.staffName)}">Ubah foto</button>
            </div>
          </div>
        </div>
        <button class="btn btn-secondary btn-sm"
                data-action="open-staff-fullscreen"
                data-staff="${escapeHtml(m.staffName)}"
                title="Buka profil staff ini dalam 1 layar penuh">
          ⛶ Full
        </button>
      </div>

      <div class="staff-overview-est">
        <span class="kpi-label">Estimasi Insentif Pribadi</span>
        <div class="staff-overview-est-val tabular">${formatIDR(m.estimatedIncentive)}</div>
      </div>

      <div class="staff-mini-breakdown tabular">
        <div>
          <span>Core (Unit)</span>
          <strong>${formatIDR(m.coreIncentive)}</strong>
        </div>
        <div>
          <span>Aksesoris (1%)</span>
          <strong>${formatIDR(m.aksesorisIncentive)}</strong>
        </div>
        <div>
          <span>Bolttech (${formatRatePercent(summary.activeBolttechRate)})</span>
          <strong>${formatIDR(m.bolttechIncentive)}</strong>
        </div>
      </div>

      <div class="staff-overview-footer">
        <span class="cell-sub tabular">Sales ${formatCompactIDR(m.totalSales)} · ${m.bolttechUnits}/${m.coreDeviceUnits} AR</span>
        <button class="btn btn-ghost btn-sm" data-action="select-staff-spotlight" data-staff="${escapeHtml(m.staffName)}">
          Detail &amp; Grafik →
        </button>
      </div>
    </div>
  `).join('');

  const tableRowsHtml = sorted.map((m) => `
    <tr class="clickable" data-action="select-staff-spotlight" data-staff="${escapeHtml(m.staffName)}">
      <td>
        <div style="display:flex;align-items:center;gap:12px;">
          ${renderAvatarHtml(m, 'sm')}
          <div>
            <div class="cell-primary">${escapeHtml(m.staffName)}</div>
            <div class="cell-sub">${escapeHtml(m.position)}${m.nik ? ` · NIK ${escapeHtml(m.nik)}` : ''}</div>
          </div>
        </div>
      </td>
      <td class="num tabular">${formatIDR(m.totalSales)}</td>
      <td class="num tabular">
        <div class="cell-primary" style="color:${m.arBolttechPct >= 40 ? 'var(--success)' : 'var(--text-primary)'}">${formatPercent(m.arBolttechPct, 1)}</div>
        <div class="cell-sub">${m.bolttechUnits}/${m.coreDeviceUnits} unit</div>
      </td>
      <td class="num tabular">${formatIDR(m.coreIncentive)}</td>
      <td class="num tabular">${formatIDR(m.aksesorisIncentive)}</td>
      <td class="num tabular">${formatIDR(m.bolttechIncentive)}</td>
      <td class="num tabular">
        <div class="cell-primary" style="color:var(--accent);font-weight:600;font-size:14.5px;">${formatIDR(m.estimatedIncentive)}</div>
      </td>
    </tr>
  `).join('');

  return `
    <section class="stack-lg">
      <div class="page-header">
        <div>
          <div class="page-eyebrow">Insentif per Staff · ${escapeHtml(formatMonthID(estimate.monthKey))}</div>
          <h1 class="page-title">Estimasi Insentif Staff</h1>
          <p class="page-subtitle">
            Pilih staff untuk melihat foto profil besar, Daily Trend Insentif, Daily Sales Actual, bagan summary, AR Bolttech, serta insight motivasi personal.
          </p>
        </div>
        <div class="page-actions">
          <button class="btn btn-secondary" data-action="export-team-csv">Export CSV per Staff</button>
        </div>
      </div>

      ${renderStaffToggleBar({ teamSummary, selectedStaff: null, isFullscreen: false })}

      <div class="staff-cards-grid">
        ${staffCardsHtml}
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Perbandingan Komponen Insentif per Staff</h2>
            <p class="card-subtitle">Arahkan kursor untuk melihat rincian Core, Aksesoris, Bolttech, dan AR Bolttech. Klik baris untuk membuka detail staff.</p>
          </div>
        </div>
        ${renderStaffComparisonChart(sorted)}
      </div>

      <div class="card" style="padding:0;overflow:hidden;">
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th class="sortable" data-action="sort-team" data-col="staffName">Staff${sortArrow('staffName')}</th>
                <th class="num sortable" data-action="sort-team" data-col="totalSales">Actual MtD${sortArrow('totalSales')}</th>
                <th class="num sortable" data-action="sort-team" data-col="arBolttechPct">AR Bolttech${sortArrow('arBolttechPct')}</th>
                <th class="num sortable" data-action="sort-team" data-col="coreIncentive">Core (Unit)${sortArrow('coreIncentive')}</th>
                <th class="num sortable" data-action="sort-team" data-col="aksesorisIncentive">Aksesoris (1%)${sortArrow('aksesorisIncentive')}</th>
                <th class="num sortable" data-action="sort-team" data-col="bolttechIncentive">Bolttech (${formatRatePercent(summary.activeBolttechRate)})${sortArrow('bolttechIncentive')}</th>
                <th class="num sortable" data-action="sort-team" data-col="estimatedIncentive">Est. Insentif Staff${sortArrow('estimatedIncentive')}</th>
              </tr>
            </thead>
            <tbody>${tableRowsHtml}</tbody>
          </table>
        </div>
      </div>
    </section>
  `;
}
