/**
 * Summary Insentif Tim & Member Detail Views.
 */

import {
  escapeHtml,
  formatCompactIDR,
  formatDateID,
  formatIDR,
  formatMonthID,
  formatNumber,
  formatPercent,
  getInitials
} from '../formatters.js';

export function renderTeamSummaryView({ estimate, uiState }) {
  const { teamSummary, summary } = estimate;
  const sortBy = uiState.teamSortBy || 'estimatedIncentive';
  const sortDir = uiState.teamSortDir || 'desc';

  const sorted = [...teamSummary].sort((a, b) => {
    const dir = sortDir === 'asc' ? 1 : -1;
    if (sortBy === 'staffName') return dir * a.staffName.localeCompare(b.staffName);
    return dir * ((Number(a[sortBy]) || 0) - (Number(b[sortBy]) || 0));
  });

  const sortArrow = (col) => (sortBy === col ? (sortDir === 'asc' ? ' ↑' : ' ↓') : '');

  const rowsHtml = sorted.length
    ? sorted.map((m) => {
        const topProducts = m.byProduct.slice(0, 2)
          .map((p) => `${escapeHtml(p.category || p.productRuleName)}: ${formatCompactIDR(p.estimatedIncentive)}`)
          .join(' · ');
        const topTypes = m.bySalesType.slice(0, 2)
          .map((st) => `${escapeHtml(st.salesTypeName)} (${formatCompactIDR(st.estimatedIncentive)})`)
          .join(' · ');

        return `
          <tr class="clickable" data-action="open-member" data-staff="${escapeHtml(m.staffName)}">
            <td>
              <div style="display:flex;align-items:center;gap:11px;">
                <span class="avatar">${escapeHtml(getInitials(m.staffName))}</span>
                <div>
                  <div class="cell-primary">${escapeHtml(m.staffName)}</div>
                  <div class="cell-sub">${escapeHtml(m.position)}${m.nik ? ` · NIK ${escapeHtml(m.nik)}` : ''}</div>
                </div>
              </div>
            </td>
            <td class="num tabular">
              <div class="cell-primary">${formatIDR(m.totalSales)}</div>
            </td>
            <td class="num tabular">${formatNumber(m.transactionCount)}</td>
            <td class="num tabular">${formatNumber(m.unitsSold)}</td>
            <td class="num tabular">
              <div style="font-weight:600">${formatPercent(m.contributionPct, 1)}</div>
              <div class="bar-track" style="width:76px;margin-left:auto;margin-top:4px;height:5px;">
                <div class="bar-fill" style="width:${Math.min(100, m.contributionPct).toFixed(1)}%"></div>
              </div>
            </td>
            <td>
              <div class="cell-sub" style="margin-top:0;color:var(--text-secondary)">${topProducts || '-'}</div>
              <div class="cell-sub">${topTypes || '-'}</div>
            </td>
            <td class="num tabular">
              <div class="cell-primary" style="color:var(--accent);font-size:14.5px;font-weight:600;">${formatIDR(m.estimatedIncentive)}</div>
              <div class="cell-sub">Klik untuk rincian →</div>
            </td>
          </tr>
        `;
      }).join('')
    : `
      <tr>
        <td colspan="7">
          <div class="empty-state">
            <h3>Belum ada data anggota tim</h3>
            <p>Tambahkan anggota tim melalui halaman Pengaturan atau sinkronkan dari Google Sheets Dashboard 2.</p>
          </div>
        </td>
      </tr>
    `;

  return `
    <section class="stack-lg">
      <div class="page-header">
        <div>
          <div class="page-eyebrow">Summary Insentif Tim · ${escapeHtml(formatMonthID(estimate.monthKey))}</div>
          <h1 class="page-title">Estimasi Insentif Tim</h1>
          <p class="page-subtitle">
            Peringkat penjualan, kontribusi toko, dan estimasi insentif per anggota tim berdasarkan tier aktif <strong>${escapeHtml(summary.activeTier?.label || '-')}</strong> (${formatPercent(summary.effectiveAchievementPct, 2)} target toko).
          </p>
        </div>
        <div class="page-actions">
          <button class="btn btn-secondary" data-action="export-team-csv">Export Summary CSV</button>
        </div>
      </div>

      <div class="estimate-banner">
        <div class="estimate-banner-left">
          <span class="estimate-pill">Estimasi</span>
          <span>Klik baris nama anggota tim untuk melihat seluruh daftar transaksi, rate yang diterapkan, dan rincian perhitungan insentifnya.</span>
        </div>
        <span class="badge badge-accent tabular">Total Estimasi Tim: ${formatIDR(summary.totalEstimatedIncentive)}</span>
      </div>

      <div class="card" style="padding:0;overflow:hidden;">
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th class="sortable" data-action="sort-team" data-col="staffName">Anggota Tim${sortArrow('staffName')}</th>
                <th class="num sortable" data-action="sort-team" data-col="totalSales">Total Penjualan${sortArrow('totalSales')}</th>
                <th class="num sortable" data-action="sort-team" data-col="transactionCount">Transaksi${sortArrow('transactionCount')}</th>
                <th class="num sortable" data-action="sort-team" data-col="unitsSold">Produk Terjual${sortArrow('unitsSold')}</th>
                <th class="num sortable" data-action="sort-team" data-col="contributionPct">Kontribusi Toko${sortArrow('contributionPct')}</th>
                <th>Ringkasan Produk &amp; Tipe</th>
                <th class="num sortable" data-action="sort-team" data-col="estimatedIncentive">Estimasi Insentif${sortArrow('estimatedIncentive')}</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
      </div>
    </section>
  `;
}

export function renderMemberDetailView({ estimate, staffName }) {
  const member = estimate.teamSummary.find((m) => m.staffName === staffName);
  if (!member) {
    return `
      <div class="card empty-state">
        <h3>Anggota tim tidak ditemukan</h3>
        <p style="margin-bottom:14px;">Data untuk "${escapeHtml(staffName)}" tidak tersedia pada periode ini.</p>
        <button class="btn btn-primary" data-nav="team">Kembali ke Summary Tim</button>
      </div>
    `;
  }

  const { summary } = estimate;

  const productRows = member.byProduct.length
    ? member.byProduct.map((p) => `
        <tr>
          <td>
            <div class="cell-primary">${escapeHtml(p.productRuleName)}</div>
            <div class="cell-sub">${escapeHtml(p.category)}</div>
          </td>
          <td class="num tabular">${formatNumber(p.transactions)}</td>
          <td class="num tabular">${formatNumber(p.units)}</td>
          <td class="num tabular">${formatIDR(p.sales)}</td>
          <td class="num tabular" style="font-weight:600;color:var(--accent)">${formatIDR(p.estimatedIncentive)}</td>
        </tr>
      `).join('')
    : '<tr><td colspan="5" style="text-align:center;color:var(--text-tertiary)">Belum ada transaksi.</td></tr>';

  const typeRows = member.bySalesType.length
    ? member.bySalesType.map((st) => `
        <tr>
          <td class="cell-primary">${escapeHtml(st.salesTypeName)}</td>
          <td class="num tabular">${formatNumber(st.transactions)}</td>
          <td class="num tabular">${formatNumber(st.units)}</td>
          <td class="num tabular">${formatIDR(st.sales)}</td>
          <td class="num tabular" style="font-weight:600;color:var(--accent)">${formatIDR(st.estimatedIncentive)}</td>
        </tr>
      `).join('')
    : '<tr><td colspan="5" style="text-align:center;color:var(--text-tertiary)">Belum ada transaksi.</td></tr>';

  const txRows = member.transactions.length
    ? member.transactions.map((tx) => `
        <tr>
          <td class="tabular" style="white-space:nowrap">
            <div class="cell-primary">${escapeHtml(formatDateID(tx.date))}</div>
            <div class="cell-sub">${escapeHtml(tx.posNumber || 'Manual')}</div>
          </td>
          <td>
            <div class="cell-primary">${escapeHtml(tx.productName)}</div>
            <div class="cell-sub">${escapeHtml(tx.trace.productRuleName)} · ${escapeHtml(tx.category)}</div>
          </td>
          <td><span class="badge badge-neutral">${escapeHtml(tx.trace.salesTypeName)}</span></td>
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
    : '<tr><td colspan="8" class="empty-state"><p>Belum ada transaksi valid untuk anggota ini pada bulan berjalan.</p></td></tr>';

  return `
    <section class="stack-lg">
      <div>
        <button class="btn btn-ghost btn-sm" data-nav="team" style="margin-bottom:10px;padding-left:0;">← Kembali ke Summary Insentif Tim</button>
        <div class="page-header" style="margin-bottom:0;">
          <div style="display:flex;align-items:center;gap:16px;">
            <span class="avatar lg">${escapeHtml(getInitials(member.staffName))}</span>
            <div>
              <div class="page-eyebrow">${escapeHtml(member.position)}${member.nik ? ` · NIK ${escapeHtml(member.nik)}` : ''} · ${escapeHtml(formatMonthID(estimate.monthKey))}</div>
              <h1 class="page-title">${escapeHtml(member.staffName)}</h1>
            </div>
          </div>
          <div class="page-actions">
            <span class="badge badge-accent">Tier Toko: ${escapeHtml(summary.activeTier?.label || '-')} (${formatPercent(summary.effectiveAchievementPct, 2)})</span>
            <button class="btn btn-secondary" data-action="export-member-csv" data-staff="${escapeHtml(member.staffName)}">Export Rincian CSV</button>
          </div>
        </div>
      </div>

      <div class="grid-kpi">
        <div class="kpi-card">
          <div class="kpi-label-row">
            <span class="kpi-label">Estimasi Insentif</span>
            <span class="badge badge-accent">Estimasi</span>
          </div>
          <div class="kpi-value accent tabular">${formatIDR(member.estimatedIncentive)}</div>
          <div class="kpi-meta">Mengikuti tier pencapaian toko terkini</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Total Penjualan</div>
          <div class="kpi-value tabular">${formatIDR(member.totalSales)}</div>
          <div class="kpi-meta tabular">Kontribusi ${formatPercent(member.contributionPct, 2)} dari total toko</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Jumlah Transaksi Valid</div>
          <div class="kpi-value tabular">${formatNumber(member.transactionCount)}</div>
          <div class="kpi-meta">Transaksi retur/batal tidak dihitung</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Total Produk Terjual</div>
          <div class="kpi-value tabular">${formatNumber(member.unitsSold)} <span style="font-size:14px;font-weight:500;color:var(--text-secondary)">unit</span></div>
          <div class="kpi-meta">${member.byProduct.length} kelompok produk</div>
        </div>
      </div>

      <div class="grid-2">
        <div class="card" style="padding:0;overflow:hidden;">
          <div style="padding:20px 22px 12px;">
            <h2 class="card-title">Rincian Insentif per Produk</h2>
            <p class="card-subtitle">Akumulasi estimasi berdasarkan kelompok rule produk.</p>
          </div>
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Produk / Rule</th>
                  <th class="num">Trx</th>
                  <th class="num">Unit</th>
                  <th class="num">Penjualan</th>
                  <th class="num">Est. Insentif</th>
                </tr>
              </thead>
              <tbody>${productRows}</tbody>
            </table>
          </div>
        </div>

        <div class="card" style="padding:0;overflow:hidden;">
          <div style="padding:20px 22px 12px;">
            <h2 class="card-title">Rincian Insentif per Tipe Penjualan</h2>
            <p class="card-subtitle">Perbedaan rate antar tipe penjualan (Reguler, Financing, Bundling, dll.).</p>
          </div>
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Tipe Penjualan</th>
                  <th class="num">Trx</th>
                  <th class="num">Unit</th>
                  <th class="num">Penjualan</th>
                  <th class="num">Est. Insentif</th>
                </tr>
              </thead>
              <tbody>${typeRows}</tbody>
            </table>
          </div>
        </div>
      </div>

      <div class="card" style="padding:0;overflow:hidden;">
        <div style="padding:20px 22px 14px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;">
          <div>
            <h2 class="card-title">Seluruh Transaksi &amp; Penelusuran Rumus (${formatNumber(member.transactions.length)})</h2>
            <p class="card-subtitle">Setiap baris menampilkan rate aktual dan rumus estimasi yang digunakan secara transparan.</p>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Tanggal</th>
                <th>Produk</th>
                <th>Tipe</th>
                <th class="num">Qty</th>
                <th class="num">Nilai</th>
                <th>Rate &amp; Tier</th>
                <th>Rincian Rumus Perhitungan</th>
                <th class="num">Est. Insentif</th>
              </tr>
            </thead>
            <tbody>${txRows}</tbody>
          </table>
        </div>
      </div>
    </section>
  `;
}
