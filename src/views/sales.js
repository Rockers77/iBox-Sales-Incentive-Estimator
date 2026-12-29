/**
 * Data Penjualan View — Search, Filter, CRUD, Formula Inspection, Import & Export.
 * Displays per-row staff incentive without a store-wide accumulated incentive total.
 */

import {
  escapeHtml,
  formatDateID,
  formatIDR,
  formatMonthID,
  formatNumber
} from '../formatters.js';

export function filterTransactions(allMonthTransactions, filters) {
  const q = String(filters.search || '').trim().toLowerCase();
  return allMonthTransactions.filter((tx) => {
    const isActiveRow = (tx.status === 'valid' || tx.isBolttechReturn) && !tx.deleted;
    if (filters.status === 'eligible' && (!isActiveRow || !tx.eligible)) return false;
    if (filters.status === 'valid' && !isActiveRow) return false;
    if (filters.status === 'excluded' && isActiveRow) return false;
    if (filters.dateFrom && tx.date < filters.dateFrom) return false;
    if (filters.dateTo && tx.date > filters.dateTo) return false;
    if (filters.staff && tx.staffName !== filters.staff) return false;
    if (filters.category && tx.category !== filters.category) return false;
    if (filters.salesType && tx.salesTypeId !== filters.salesType) return false;
    if (q) {
      const hay = `${tx.productName} ${tx.staffName} ${tx.posNumber || ''} ${tx.category} ${tx.notes || ''} ${tx.brand || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function renderSalesView({ estimate, config, uiState }) {
  const filters = uiState.salesFilters;
  const filtered = filterTransactions(estimate.allMonthTransactions, filters);

  const activeFiltered = filtered.filter((t) => (t.status === 'valid' || t.isBolttechReturn) && !t.deleted);
  const filteredSales = activeFiltered.reduce((s, t) => s + t.resolvedAmount, 0);
  const filteredUnits = activeFiltered.reduce((s, t) => s + (Number(t.quantity) || 0), 0);

  const pageSize = uiState.salesPageSize || 25;
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(Math.max(1, uiState.salesPage || 1), totalPages);
  const startIdx = (currentPage - 1) * pageSize;
  const pageRows = filtered.slice(startIdx, startIdx + pageSize);

  const staffOptions = Array.from(new Set([
    ...(config.teamMembers || []).map((m) => m.name),
    ...estimate.allMonthTransactions.map((t) => t.staffName)
  ].filter(Boolean))).sort();

  const categoryOptions = Array.from(new Set([
    ...(config.categories || []),
    ...estimate.allMonthTransactions.map((t) => t.category)
  ].filter(Boolean))).sort();

  const rowsHtml = pageRows.length
    ? pageRows.map((tx) => {
        const isRet = Boolean(tx.isBolttechReturn);
        const isExcluded = (tx.status !== 'valid' && !isRet) || tx.deleted;
        const isNonEligible = !isExcluded && !tx.eligible;
        const sourceBadge = tx.source === 'gsheets'
          ? (tx.isEdited ? '<span class="badge badge-warning">Sheets (Diedit)</span>' : '<span class="badge badge-neutral">Sheets</span>')
          : tx.source === 'import'
            ? '<span class="badge badge-neutral">Import</span>'
            : '<span class="badge badge-accent">Manual</span>';

        return `
          <tr class="${isExcluded ? 'row-excluded' : ''}">
            <td class="tabular" style="white-space:nowrap">
              <div class="cell-primary">${escapeHtml(formatDateID(tx.date))}</div>
              <div class="cell-sub">${escapeHtml(tx.posNumber || (tx.source === 'manual' ? 'Input Manual' : '-'))}</div>
            </td>
            <td>
              <div class="cell-primary">${escapeHtml(tx.staffName)}</div>
              <div class="cell-sub">${sourceBadge}${isRet ? ' <span class="badge badge-warning">Retur Nett (RX)</span>' : ''}</div>
            </td>
            <td style="max-width:260px">
              <div class="cell-primary" style="overflow:hidden;text-overflow:ellipsis">${escapeHtml(tx.productName)}</div>
              <div class="cell-sub">
                ${escapeHtml(tx.category)}
                ${tx.notes ? ` · ${escapeHtml(tx.notes)}` : ''}
              </div>
            </td>
            <td>
              <span class="badge badge-neutral">${escapeHtml(tx.salesTypeName || tx.salesTypeId)}</span>
            </td>
            <td class="num tabular" style="${isRet ? 'color:var(--warning);font-weight:600;' : ''}">${formatNumber(tx.quantity)}</td>
            <td class="num tabular">
              <div class="cell-primary" style="${isRet ? 'color:var(--warning);font-weight:600;' : ''}">${formatIDR(tx.resolvedAmount)}</div>
              ${tx.source === 'gsheets' && tx.grossAmount !== tx.srpAmount
                ? `<div class="cell-sub">${tx.category === 'Bolttech' || config.salesValueBasis !== 'Gross' ? `Gross ${formatIDR(tx.grossAmount)}` : `SRP ${formatIDR(tx.srpAmount)}`}</div>`
                : ''}
            </td>
            <td class="num tabular">
              ${isExcluded
                ? `<span class="badge badge-danger">${tx.deleted ? 'Dihapus' : 'Dibatalkan / Retur'}</span>`
                : isNonEligible
                  ? `<span class="badge badge-neutral">Non-Insentif</span>`
                  : `
                    <div class="cell-primary" style="color:${isRet ? 'var(--warning)' : 'var(--accent)'}">${formatIDR(tx.estimatedIncentive)}</div>
                    <div class="cell-sub">
                      <button class="formula-chip" data-action="show-formula" data-tx-id="${escapeHtml(tx.id)}" title="Lihat rincian rumus perhitungan">
                        ${escapeHtml(tx.trace?.rateDisplay || '-')} · Rumus
                      </button>
                    </div>
                  `}
            </td>
            <td style="white-space:nowrap">
              <button class="btn btn-ghost btn-sm" data-action="edit-tx" data-tx-id="${escapeHtml(tx.id)}">Edit</button>
              ${isExcluded
                ? `<button class="btn btn-ghost btn-sm" data-action="restore-tx" data-tx-id="${escapeHtml(tx.id)}" data-synced="${tx.source === 'gsheets'}">Pulihkan</button>`
                : `<button class="btn btn-danger-ghost btn-sm" data-action="delete-tx" data-tx-id="${escapeHtml(tx.id)}" data-synced="${tx.source === 'gsheets'}">Hapus</button>`}
            </td>
          </tr>
        `;
      }).join('')
    : `
      <tr>
        <td colspan="8">
          <div class="empty-state">
            <h3>Tidak ada transaksi yang cocok</h3>
            <p>Ubah filter pencarian atau tambahkan transaksi baru untuk periode ${escapeHtml(formatMonthID(estimate.monthKey))}.</p>
          </div>
        </td>
      </tr>
    `;

  return `
    <section class="stack-lg">
      <div class="page-header">
        <div>
          <div class="page-eyebrow">Data Penjualan · ${escapeHtml(formatMonthID(estimate.monthKey))}</div>
          <h1 class="page-title">Transaksi Penjualan</h1>
          <p class="page-subtitle">
            Kelola transaksi tersinkron dari Google Sheets <strong>Dashboard 2</strong> maupun input manual. Insentif otomatis dihitung per staff untuk 5 kategori aktif.
          </p>
        </div>
        <div class="page-actions">
          <button class="btn btn-secondary" data-action="trigger-import-tx">Import CSV/JSON</button>
          <button class="btn btn-secondary" data-action="export-sales-csv">Export CSV</button>
          <button class="btn btn-primary" data-action="open-tx-modal">+ Tambah Transaksi</button>
        </div>
      </div>

      <div class="card card-compact">
        <div class="filter-bar">
          <div class="field">
            <label for="f-search">Cari Transaksi</label>
            <input id="f-search" type="search" class="input" placeholder="Produk, POS, staff, catatan…" value="${escapeHtml(filters.search)}" data-filter="search" />
          </div>
          <div class="field">
            <label for="f-date-from">Dari Tanggal</label>
            <input id="f-date-from" type="date" class="input" value="${escapeHtml(filters.dateFrom)}" data-filter="dateFrom" />
          </div>
          <div class="field">
            <label for="f-date-to">Sampai Tanggal</label>
            <input id="f-date-to" type="date" class="input" value="${escapeHtml(filters.dateTo)}" data-filter="dateTo" />
          </div>
          <div class="field">
            <label for="f-staff">Staff</label>
            <select id="f-staff" class="select" data-filter="staff">
              <option value="">Semua Staff</option>
              ${staffOptions.map((s) => `<option value="${escapeHtml(s)}" ${filters.staff === s ? 'selected' : ''}>${escapeHtml(s)}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label for="f-category">Kategori Produk</label>
            <select id="f-category" class="select" data-filter="category">
              <option value="">Semua Kategori</option>
              ${categoryOptions.map((c) => `<option value="${escapeHtml(c)}" ${filters.category === c ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label for="f-salestype">Tipe Penjualan</label>
            <select id="f-salestype" class="select" data-filter="salesType">
              <option value="">Semua Tipe</option>
              ${(config.salesTypes || []).map((st) => `<option value="${escapeHtml(st.id)}" ${filters.salesType === st.id ? 'selected' : ''}>${escapeHtml(st.name)}</option>`).join('')}
            </select>
          </div>
        </div>

        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:14px;padding-top:12px;border-top:1px solid var(--border-hairline);flex-wrap:wrap;">
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            <div class="segmented">
              <button class="segmented-btn ${filters.status === 'eligible' ? 'active' : ''}" data-action="set-tx-status-filter" data-status="eligible">5 Kategori Insentif (${estimate.summary.eligibleTransactionCount + (estimate.summary.bolttechReturnCount || 0)})</button>
              <button class="segmented-btn ${filters.status === 'valid' ? 'active' : ''}" data-action="set-tx-status-filter" data-status="valid">Semua Valid (${estimate.summary.validTransactionCount + (estimate.summary.bolttechReturnCount || 0)})</button>
              <button class="segmented-btn ${filters.status === 'excluded' ? 'active' : ''}" data-action="set-tx-status-filter" data-status="excluded">Retur / Batal (${estimate.summary.excludedTransactionCount})</button>
            </div>
            <button class="btn btn-ghost btn-sm" data-action="reset-sales-filters">Reset Filter</button>
          </div>
          <div class="tabular" style="font-size:13px;color:var(--text-secondary);">
            Menampilkan <strong>${formatNumber(filtered.length)}</strong> baris ·
            Nilai Penjualan: <strong>${formatIDR(filteredSales)}</strong> (${formatNumber(filteredUnits)} unit)
          </div>
        </div>
      </div>

      <div class="card" style="padding:0;overflow:hidden;">
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Tanggal &amp; Ref</th>
                <th>Staff</th>
                <th>Produk &amp; Kategori</th>
                <th>Tipe Penjualan</th>
                <th class="num">Qty</th>
                <th class="num">Nilai (${escapeHtml(config.salesValueBasis)})</th>
                <th class="num">Est. Insentif Staff</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
        <div class="pagination-bar" style="padding:14px 20px;">
          <div class="tabular">
            Halaman <strong>${currentPage}</strong> dari <strong>${totalPages}</strong> (${formatNumber(filtered.length)} transaksi)
          </div>
          <div style="display:flex;align-items:center;gap:8px;">
            <button class="btn btn-secondary btn-sm" data-action="sales-page" data-page="${currentPage - 1}" ${currentPage <= 1 ? 'disabled' : ''}>← Sebelumnya</button>
            <button class="btn btn-secondary btn-sm" data-action="sales-page" data-page="${currentPage + 1}" ${currentPage >= totalPages ? 'disabled' : ''}>Berikutnya →</button>
          </div>
        </div>
      </div>
    </section>
  `;
}
