/**
 * Halaman Pengaturan Admin — Target Bulanan, Tier Pencapaian, Kategori, Tipe Penjualan, Tim & Backup.
 */

import { sortTiers } from '../engine.js';
import {
  escapeHtml,
  formatDateTimeID,
  formatIDR,
  formatMonthID,
  formatNumber
} from '../formatters.js';

export function renderSettingsView({ estimate, config, uiState, sheetMeta, availableMonths, monthConfigsMap }) {
  const activeTab = uiState.settingsTab || 'target';
  const tiers = sortTiers(config.tiers || []);
  const { validation } = estimate;

  const tabsHtml = `
    <div class="segmented" style="flex-wrap:wrap;">
      <button class="segmented-btn ${activeTab === 'target' ? 'active' : ''}" data-action="set-settings-tab" data-tab="target">Target &amp; Data Sheets</button>
      <button class="segmented-btn ${activeTab === 'tiers' ? 'active' : ''}" data-action="set-settings-tab" data-tab="tiers">Tier Pencapaian</button>
      <button class="segmented-btn ${activeTab === 'taxonomy' ? 'active' : ''}" data-action="set-settings-tab" data-tab="taxonomy">Kategori &amp; Tipe Penjualan</button>
      <button class="segmented-btn ${activeTab === 'team' ? 'active' : ''}" data-action="set-settings-tab" data-tab="team">Anggota Tim</button>
      <button class="segmented-btn ${activeTab === 'backup' ? 'active' : ''}" data-action="set-settings-tab" data-tab="backup">Backup &amp; Reset</button>
    </div>
  `;

  let tabContent = '';

  if (activeTab === 'target') {
    const historyRows = [...availableMonths].reverse().map((mKey) => {
      const mCfg = monthConfigsMap[mKey];
      const isCurrent = mKey === estimate.monthKey;
      return `
        <tr>
          <td class="cell-primary">
            ${escapeHtml(formatMonthID(mKey))}
            ${isCurrent ? ' <span class="badge badge-accent">Aktif Dipilih</span>' : ''}
          </td>
          <td class="num tabular">${mCfg ? formatIDR(mCfg.storeTarget) : 'Mengikuti default'}</td>
          <td>${mCfg ? `${mCfg.tiers?.length || 0} tier · ${mCfg.products?.length || 0} produk` : 'Belum dikustomisasi'}</td>
          <td style="text-align:right;white-space:nowrap;">
            ${!isCurrent
              ? `<button class="btn btn-ghost btn-sm" data-action="switch-month" data-month="${escapeHtml(mKey)}">Buka Periode</button>`
              : ''}
            ${!isCurrent && mCfg
              ? `<button class="btn btn-secondary btn-sm" data-action="copy-config-from-month" data-source-month="${escapeHtml(mKey)}">Salin ke ${escapeHtml(formatMonthID(estimate.monthKey))}</button>`
              : ''}
          </td>
        </tr>
      `;
    }).join('');

    tabContent = `
      <div class="grid-2">
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Target Penjualan Toko (${escapeHtml(formatMonthID(estimate.monthKey))})</h2>
              <p class="card-subtitle">Target disimpan terpisah untuk setiap bulan agar histori bulan lalu tetap utuh.</p>
            </div>
          </div>

          <div class="stack-lg" style="gap:14px;">
            <div class="field">
              <label for="cfg-store-target">Target Penjualan Toko Bulan Ini (IDR)</label>
              <input id="cfg-store-target" type="number" min="0" step="1000000" class="input tabular"
                     value="${escapeHtml(config.storeTarget)}" data-action="edit-store-target" />
              <span class="cell-sub">Terformat: <strong class="tabular">${formatIDR(config.storeTarget)}</strong> · Nilai default tab Target Dashboard 2: ${formatIDR(sheetMeta.defaultStoreTarget)}</span>
            </div>

            <div class="field">
              <label for="cfg-sales-basis">Basis Nilai Penjualan dari Google Sheets</label>
              <select id="cfg-sales-basis" class="select" data-action="edit-sales-basis">
                <option value="Gross" ${config.salesValueBasis === 'Gross' ? 'selected' : ''}>Gross (Nilai bersih setelah pajak / konsisten dengan Target Store)</option>
                <option value="SRP" ${config.salesValueBasis === 'SRP' ? 'selected' : ''}>SRP (Harga jual ritel setelah diskon)</option>
              </select>
            </div>

            <div class="preview-box">
              <div style="font-size:12px;font-weight:600;color:var(--text-secondary);">Rumus Pencapaian Target Toko</div>
              <div class="formula-code">Pencapaian (%) = Total Penjualan Toko Valid ÷ Target Toko × 100%</div>
              <div style="font-size:12px;color:var(--text-secondary);">
                Saat ini: <strong>${formatIDR(estimate.summary.totalSales)}</strong> ÷ <strong>${formatIDR(config.storeTarget)}</strong> = <strong style="color:var(--accent)">${estimate.summary.achievementPct.toFixed(2)}%</strong>
              </div>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Sumber Data Google Sheets</h2>
              <p class="card-subtitle">Terhubung permanen ke spreadsheet <strong>Dashboard 2</strong> (Staff, Data Sales, Data Payment, Target).</p>
            </div>
            <span class="badge badge-success">Terhubung</span>
          </div>

          <div class="stack-lg" style="gap:12px;font-size:13px;">
            <div style="display:flex;justify-content:space-between;padding:10px 0;border-bottom:1px solid var(--border-hairline);">
              <span style="color:var(--text-secondary)">Judul Spreadsheet</span>
              <strong>${escapeHtml(sheetMeta.spreadsheetTitle || 'Dashboard 2')}</strong>
            </div>
            <div style="display:flex;justify-content:space-between;padding:10px 0;border-bottom:1px solid var(--border-hairline);">
              <span style="color:var(--text-secondary)">Spreadsheet ID</span>
              <span style="font-family:var(--font-mono);font-size:11.5px;">${escapeHtml(sheetMeta.spreadsheetId)}</span>
            </div>
            <div style="display:flex;justify-content:space-between;padding:10px 0;border-bottom:1px solid var(--border-hairline);">
              <span style="color:var(--text-secondary)">Terakhir Disinkronkan</span>
              <strong class="tabular">${escapeHtml(formatDateTimeID(sheetMeta.syncedAt))}</strong>
            </div>
            <div style="display:flex;justify-content:space-between;padding:10px 0;border-bottom:1px solid var(--border-hairline);">
              <span style="color:var(--text-secondary)">Total Baris Tersinkron</span>
              <strong class="tabular">${formatNumber(sheetMeta.totalRows)} transaksi · ${formatNumber(sheetMeta.staffCount)} staff</strong>
            </div>
            <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:4px;">
              <button class="btn btn-primary btn-sm" data-action="sync-sheets-now">Sync Sekarang dari Dashboard 2</button>
              <a class="btn btn-secondary btn-sm" href="https://docs.google.com/spreadsheets/d/${escapeHtml(sheetMeta.spreadsheetId)}/edit" target="_blank" rel="noopener">Buka Google Sheets ↗</a>
            </div>
          </div>
        </div>
      </div>

      <div class="card" style="padding:0;overflow:hidden;">
        <div style="padding:20px 24px 12px;">
          <h2 class="card-title">Histori Konfigurasi &amp; Periode Bulanan</h2>
          <p class="card-subtitle">Setiap bulan menyimpan target dan konfigurasi insentifnya sendiri tanpa menghapus data bulan sebelumnya.</p>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Periode Bulan</th>
                <th class="num">Target Penjualan Toko</th>
                <th>Konfigurasi Tersimpan</th>
                <th style="text-align:right;">Aksi</th>
              </tr>
            </thead>
            <tbody>${historyRows}</tbody>
          </table>
        </div>
      </div>
    `;
  } else if (activeTab === 'tiers') {
    const tierRows = tiers.map((t, idx) => `
      <tr>
        <td class="tabular" style="color:var(--text-tertiary);font-weight:600;">#${idx + 1}</td>
        <td>
          <input class="input input-sm" value="${escapeHtml(t.label)}"
                 data-action="edit-tier-field" data-tier-id="${escapeHtml(t.id)}" data-field="label" />
        </td>
        <td>
          <input type="number" step="0.01" min="0" class="input input-sm tabular" style="width:110px;"
                 value="${escapeHtml(t.minPct)}"
                 data-action="edit-tier-field" data-tier-id="${escapeHtml(t.id)}" data-field="minPct" />
        </td>
        <td>
          <input type="number" step="0.01" min="0" class="input input-sm tabular" style="width:120px;"
                 placeholder="Tak terbatas"
                 value="${t.maxPct === null || t.maxPct === undefined ? '' : escapeHtml(t.maxPct)}"
                 data-action="edit-tier-field" data-tier-id="${escapeHtml(t.id)}" data-field="maxPct" />
        </td>
        <td style="font-size:12px;color:var(--text-secondary);">
          ${t.maxPct === null || t.maxPct === '' || t.maxPct === undefined
            ? `Pencapaian ≥ ${t.minPct}%`
            : `${t.minPct}% s.d. < ${t.maxPct}%`}
        </td>
        <td style="text-align:right;">
          <button class="btn btn-danger-ghost btn-sm" data-action="delete-tier" data-tier-id="${escapeHtml(t.id)}" ${tiers.length <= 1 ? 'disabled' : ''}>Hapus</button>
        </td>
      </tr>
    `).join('');

    tabContent = `
      <div class="card" style="padding:0;overflow:hidden;">
        <div style="padding:20px 24px 14px;display:flex;align-items:flex-start;justify-content:space-between;gap:14px;flex-wrap:wrap;">
          <div>
            <h2 class="card-title">Tingkatan Pencapaian Target Toko</h2>
            <p class="card-subtitle">Kosongkan kolom "Batas Atas (%)" untuk tier tertinggi (tak terbatas ke atas). Pastikan tidak ada celah atau tumpang tindih antar rentang.</p>
          </div>
          <div style="display:flex;gap:8px;">
            <button class="btn btn-secondary btn-sm" data-nav="products">Atur Rate per Produk →</button>
            <button class="btn btn-primary btn-sm" data-action="add-tier">+ Tambah Tier</button>
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>No</th>
                <th>Label Tier</th>
                <th>Batas Bawah (%)</th>
                <th>Batas Atas (%)</th>
                <th>Rentang Berlaku</th>
                <th style="text-align:right;">Aksi</th>
              </tr>
            </thead>
            <tbody>${tierRows}</tbody>
          </table>
        </div>
      </div>
    `;
  } else if (activeTab === 'taxonomy') {
    const catRows = (config.categories || []).map((c) => `
      <tr>
        <td class="cell-primary">${escapeHtml(c)}</td>
        <td style="text-align:right;">
          <button class="btn btn-danger-ghost btn-sm" data-action="delete-category" data-category="${escapeHtml(c)}">Hapus</button>
        </td>
      </tr>
    `).join('');

    const stRows = (config.salesTypes || []).map((st) => `
      <tr>
        <td>
          <div class="cell-primary">${escapeHtml(st.name)}</div>
          <div class="cell-sub">${escapeHtml(st.description || '-')}</div>
        </td>
        <td>
          <span class="badge ${st.active === false ? 'badge-neutral' : 'badge-success'}">${st.active === false ? 'Nonaktif' : 'Aktif'}</span>
        </td>
        <td style="text-align:right;white-space:nowrap;">
          <button class="btn btn-ghost btn-sm" data-action="toggle-salestype" data-id="${escapeHtml(st.id)}">${st.active === false ? 'Aktifkan' : 'Nonaktifkan'}</button>
          <button class="btn btn-danger-ghost btn-sm" data-action="delete-salestype" data-id="${escapeHtml(st.id)}" ${(config.salesTypes || []).length <= 1 ? 'disabled' : ''}>Hapus</button>
        </td>
      </tr>
    `).join('');

    tabContent = `
      <div class="grid-2">
        <div class="card" style="padding:0;overflow:hidden;">
          <div style="padding:20px 24px 12px;display:flex;justify-content:space-between;align-items:center;gap:12px;">
            <div>
              <h2 class="card-title">Kategori Produk (${(config.categories || []).length})</h2>
              <p class="card-subtitle">Digunakan untuk pengelompokan produk &amp; kontribusi dashboard.</p>
            </div>
          </div>
          <div style="padding:0 24px 14px;display:flex;gap:8px;">
            <input id="new-category-input" class="input input-sm" placeholder="Nama kategori baru…" />
            <button class="btn btn-primary btn-sm" style="height:31px;" data-action="add-category">Tambah</button>
          </div>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>Kategori</th><th style="text-align:right;">Aksi</th></tr></thead>
              <tbody>${catRows}</tbody>
            </table>
          </div>
        </div>

        <div class="card" style="padding:0;overflow:hidden;">
          <div style="padding:20px 24px 12px;display:flex;justify-content:space-between;align-items:center;gap:12px;">
            <div>
              <h2 class="card-title">Tipe Penjualan (${(config.salesTypes || []).length})</h2>
              <p class="card-subtitle">Reguler, Financing, Bundling, Trade-In, atau tipe custom lain.</p>
            </div>
            <button class="btn btn-primary btn-sm" data-action="open-salestype-modal">+ Tambah</button>
          </div>
          <div class="table-wrap">
            <table class="data-table">
              <thead><tr><th>Tipe Penjualan</th><th>Status</th><th style="text-align:right;">Aksi</th></tr></thead>
              <tbody>${stRows}</tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  } else if (activeTab === 'team') {
    const staffRows = (config.teamMembers || []).map((m) => `
      <tr>
        <td class="cell-primary">${escapeHtml(m.name)}</td>
        <td class="tabular">${escapeHtml(m.nik || '-')}</td>
        <td>${escapeHtml(m.position || 'ERO')}</td>
        <td>
          <span class="badge ${m.source === 'gsheets' ? 'badge-neutral' : 'badge-accent'}">${m.source === 'gsheets' ? 'Dashboard 2' : 'Manual'}</span>
        </td>
        <td>
          <span class="badge ${m.active === false ? 'badge-neutral' : 'badge-success'}">${m.active === false ? 'Nonaktif' : 'Aktif'}</span>
        </td>
        <td style="text-align:right;white-space:nowrap;">
          <button class="btn btn-ghost btn-sm" data-action="toggle-staff" data-id="${escapeHtml(m.id)}">${m.active === false ? 'Aktifkan' : 'Nonaktifkan'}</button>
          <button class="btn btn-danger-ghost btn-sm" data-action="delete-staff" data-id="${escapeHtml(m.id)}">Hapus</button>
        </td>
      </tr>
    `).join('');

    tabContent = `
      <div class="card" style="padding:0;overflow:hidden;">
        <div style="padding:20px 24px 14px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;">
          <div>
            <h2 class="card-title">Daftar Anggota Tim (${(config.teamMembers || []).length})</h2>
            <p class="card-subtitle">Disinkronkan otomatis dari tab <strong>Staff</strong> pada Google Sheets Dashboard 2. Admin tetap dapat menambah atau menonaktifkan anggota secara manual.</p>
          </div>
          <button class="btn btn-primary btn-sm" data-action="open-staff-modal">+ Tambah Anggota Tim</button>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Nama Anggota</th>
                <th>NIK</th>
                <th>Posisi</th>
                <th>Sumber</th>
                <th>Status</th>
                <th style="text-align:right;">Aksi</th>
              </tr>
            </thead>
            <tbody>${staffRows}</tbody>
          </table>
        </div>
      </div>
    `;
  } else {
    tabContent = `
      <div class="grid-2">
        <div class="card">
          <h2 class="card-title">Export &amp; Import Backup Konfigurasi</h2>
          <p class="card-subtitle" style="margin-bottom:16px;">Simpan seluruh pengaturan target bulanan, tier, matriks rate produk, dan transaksi manual ke file JSON untuk dipulihkan kapan saja atau dibagikan ke perangkat lain.</p>
          <div style="display:flex;gap:10px;flex-wrap:wrap;">
            <button class="btn btn-primary" data-action="export-backup-json">Export Backup JSON</button>
            <button class="btn btn-secondary" data-action="trigger-import-backup">Import Backup JSON</button>
          </div>
        </div>

        <div class="card">
          <h2 class="card-title">Reset Konfigurasi</h2>
          <p class="card-subtitle" style="margin-bottom:16px;">Kembalikan konfigurasi bulan <strong>${escapeHtml(formatMonthID(estimate.monthKey))}</strong> ke template awal Dashboard 2, atau hapus semua perubahan lokal.</p>
          <div style="display:flex;gap:10px;flex-wrap:wrap;">
            <button class="btn btn-secondary" data-action="reset-month-config">Reset Bulan Ini ke Default</button>
            <button class="btn btn-danger-ghost" data-action="reset-all-local">Hapus Semua Data Lokal</button>
          </div>
        </div>
      </div>
    `;
  }

  return `
    <section class="stack-lg">
      <div class="page-header">
        <div>
          <div class="page-eyebrow">Pengaturan Admin · ${escapeHtml(formatMonthID(estimate.monthKey))}</div>
          <h1 class="page-title">Pengaturan Sistem</h1>
          <p class="page-subtitle">
            Kelola target toko bulanan, tingkatan pencapaian target, daftar tim, kategori, tipe penjualan, dan integrasi Google Sheets Dashboard 2.
          </p>
        </div>
      </div>

      ${!validation.valid || validation.warnings.length
        ? `
          <div class="alert-banner ${validation.valid ? 'warning' : 'error'}">
            <div>
              <strong>${validation.valid ? 'Catatan Validasi Konfigurasi' : 'Kesalahan Konfigurasi Terdeteksi'}</strong>
              <ul class="alert-list">
                ${validation.errors.map((e) => `<li>${escapeHtml(e)}</li>`).join('')}
                ${validation.warnings.map((w) => `<li>${escapeHtml(w)}</li>`).join('')}
              </ul>
            </div>
          </div>
        `
        : ''}

      <div>${tabsHtml}</div>
      ${tabContent}
    </section>
  `;
}
