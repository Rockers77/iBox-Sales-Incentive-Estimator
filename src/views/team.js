/**
 * Halaman Staff (Insentif per Staff) — Redesign dengan:
 *  - Toggle cepat untuk masing-masing staff lengkap dengan Foto Staff (dari Drive Foto Staff)
 *  - Mode 1 Layar Full (Fullscreen Spotlight Presentation) untuk tiap staff
 *  - 5 Kartu Kategori Insentif (iPhone, iPad, MacBook, Aksesoris + Watch, Bolttech)
 *  - Grafik interaktif: Komposisi Insentif, Tren Harian/Kumulatif Staff, & Proyeksi 4 Tier Bolttech
 *  - Tanpa akumulasi insentif total toko (murni per staff).
 */

import {
  renderStaffBolttechTierChart,
  renderStaffComparisonChart,
  renderStaffDailyChart,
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
  const initials = escapeHtml(getInitials(member.staffName || member.name));
  if (member.photoUrl) {
    return `
      <span class="avatar-photo ${sizeClass}">
        <img src="${escapeHtml(member.photoUrl)}"
             alt="Foto ${escapeHtml(member.staffName || member.name)}"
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

function renderSingleStaffSpotlight({ estimate, member, uiState, isFullscreen }) {
  const { summary, isSimulated } = estimate;
  const chartMode = uiState.staffChartMode || 'incentive';
  const catFilter = uiState.staffTxCategory || 'all';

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
            : `Revenue ${formatCompactIDR(p.sales)} (${formatNumber(p.units)} unit)`}
        </div>
      </div>
    `;
  }).join('');

  const txRowsHtml = filteredTx.length
    ? filteredTx.map((tx) => `
        <tr>
          <td class="tabular" style="white-space:nowrap">
            <div class="cell-primary">${escapeHtml(formatDateID(tx.date))}</div>
            <div class="cell-sub">${escapeHtml(tx.posNumber || 'Manual')}</div>
          </td>
          <td>
            <div class="cell-primary">${escapeHtml(tx.productName)}</div>
            <div class="cell-sub">${escapeHtml(tx.trace.productCategory)} · ${escapeHtml(tx.trace.salesTypeName)}</div>
          </td>
          <td class="num tabular">${formatNumber(tx.quantity)}</td>
          <td class="num tabular">${formatIDR(tx.resolvedAmount)}</td>
          <td class="tabular">
            <div class="cell-primary">${escapeHtml(tx.trace.rateDisplay)}</div>
            <div class="cell-sub">${escapeHtml(tx.trace.activeTierLabel)}</div>
          </td>
          <td style="font-family:var(--font-mono);font-size:11.5px;color:var(--text-secondary)">
            ${escapeHtml(tx.trace.formulaText)}
          </td>
          <td class="num tabular" style="font-weight:600;color:var(--accent)">
            ${formatIDR(tx.estimatedIncentive)}
          </td>
        </tr>
      `).join('')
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

      <!-- Staff Spotlight Hero Card with Real Photo -->
      <div class="staff-hero-card">
        <div class="staff-hero-left">
          ${renderAvatarHtml(member, 'xl')}
          <div class="staff-hero-info">
            <div class="page-eyebrow">
              ${escapeHtml(member.position)}${member.nik ? ` · NIK ${escapeHtml(member.nik)}` : ''} · ${escapeHtml(formatMonthID(estimate.monthKey))}
            </div>
            <h1 class="staff-hero-name">${escapeHtml(member.staffName)}</h1>
            <div class="staff-hero-badges">
              <span class="badge badge-accent">Estimasi Pribadi</span>
              <span class="badge badge-success">
                Bolttech Toko: ${formatPercent(summary.effectiveBolttechPct, 1)} (${formatRatePercent(summary.activeBolttechRate)})
              </span>
              <span class="badge badge-neutral tabular">
                Kontribusi Toko: ${formatPercent(member.contributionPct, 1)} · ${formatNumber(member.eligibleTxCount)} item insentif
              </span>
            </div>
          </div>
        </div>

        <div class="staff-hero-right">
          <div class="staff-hero-est-label">Estimasi Insentif Bulan Ini</div>
          <div class="staff-hero-est-value tabular">${formatIDR(member.estimatedIncentive)}</div>
          <div class="staff-hero-est-sub tabular">
            Total Penjualan Staff: <strong>${formatIDR(member.totalSales)}</strong>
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

      <!-- Interactive Charts Grid -->
      <div class="grid-2">
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Tren Harian ${escapeHtml(member.staffName.split(' ')[0])}</h2>
              <p class="card-subtitle">Arahkan kursor pada batang/titik grafik untuk melihat rincian insentif per hari.</p>
            </div>
            <div class="segmented">
              <button class="segmented-btn ${chartMode === 'incentive' ? 'active' : ''}" data-action="set-staff-chart-mode" data-mode="incentive">Insentif</button>
              <button class="segmented-btn ${chartMode === 'cumulative' ? 'active' : ''}" data-action="set-staff-chart-mode" data-mode="cumulative">Kumulatif</button>
              <button class="segmented-btn ${chartMode === 'sales' ? 'active' : ''}" data-action="set-staff-chart-mode" data-mode="sales">Penjualan</button>
            </div>
          </div>
          ${renderStaffDailyChart(member.dailySeries, { mode: chartMode })}
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Komposisi Insentif 5 Kategori</h2>
              <p class="card-subtitle">Proporsi estimasi insentif dari iPhone, iPad, MacBook, Aksesoris (+Watch), &amp; Bolttech.</p>
            </div>
          </div>
          ${renderStaffIncentiveMixChart(member.byProduct, member.estimatedIncentive)}
        </div>
      </div>

      <!-- Interactive Bolttech Store-Tier Simulator for this Staff -->
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Simulasi Tier Bolttech Toko untuk ${escapeHtml(member.staffName)}</h2>
            <p class="card-subtitle">
              Revenue Bolttech staff ini: <strong class="tabular">${formatIDR(member.bolttechRevenue)}</strong> (${formatNumber(member.bolttechUnits)} unit).
              Klik salah satu kartu tier di bawah untuk menyimulasikan estimasi insentif jika pencapaian Bolttech toko berada di tier tersebut.
            </p>
          </div>
          ${isSimulated
            ? '<button class="btn btn-ghost btn-sm" data-action="reset-simulation">Kembali ke Aktual</button>'
            : `<span class="badge badge-neutral tabular">Aktual Bolttech Toko: ${formatPercent(summary.bolttechAchievementPct, 2)}</span>`}
        </div>
        ${renderStaffBolttechTierChart(member.bolttechTierScenarios, member.bolttechRevenue)}
      </div>

      <!-- Filterable Traced Transactions Table -->
      <div class="card" style="padding:0;overflow:hidden;">
        <div style="padding:20px 24px 14px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;">
          <div>
            <h2 class="card-title">Rincian Transaksi &amp; Rumus (${formatNumber(filteredTx.length)})</h2>
            <p class="card-subtitle">Menampilkan transaksi dalam 5 kategori insentif aktif beserta rumus perhitungan masing-masing baris.</p>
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

  // If a specific staff is selected via toggle (normal or fullscreen)
  if (selectedStaff) {
    const member = teamSummary.find((m) => m.staffName === selectedStaff) || teamSummary[0];
    if (member) {
      const content = `
        ${renderStaffToggleBar({ teamSummary, selectedStaff: member.staffName, isFullscreen })}
        ${renderSingleStaffSpotlight({ estimate, member, uiState, isFullscreen })}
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

  // Overview Mode: "Semua Staff" — Cards Grid with real photos + Interactive Stacked Comparison Chart + Sortable Table (NO store incentive total!)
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
        <div style="display:flex;align-items:center;gap:13px;min-width:0;">
          ${renderAvatarHtml(m, 'md')}
          <div style="min-width:0;">
            <div class="staff-overview-name">${escapeHtml(m.staffName)}</div>
            <div class="cell-sub">${escapeHtml(m.position)}${m.nik ? ` · ${escapeHtml(m.nik)}` : ''}</div>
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
        <span class="cell-sub tabular">Sales ${formatCompactIDR(m.totalSales)} · ${formatPercent(m.contributionPct, 1)} toko</span>
        <button class="btn btn-ghost btn-sm" data-action="select-staff-spotlight" data-staff="${escapeHtml(m.staffName)}">
          Detail &amp; Grafik →
        </button>
      </div>
    </div>
  `).join('');

  const tableRowsHtml = sorted.map((m) => `
    <tr class="clickable" data-action="select-staff-spotlight" data-staff="${escapeHtml(m.staffName)}">
      <td>
        <div style="display:flex;align-items:center;gap:11px;">
          ${renderAvatarHtml(m, 'sm')}
          <div>
            <div class="cell-primary">${escapeHtml(m.staffName)}</div>
            <div class="cell-sub">${escapeHtml(m.position)}${m.nik ? ` · NIK ${escapeHtml(m.nik)}` : ''}</div>
          </div>
        </div>
      </td>
      <td class="num tabular">${formatIDR(m.totalSales)}</td>
      <td class="num tabular">${formatIDR(m.coreIncentive)}</td>
      <td class="num tabular">${formatIDR(m.aksesorisIncentive)}</td>
      <td class="num tabular">${formatIDR(m.bolttechIncentive)}</td>
      <td class="num tabular">${formatPercent(m.contributionPct, 1)}</td>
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
            Pilih nama staff di bawah untuk melihat profil, foto, grafik interaktif, atau tampilkan dalam mode <strong>1 Layar Full</strong>.
          </p>
        </div>
        <div class="page-actions">
          <button class="btn btn-secondary" data-action="export-team-csv">Export CSV per Staff</button>
        </div>
      </div>

      ${renderStaffToggleBar({ teamSummary, selectedStaff: null, isFullscreen: false })}

      <div class="estimate-banner">
        <div class="estimate-banner-left">
          <span class="estimate-pill">Per Staff</span>
          <span>
            Perhitungan insentif ditampilkan per masing-masing staff berdasarkan 5 kategori aktif.
            Rate Bolttech saat ini: <strong>${formatRatePercent(summary.activeBolttechRate)}</strong> (pencapaian Bolttech toko <strong>${formatPercent(summary.effectiveBolttechPct, 2)}</strong>).
          </span>
        </div>
      </div>

      <!-- Staff Profile Cards Grid (with real Drive photos) -->
      <div class="staff-cards-grid">
        ${staffCardsHtml}
      </div>

      <!-- Interactive Comparison Chart (Core vs Aksesoris vs Bolttech per Staff) -->
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Grafik Interaktif Perbandingan Komponen Insentif per Staff</h2>
            <p class="card-subtitle">Arahkan kursor untuk melihat rincian Core, Aksesoris, dan Bolttech. Klik baris staff untuk membuka halaman detailnya.</p>
          </div>
        </div>
        ${renderStaffComparisonChart(sorted)}
      </div>

      <!-- Sortable Summary Table -->
      <div class="card" style="padding:0;overflow:hidden;">
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th class="sortable" data-action="sort-team" data-col="staffName">Staff${sortArrow('staffName')}</th>
                <th class="num sortable" data-action="sort-team" data-col="totalSales">Total Sales${sortArrow('totalSales')}</th>
                <th class="num sortable" data-action="sort-team" data-col="coreIncentive">Core (Unit)${sortArrow('coreIncentive')}</th>
                <th class="num sortable" data-action="sort-team" data-col="aksesorisIncentive">Aksesoris (1%)${sortArrow('aksesorisIncentive')}</th>
                <th class="num sortable" data-action="sort-team" data-col="bolttechIncentive">Bolttech (${formatRatePercent(summary.activeBolttechRate)})${sortArrow('bolttechIncentive')}</th>
                <th class="num sortable" data-action="sort-team" data-col="contributionPct">Kontribusi${sortArrow('contributionPct')}</th>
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
