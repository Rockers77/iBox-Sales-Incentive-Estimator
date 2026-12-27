/**
 * Halaman Pengaturan Admin — Target Toko & Target Bolttech Bulanan, Tier Bolttech,
 * Kategori, Tipe Penjualan, Daftar Staff (dengan foto), & Backup/Reset.
 */

import { isCloudSyncConfigured, readCloudCredentials } from '../cloud-sync.js';
import { sortTiers } from '../engine.js';
import {
  escapeHtml,
  formatDateTimeID,
  formatIDR,
  formatMonthID,
  formatNumber,
  formatPercent
} from '../formatters.js';
import { renderAvatarHtml } from './team.js';

export function renderSettingsView({ estimate, config, uiState, sheetMeta, availableMonths, monthConfigsMap, cloudState }) {
  const activeTab = uiState.settingsTab || 'target';
  const tiers = sortTiers(config.tiers || []);
  const { validation } = estimate;
  const cloudStatus = isCloudSyncConfigured(cloudState);
  const cloudCreds = readCloudCredentials();

  const tabsHtml = `
    <div class="segmented" style="flex-wrap:wrap;">
      <button class="segmented-btn ${activeTab === 'target' ? 'active' : ''}" data-action="set-settings-tab" data-tab="target">Target &amp; Data Sheets</button>
      <button class="segmented-btn ${activeTab === 'tiers' ? 'active' : ''}" data-action="set-settings-tab" data-tab="tiers">Tier Bolttech Toko</button>
      <button class="segmented-btn ${activeTab === 'taxonomy' ? 'active' : ''}" data-action="set-settings-tab" data-tab="taxonomy">Kategori &amp; Tipe Penjualan</button>
      <button class="segmented-btn ${activeTab === 'team' ? 'active' : ''}" data-action="set-settings-tab" data-tab="team">Anggota Staff</button>
      <button class="segmented-btn ${activeTab === 'cloud' ? 'active' : ''}" data-action="set-settings-tab" data-tab="cloud">Sinkronisasi Cloud</button>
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
          <td class="num tabular">${mCfg ? formatIDR(mCfg.bolttechTarget) : 'Mengikuti default'}</td>
          <td class="num tabular">${mCfg ? formatIDR(mCfg.storeTarget) : 'Mengikuti default'}</td>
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
              <h2 class="card-title">Target Bulanan (${escapeHtml(formatMonthID(estimate.monthKey))})</h2>
              <p class="card-subtitle">Target Bolttech toko menentukan klasifikasi rate Bolttech (1% / 3% / 5% / 8%) seluruh staff.</p>
            </div>
          </div>

          <div class="stack-lg" style="gap:14px;">
            <div class="field">
              <label for="cfg-bolttech-target">Target Bolttech Toko Bulan Ini (IDR)</label>
              <input id="cfg-bolttech-target" type="number" min="0" step="1000000" class="input tabular"
                     value="${escapeHtml(config.bolttechTarget)}" data-action="edit-bolttech-target" />
              <span class="cell-sub">Terformat: <strong class="tabular">${formatIDR(config.bolttechTarget)}</strong> · Default tab Target Dashboard 2: ${formatIDR(sheetMeta.defaultBolttechTarget)}</span>
            </div>

            <div class="field">
              <label for="cfg-store-target">Target Penjualan Keseluruhan Toko (IDR)</label>
              <input id="cfg-store-target" type="number" min="0" step="1000000" class="input tabular"
                     value="${escapeHtml(config.storeTarget)}" data-action="edit-store-target" />
              <span class="cell-sub">Terformat: <strong class="tabular">${formatIDR(config.storeTarget)}</strong> · Default tab Target Dashboard 2: ${formatIDR(sheetMeta.defaultStoreTarget)}</span>
            </div>

            <div class="field">
              <label for="cfg-sales-basis">Basis Nilai Penjualan dari Google Sheets</label>
              <select id="cfg-sales-basis" class="select" data-action="edit-sales-basis">
                <option value="Gross" ${config.salesValueBasis === 'Gross' ? 'selected' : ''}>Gross (Nilai bersih setelah pajak / konsisten dengan Target Store)</option>
                <option value="SRP" ${config.salesValueBasis === 'SRP' ? 'selected' : ''}>SRP (Harga jual ritel setelah diskon)</option>
              </select>
            </div>

            <div class="preview-box">
              <div style="font-size:12px;font-weight:600;color:var(--text-secondary);">Rumus Pencapaian Bolttech Toko</div>
              <div class="formula-code">Pencapaian Bolttech (%) = Revenue Bolttech Toko ÷ Target Bolttech Toko × 100%</div>
              <div style="font-size:12px;color:var(--text-secondary);">
                Saat ini: <strong>${formatIDR(estimate.summary.bolttechStoreSales)}</strong> ÷ <strong>${formatIDR(config.bolttechTarget)}</strong> = <strong style="color:var(--accent)">${formatPercent(estimate.summary.bolttechAchievementPct, 2)}</strong>
              </div>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Sumber Data Google Sheets &amp; Foto Staff</h2>
              <p class="card-subtitle">Terhubung ke spreadsheet <strong>Dashboard 2</strong> &amp; folder Google Drive <strong>Foto Staff</strong>.</p>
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
              <span style="color:var(--text-secondary)">Data Tersinkron</span>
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
          <h2 class="card-title">Histori Konfigurasi per Bulan</h2>
          <p class="card-subtitle">Setiap bulan menyimpan target Bolttech, target toko, dan rate insentifnya masing-masing.</p>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Periode Bulan</th>
                <th class="num">Target Bolttech Toko</th>
                <th class="num">Target Toko Keseluruhan</th>
                <th style="text-align:right;">Aksi</th>
              </tr>
            </thead>
            <tbody>${historyRows}</tbody>
          </table>
        </div>
      </div>
    `;
  } else if (activeTab === 'tiers') {
    const boltRule = (config.products || []).find((p) => p.id === 'prod_bolttech');
    const tierRows = tiers.map((t, idx) => {
      const boltRate = boltRule ? (boltRule.rates?.reguler?.[t.id] ?? '') : '';
      return `
        <tr>
          <td class="tabular" style="color:var(--text-tertiary);font-weight:600;">#${idx + 1}</td>
          <td>
            <input class="input input-sm" value="${escapeHtml(t.label)}"
                   data-action="edit-tier-field" data-tier-id="${escapeHtml(t.id)}" data-field="label" />
          </td>
          <td>
            <input type="number" step="0.1" min="0" class="input input-sm tabular" style="width:105px;"
                   value="${escapeHtml(t.minPct)}"
                   data-action="edit-tier-field" data-tier-id="${escapeHtml(t.id)}" data-field="minPct" />
          </td>
          <td>
            <input type="number" step="0.1" min="0" class="input input-sm tabular" style="width:115px;"
                   placeholder="999,9%+"
                   value="${t.maxPct === null || t.maxPct === undefined ? '' : escapeHtml(t.maxPct)}"
                   data-action="edit-tier-field" data-tier-id="${escapeHtml(t.id)}" data-field="maxPct" />
          </td>
          <td>
            <input type="number" step="0.1" min="0" class="input input-sm tabular" style="width:95px;text-align:right;"
                   value="${escapeHtml(boltRate)}"
                   data-action="edit-bolttech-tier-rate" data-tier-id="${escapeHtml(t.id)}" />
          </td>
          <td style="text-align:right;">
            <button class="btn btn-danger-ghost btn-sm" data-action="delete-tier" data-tier-id="${escapeHtml(t.id)}" ${tiers.length <= 1 ? 'disabled' : ''}>Hapus</button>
          </td>
        </tr>
      `;
    }).join('');

    tabContent = `
      <div class="card" style="padding:0;overflow:hidden;">
        <div style="padding:20px 24px 14px;display:flex;align-items:flex-start;justify-content:space-between;gap:14px;flex-wrap:wrap;">
          <div>
            <h2 class="card-title">Klasifikasi Tier Pencapaian Bolttech Toko</h2>
            <p class="card-subtitle">Default: 0%–89,9% (1%), 90%–99,9% (3%), 100%–114,9% (5%), 115%–999,9% (8%). Ubah batas persen maupun rate langsung di tabel ini.</p>
          </div>
          <div style="display:flex;gap:8px;">
            <button class="btn btn-secondary btn-sm" data-nav="products">Atur 5 Produk →</button>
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
                <th>Rate Bolttech (%)</th>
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
          <div style="padding:20px 24px 12px;">
            <h2 class="card-title">Kategori Produk (${(config.categories || []).length})</h2>
            <p class="card-subtitle">Tambahkan kategori baru kapan saja jika di masa depan ada produk insentif tambahan.</p>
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
              <p class="card-subtitle">Reguler, Financing, Bundling, Trade-In, Click &amp; Pick Up, atau tambah manual.</p>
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
        <td>
          <div style="display:flex;align-items:center;gap:10px;">
            ${renderAvatarHtml(m, 'sm')}
            <span class="cell-primary">${escapeHtml(m.name)}</span>
          </div>
        </td>
        <td class="tabular">${escapeHtml(m.nik || '-')}</td>
        <td>${escapeHtml(m.position || 'ERO')}</td>
        <td>
          <span class="badge ${m.source === 'gsheets' ? 'badge-neutral' : 'badge-accent'}">${m.source === 'gsheets' ? 'Dashboard 2' : 'Manual'}</span>
        </td>
        <td>
          <span class="badge ${m.active === false ? 'badge-neutral' : 'badge-success'}">${m.active === false ? 'Nonaktif' : 'Aktif'}</span>
        </td>
        <td style="text-align:right;white-space:nowrap;">
          <button class="btn btn-ghost btn-sm" data-action="change-staff-photo" data-staff="${escapeHtml(m.name)}">Ubah Foto</button>
          <button class="btn btn-ghost btn-sm" data-action="toggle-staff" data-id="${escapeHtml(m.id)}">${m.active === false ? 'Aktifkan' : 'Nonaktifkan'}</button>
          <button class="btn btn-danger-ghost btn-sm" data-action="delete-staff" data-id="${escapeHtml(m.id)}">Hapus</button>
        </td>
      </tr>
    `).join('');

    tabContent = `
      <div class="card" style="padding:0;overflow:hidden;">
        <div style="padding:20px 24px 14px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;">
          <div>
            <h2 class="card-title">Daftar Anggota Staff (${(config.teamMembers || []).length})</h2>
            <p class="card-subtitle">Disinkronkan dari tab <strong>Staff</strong> Dashboard 2 dengan foto dari folder Google Drive <strong>Foto Staff</strong>.</p>
          </div>
          <button class="btn btn-primary btn-sm" data-action="open-staff-modal">+ Tambah Staff</button>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Staff</th>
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
  } else if (activeTab === 'cloud') {
    const statusBadge = cloudStatus.connected
      ? `<span class="badge badge-success">Aktif (${cloudStatus.mode === 'apps-script' ? 'Google Apps Script Live' : 'GitHub Direct Sync'})</span>`
      : '<span class="badge badge-warning">Belum Aktif (Perubahan Foto Hanya Lokal di Browser Ini)</span>';

    tabContent = `
      <div class="stack-lg">
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">Sinkronisasi Lintas Perangkat (Laptop ↔ HP ↔ Browser Lain)</h2>
              <p class="card-subtitle">
                Karena GitHub Pages bersifat statis, foto yang diubah tanpa Cloud Sync hanya tersimpan di browser perangkat saat itu. Aktifkan salah satu metode di bawah agar <strong>Ubah Foto</strong> &amp; <strong>Pengaturan</strong> otomatis tampil sama di HP dan semua browser.
              </p>
            </div>
            ${statusBadge}
          </div>

          <div class="grid-2" style="margin-top:8px;">
            <div class="preview-box" style="gap:10px;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                <strong style="font-size:14px;">Opsi 1 (Rekomendasi · Instan) — Google Apps Script</strong>
                <span class="badge badge-accent">Drive Foto Staff</span>
              </div>
              <p style="margin:0;font-size:12.5px;color:var(--text-secondary);">
                Unggah foto langsung ke folder Google Drive <strong>Foto Staff</strong> &amp; tab <strong>Staff</strong> di <em>Dashboard 2</em>. Langsung tampil di HP tanpa menunggu rebuild!
              </p>
              <div class="field">
                <label for="cloud-gas-url">Web App URL Google Apps Script (<code>gas/CloudSync.gs</code>)</label>
                <input id="cloud-gas-url" class="input input-sm" placeholder="https://script.google.com/macros/s/.../exec" value="${escapeHtml(cloudCreds.appsScriptUrl || cloudState?.appsScriptUrl || '')}" />
              </div>
              <div style="font-size:11.5px;color:var(--text-tertiary);line-height:1.45;">
                Cara pasang sekali saja: buka <em>Dashboard 2</em> → <strong>Extensions → Apps Script</strong> → tempel file <code>gas/CloudSync.gs</code> dari repo GitHub → <strong>Deploy → Web app (Execute as: Me, Access: Anyone)</strong> → tempel URL-nya di sini.
              </div>
            </div>

            <div class="preview-box" style="gap:10px;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                <strong style="font-size:14px;">Opsi 2 (Tanpa Deploy Script) — GitHub Direct Sync</strong>
                <span class="badge badge-neutral">Repo GitHub</span>
              </div>
              <p style="margin:0;font-size:12.5px;color:var(--text-secondary);">
                Foto yang diubah langsung di-commit ke <code>assets/staff/</code> &amp; <code>data/cloud-state.json</code> pada repository GitHub Anda, lalu GitHub Pages otomatis memuatnya di semua HP &amp; browser.
              </p>
              <div class="field">
                <label for="cloud-gh-token">GitHub Personal Access Token (<code>Contents: Read &amp; Write</code>)</label>
                <input id="cloud-gh-token" type="password" class="input input-sm" placeholder="github_pat_..." value="${escapeHtml(cloudCreds.githubToken)}" />
              </div>
              <div style="font-size:11.5px;color:var(--text-tertiary);line-height:1.45;">
                Token hanya disimpan di browser admin ini (tidak pernah dipublikasikan ke repo). Setelah disimpan, klik tombol di bawah untuk mempublikasikan foto lokal Anda ke HP sekarang juga.
              </div>
            </div>
          </div>

          <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:16px;flex-wrap:wrap;">
            <div style="display:flex;gap:10px;flex-wrap:wrap;">
              <button class="btn btn-primary btn-sm" data-action="save-cloud-credentials">Simpan Koneksi Cloud</button>
              <button class="btn btn-secondary btn-sm" data-action="publish-all-to-cloud" ${!cloudStatus.connected ? 'disabled' : ''}>Publikasikan Foto &amp; Config ke Cloud Sekarang</button>
            </div>
            <span class="cell-sub">
              ${cloudState?.updatedAt ? `Sinkronisasi cloud terakhir: ${escapeHtml(formatDateTimeID(cloudState.updatedAt))}` : 'Belum ada data tersinkron di cloud.'}
            </span>
          </div>
        </div>
      </div>
    `;
  } else {
    tabContent = `
      <div class="grid-2">
        <div class="card">
          <h2 class="card-title">Export &amp; Import Backup Konfigurasi</h2>
          <p class="card-subtitle" style="margin-bottom:16px;">Simpan seluruh pengaturan target bulanan, tier Bolttech, rate produk, dan transaksi manual ke file JSON.</p>
          <div style="display:flex;gap:10px;flex-wrap:wrap;">
            <button class="btn btn-primary" data-action="export-backup-json">Export Backup JSON</button>
            <button class="btn btn-secondary" data-action="trigger-import-backup">Import Backup JSON</button>
          </div>
        </div>

        <div class="card">
          <h2 class="card-title">Reset Konfigurasi</h2>
          <p class="card-subtitle" style="margin-bottom:16px;">Kembalikan konfigurasi bulan <strong>${escapeHtml(formatMonthID(estimate.monthKey))}</strong> ke aturan standar 5 produk &amp; 4 tier Bolttech.</p>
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
            Kelola target Bolttech toko, target toko bulanan, klasifikasi tier Bolttech, daftar staff, kategori, dan integrasi Google Sheets Dashboard 2.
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
