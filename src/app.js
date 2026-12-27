/**
 * Main Application Controller for Sales Incentive Estimator (Staff-Centric).
 * Orchestrates Dashboard 2 Google Sheets loading, per-month storage, 5-product
 * & Bolttech store-tier calculation, fullscreen staff toggle, modals, and tooltips.
 */

import {
  clearGithubSyncState,
  fetchSharedCloudState,
  isCloudSyncConfigured,
  saveGithubSyncState,
  syncConfigToCloud,
  syncStaffPhotoToCloud,
  verifyGithubToken
} from './cloud-sync.js';
import { calculateMonthEstimate, matchProductRule, sortTiers } from './engine.js';
import {
  escapeHtml,
  formatDateID,
  formatDateTimeID,
  formatIDR,
  formatMonthID,
  formatNumber,
  formatPercent,
  formatRatePercent,
  getCurrentMonthKey,
  getTodayISO
} from './formatters.js';
import {
  DASHBOARD_2_SPREADSHEET_ID,
  extractSheetBundle,
  fetchLiveFromGoogleSheets,
  parseCSV,
  parseIndonesianNumber,
  parseSheetDate
} from './sheets-adapter.js';
import { IncentiveStore } from './storage.js';
import { renderDashboardView } from './views/dashboard.js';
import { renderProductsView } from './views/products.js';
import { filterTransactions, renderSalesView } from './views/sales.js';
import { renderSettingsView } from './views/settings.js';
import { renderTeamSummaryView } from './views/team.js';

const store = new IncentiveStore();

const appState = {
  bundle: null,
  cloudState: { staffPhotos: {}, sharedConfigs: {}, appsScriptUrl: '', updatedAt: null },
  selectedMonth: getCurrentMonthKey(),
  view: 'dashboard', // 'dashboard' | 'sales' | 'team' | 'products' | 'settings'
  simulatedBolttechPct: null,
  lastEstimate: null,
  isSyncing: false,
  uiState: {
    trendMode: 'daily',
    salesPage: 1,
    salesPageSize: 25,
    salesFilters: {
      search: '',
      dateFrom: '',
      dateTo: '',
      staff: '',
      category: '',
      salesType: '',
      status: 'eligible'
    },
    teamSortBy: 'estimatedIncentive',
    teamSortDir: 'desc',
    selectedStaffSpotlight: null,
    staffFullscreen: false,
    staffIncChartMode: 'daily',
    staffSalesChartMode: 'daily',
    staffTxCategory: 'all',
    selectedProductId: null,
    settingsTab: 'target'
  },
  pendingPhotoStaff: null
};

const rootEl = document.getElementById('app-root');
const monthSelectEl = document.getElementById('global-month-select');
const syncBtnEl = document.getElementById('btn-global-sync');
const syncDotEl = document.getElementById('sync-status-dot');
const footerSyncMetaEl = document.getElementById('footer-sync-meta');
const modalBackdropEl = document.getElementById('modal-backdrop');
const modalDialogEl = document.getElementById('modal-dialog');
const tooltipEl = document.getElementById('chart-tooltip');
const toastStackEl = document.getElementById('toast-stack');
const importTxInput = document.getElementById('import-tx-file');
const importBackupInput = document.getElementById('import-backup-file');
const staffPhotoInput = document.getElementById('staff-photo-file');

/* ----------------------- Notifications & Modals ----------------------- */

function showToast(message, { error = false } = {}) {
  const el = document.createElement('div');
  el.className = `toast ${error ? 'error' : ''}`;
  el.textContent = message;
  toastStackEl.appendChild(el);
  setTimeout(() => el.remove(), 3400);
}

function openModal(html) {
  modalDialogEl.innerHTML = html;
  modalBackdropEl.classList.add('open');
  modalBackdropEl.setAttribute('aria-hidden', 'false');
}

function closeModal() {
  modalBackdropEl.classList.remove('open');
  modalBackdropEl.setAttribute('aria-hidden', 'true');
  modalDialogEl.innerHTML = '';
}

/* ----------------------- Helpers ----------------------- */

function getAvailableMonths() {
  const current = getCurrentMonthKey();
  const set = new Set([
    current,
    ...(appState.bundle?.availableMonths || []),
    ...store.listConfiguredMonths()
  ]);
  return Array.from(set).sort();
}

function getActiveConfig() {
  return store.getOrCreateMonthConfig(appState.selectedMonth, {
    defaultStoreTarget: appState.bundle?.storeTarget || 10403947000,
    defaultBolttechTarget: appState.bundle?.bolttechTarget || 244149000,
    defaultTeamMembers: appState.bundle?.staff || []
  });
}

function populateMonthSelect() {
  const months = getAvailableMonths().reverse();
  const currentMonth = getCurrentMonthKey();
  monthSelectEl.innerHTML = months.map((m) => {
    const label = m === currentMonth ? `${formatMonthID(m)} · Aktif` : formatMonthID(m);
    return `<option value="${escapeHtml(m)}" ${m === appState.selectedMonth ? 'selected' : ''}>${escapeHtml(label)}</option>`;
  }).join('');
}

function updateNavActiveState() {
  document.querySelectorAll('.nav-link[data-view]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === appState.view);
  });
}

function downloadFile(filename, content, mimeType = 'text/csv;charset=utf-8;') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function csvEscape(v) {
  const s = String(v ?? '');
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

/* ----------------------- Core Render Pipeline ----------------------- */

function render() {
  if (!appState.bundle) return;

  populateMonthSelect();
  updateNavActiveState();

  const config = getActiveConfig();
  if (!appState.uiState.selectedProductId && config.products.length) {
    appState.uiState.selectedProductId = config.products[0].id;
  }

  const combinedTx = store.getCombinedTransactions(appState.selectedMonth, appState.bundle.transactions);
  const avail = appState.bundle.availableMonths || [];
  const latestDataMonth = avail.length ? avail[avail.length - 1] : appState.selectedMonth;
  const estimate = calculateMonthEstimate({
    monthKey: appState.selectedMonth,
    transactions: combinedTx,
    config,
    simulatedBolttechPct: appState.simulatedBolttechPct,
    customPhotosMap: store.getCustomPhotosMap(),
    cloudPhotosMap: appState.cloudState?.staffPhotos || {},
    latestDataMonth
  });
  appState.lastEstimate = estimate;

  const sheetMeta = {
    spreadsheetId: appState.bundle.spreadsheetId,
    spreadsheetTitle: appState.bundle.spreadsheetTitle,
    syncedAt: appState.bundle.syncedAt,
    syncMode: appState.bundle.syncMode,
    defaultStoreTarget: appState.bundle.storeTarget,
    defaultBolttechTarget: appState.bundle.bolttechTarget,
    totalRows: appState.bundle.transactions.length,
    staffCount: appState.bundle.staff.length
  };

  footerSyncMetaEl.textContent = sheetMeta.syncedAt
    ? ` · Sinkronisasi terakhir: ${formatDateTimeID(sheetMeta.syncedAt)}`
    : '';

  const availableMonths = getAvailableMonths();

  // Manage body scroll lock for 1-screen fullscreen staff mode
  const isFs = appState.view === 'team' && Boolean(appState.uiState.staffFullscreen && appState.uiState.selectedStaffSpotlight);
  document.body.classList.toggle('fullscreen-lock', isFs);

  if (appState.view === 'dashboard') {
    rootEl.innerHTML = renderDashboardView({ estimate, config, uiState: appState.uiState, sheetMeta });
  } else if (appState.view === 'sales') {
    rootEl.innerHTML = renderSalesView({ estimate, config, uiState: appState.uiState });
  } else if (appState.view === 'team') {
    rootEl.innerHTML = renderTeamSummaryView({ estimate, uiState: appState.uiState });
  } else if (appState.view === 'products') {
    rootEl.innerHTML = renderProductsView({ estimate, config, uiState: appState.uiState });
  } else if (appState.view === 'settings') {
    rootEl.innerHTML = renderSettingsView({
      estimate,
      config,
      uiState: appState.uiState,
      sheetMeta,
      availableMonths,
      monthConfigsMap: store.state.monthConfigs,
      cloudState: appState.cloudState,
      pendingLocalPhotosCount: Object.keys(store.getCustomPhotosMap()).length
    });
  }
}

/* ----------------------- Modals: Transaction Add/Edit ----------------------- */

function openTransactionModal(existingTx = null) {
  const config = getActiveConfig();
  const isEdit = Boolean(existingTx);
  const defaultDate = isEdit
    ? existingTx.date
    : (appState.selectedMonth === getCurrentMonthKey() ? getTodayISO() : `${appState.selectedMonth}-01`);

  const staffOptions = Array.from(new Set([
    ...(config.teamMembers || []).filter((m) => m.active !== false).map((m) => m.name),
    ...(existingTx?.staffName ? [existingTx.staffName] : [])
  ]));

  const defaultAmount = isEdit ? existingTx.resolvedAmount : '';

  openModal(`
    <div class="modal-header">
      <h2 class="modal-title">${isEdit ? 'Edit Transaksi Penjualan' : 'Tambah Transaksi Penjualan'}</h2>
      <button class="modal-close" data-action="close-modal" aria-label="Tutup">×</button>
    </div>
    <form id="tx-form" data-edit-id="${isEdit ? escapeHtml(existingTx.id) : ''}">
      <div class="modal-body">
        <div class="form-grid-2">
          <div class="field">
            <label for="tx-date">Tanggal Transaksi *</label>
            <input id="tx-date" name="date" type="date" class="input" required value="${escapeHtml(defaultDate)}" />
          </div>
          <div class="field">
            <label for="tx-staff">Nama Staff *</label>
            <select id="tx-staff" name="staffName" class="select" required>
              <option value="">Pilih staff…</option>
              ${staffOptions.map((s) => `<option value="${escapeHtml(s)}" ${existingTx?.staffName === s ? 'selected' : ''}>${escapeHtml(s)}</option>`).join('')}
            </select>
          </div>
        </div>

        <div class="form-grid-2">
          <div class="field">
            <label for="tx-product">Nama Produk *</label>
            <input id="tx-product" name="productName" class="input" required placeholder="Contoh: iPhone 16 Pro 256GB / Tecprotec" value="${escapeHtml(existingTx?.productName || '')}" />
          </div>
          <div class="field">
            <label for="tx-category">Kategori Produk *</label>
            <select id="tx-category" name="category" class="select" required>
              ${(config.categories || []).map((c) => `<option value="${escapeHtml(c)}" ${existingTx?.category === c ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('')}
            </select>
          </div>
        </div>

        <div class="form-grid-2">
          <div class="field">
            <label for="tx-salestype">Tipe Penjualan *</label>
            <select id="tx-salestype" name="salesTypeId" class="select" required>
              ${(config.salesTypes || []).filter((st) => st.active !== false || st.id === existingTx?.salesTypeId).map((st) =>
                `<option value="${escapeHtml(st.id)}" ${(existingTx?.salesTypeId || 'reguler') === st.id ? 'selected' : ''}>${escapeHtml(st.name)}</option>`
              ).join('')}
            </select>
          </div>
          <div class="field">
            <label for="tx-rule">Rule Produk (Otomatis)</label>
            <select id="tx-rule" name="productId" class="select">
              <option value="">Cocokkan otomatis berdasarkan kategori</option>
              ${(config.products || []).map((p) =>
                `<option value="${escapeHtml(p.id)}" ${existingTx?.productId === p.id ? 'selected' : ''}>${escapeHtml(p.name)} (${p.basis === 'unit' ? 'Rp/unit' : '% revenue'})</option>`
              ).join('')}
            </select>
          </div>
        </div>

        <div class="form-grid-2">
          <div class="field">
            <label for="tx-qty">Jumlah Produk Terjual (Unit) *</label>
            <input id="tx-qty" name="quantity" type="number" min="1" step="1" class="input tabular" required value="${escapeHtml(existingTx?.quantity || 1)}" />
          </div>
          <div class="field">
            <label for="tx-amount">Harga Jual / Nilai Transaksi (IDR) *</label>
            <input id="tx-amount" name="amount" type="number" min="0" step="1000" class="input tabular" required placeholder="Contoh: 15000000" value="${escapeHtml(defaultAmount)}" />
          </div>
        </div>

        <div class="field">
          <label for="tx-notes">Catatan Tambahan (Opsional)</label>
          <textarea id="tx-notes" name="notes" class="textarea" placeholder="Nomor POS, promo, atau catatan lain…">${escapeHtml(existingTx?.notes || '')}</textarea>
        </div>

        <div class="preview-box" id="tx-live-preview"></div>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-secondary" data-action="close-modal">Batal</button>
        <button type="submit" class="btn btn-primary">${isEdit ? 'Simpan Perubahan' : 'Simpan Transaksi'}</button>
      </div>
    </form>
  `);

  const form = document.getElementById('tx-form');
  const updatePreview = () => {
    const fd = new FormData(form);
    const previewTx = {
      productName: String(fd.get('productName') || ''),
      category: String(fd.get('category') || ''),
      productId: String(fd.get('productId') || '') || null,
      salesTypeId: String(fd.get('salesTypeId') || 'reguler'),
      quantity: Math.max(0, Number(fd.get('quantity')) || 0),
      amount: Math.max(0, Number(fd.get('amount')) || 0)
    };
    const rule = matchProductRule(previewTx, config.products);
    const tier = appState.lastEstimate?.summary.activeTier;
    const rate = rule && tier ? rule.rates?.[previewTx.salesTypeId]?.[tier.id] : null;
    let est = 0;
    let formula = 'Pilih kategori produk aktif & masukkan qty/nilai transaksi.';
    if (rule && tier && rate !== null && rate !== undefined && rate !== '') {
      const rNum = Number(rate);
      if (rule.basis === 'unit') {
        est = previewTx.quantity * rNum;
        formula = `${formatNumber(previewTx.quantity)} unit × ${formatIDR(rNum)}/unit = ${formatIDR(est)}`;
      } else {
        est = previewTx.amount * (rNum / 100);
        formula = `${formatIDR(previewTx.amount)} × ${formatRatePercent(rNum)} = ${formatIDR(est)}`;
      }
    }
    const box = document.getElementById('tx-live-preview');
    if (box) {
      box.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;">
          <span style="font-size:12px;font-weight:600;color:var(--text-secondary);">Pratinjau Estimasi Insentif Staff</span>
          <strong class="tabular" style="font-size:16px;color:var(--accent);">${formatIDR(est)}</strong>
        </div>
        <div class="formula-code">${escapeHtml(formula)}</div>
        <div style="font-size:11.5px;color:var(--text-tertiary);">
          Rule: <strong>${escapeHtml(rule?.name || 'Non-Insentif')}</strong>
          ${rule?.usesStoreTier ? ` · Tier Bolttech Toko: <strong>${escapeHtml(tier?.label || '-')}</strong>` : ''}
        </div>
      `;
    }
  };

  form.addEventListener('input', updatePreview);
  form.addEventListener('change', updatePreview);
  updatePreview();

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const date = String(fd.get('date') || '').trim();
    const staffName = String(fd.get('staffName') || '').trim();
    const productName = String(fd.get('productName') || '').trim();
    const category = String(fd.get('category') || 'iPhone').trim();
    const productId = String(fd.get('productId') || '').trim() || null;
    const salesTypeId = String(fd.get('salesTypeId') || 'reguler').trim();
    const quantity = Number(fd.get('quantity'));
    const amount = Number(fd.get('amount'));
    const notes = String(fd.get('notes') || '').trim();

    if (!date || !staffName || !productName || quantity <= 0 || amount < 0) {
      showToast('Mohon lengkapi semua kolom wajib dengan nilai yang valid.', { error: true });
      return;
    }

    const editId = form.dataset.editId;
    if (editId) {
      store.updateTransaction(editId, appState.selectedMonth, {
        date,
        staffName,
        productName,
        category,
        productId,
        salesTypeId,
        quantity,
        amount,
        notes,
        status: 'valid',
        deleted: false
      });
      showToast('Transaksi berhasil diperbarui dan estimasi insentif staff dihitung ulang.');
    } else {
      store.addManualTransaction({
        date,
        staffName,
        productName,
        category,
        productId,
        salesTypeId,
        quantity,
        amount,
        grossAmount: amount,
        srpAmount: amount,
        notes
      });
      const txMonth = date.slice(0, 7);
      if (txMonth !== appState.selectedMonth) appState.selectedMonth = txMonth;
      showToast('Transaksi berhasil ditambahkan.');
    }

    closeModal();
    render();
  });
}

function openFormulaModal(tx) {
  if (!tx || !tx.trace) return;
  const t = tx.trace;
  openModal(`
    <div class="modal-header">
      <h2 class="modal-title">Penelusuran Rumus Estimasi Insentif</h2>
      <button class="modal-close" data-action="close-modal" aria-label="Tutup">×</button>
    </div>
    <div class="modal-body">
      <div class="preview-box">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <span class="badge badge-accent">Estimasi Insentif Staff</span>
          <strong class="tabular" style="font-size:20px;color:var(--accent);">${formatIDR(tx.estimatedIncentive)}</strong>
        </div>
        <div class="formula-code" style="margin-top:6px;">${escapeHtml(t.formulaText)}</div>
      </div>

      <div style="display:flex;flex-direction:column;gap:8px;font-size:13px;">
        <div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--border-hairline);">
          <span style="color:var(--text-secondary)">Tanggal &amp; Ref POS</span>
          <strong class="tabular">${escapeHtml(formatDateID(tx.date))} · ${escapeHtml(tx.posNumber || 'Manual')}</strong>
        </div>
        <div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--border-hairline);">
          <span style="color:var(--text-secondary)">Staff</span>
          <strong>${escapeHtml(tx.staffName)}</strong>
        </div>
        <div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--border-hairline);">
          <span style="color:var(--text-secondary)">Produk &amp; Kategori</span>
          <strong style="text-align:right;">${escapeHtml(tx.productName)}<br/><span style="font-size:11.5px;color:var(--text-tertiary);font-weight:500;">${escapeHtml(t.productRuleName)}</span></strong>
        </div>
        <div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--border-hairline);">
          <span style="color:var(--text-secondary)">Tipe Penjualan</span>
          <strong>${escapeHtml(t.salesTypeName)}</strong>
        </div>
        ${t.usesStoreTier
          ? `<div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--border-hairline);">
               <span style="color:var(--text-secondary)">Pencapaian Bolttech Toko</span>
               <strong class="tabular">${formatPercent(t.bolttechAchievementPct, 2)} (${escapeHtml(t.activeTierLabel)})</strong>
             </div>`
          : ''}
        <div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--border-hairline);">
          <span style="color:var(--text-secondary)">Basis &amp; Rate Digunakan</span>
          <strong class="tabular">${t.basis === 'unit' ? 'Per Unit (Rp)' : 'By Revenue (%)'} · ${escapeHtml(t.rateDisplay)}</strong>
        </div>
      </div>
    </div>
    <div class="modal-footer">
      <button class="btn btn-primary" data-action="close-modal">Tutup</button>
    </div>
  `);
}

function openAddProductModal() {
  const config = getActiveConfig();
  openModal(`
    <div class="modal-header">
      <h2 class="modal-title">Tambah Produk Insentif</h2>
      <button class="modal-close" data-action="close-modal" aria-label="Tutup">×</button>
    </div>
    <form id="add-product-form">
      <div class="modal-body">
        <div class="field">
          <label for="np-name">Nama Produk / Kelompok *</label>
          <input id="np-name" name="name" class="input" required placeholder="Contoh: Operator / Produk Tambahan" />
        </div>
        <div class="form-grid-2">
          <div class="field">
            <label for="np-cat">Kategori Produk *</label>
            <select id="np-cat" name="category" class="select" required>
              ${(config.categories || []).map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label for="np-basis">Basis Perhitungan *</label>
            <select id="np-basis" name="basis" class="select">
              <option value="unit">Per Unit — Nominal Rupiah (Rp / unit)</option>
              <option value="revenue">By Revenue — Persentase (%)</option>
            </select>
          </div>
        </div>
        <div class="form-grid-2">
          <div class="field">
            <label for="np-base">Nominal (Rp/unit) atau Persentase (%) *</label>
            <input id="np-base" name="baseRate" type="number" min="0" step="0.1" class="input tabular" required value="10000" />
          </div>
          <div class="field">
            <label for="np-kw">Kata Kunci Pencocokan (Opsional)</label>
            <input id="np-kw" name="keywords" class="input" placeholder="kata kunci, pisahkan koma" />
          </div>
        </div>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-secondary" data-action="close-modal">Batal</button>
        <button type="submit" class="btn btn-primary">Tambah Produk</button>
      </div>
    </form>
  `);

  document.getElementById('add-product-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const name = String(fd.get('name') || '').trim();
    const category = String(fd.get('category') || 'Aksesoris');
    const basis = String(fd.get('basis') || 'unit');
    const baseRate = Math.max(0, Number(fd.get('baseRate')) || 0);
    const keywords = String(fd.get('keywords') || '').split(',').map((s) => s.trim()).filter(Boolean);
    const id = `prod_${Date.now()}`;

    store.updateMonthConfig(appState.selectedMonth, (cfg) => {
      const rates = {};
      for (const st of cfg.salesTypes) {
        rates[st.id] = {};
        for (const t of cfg.tiers) {
          rates[st.id][t.id] = baseRate;
        }
      }
      cfg.products.push({
        id,
        name,
        category,
        group: category,
        basis,
        baseRate,
        usesStoreTier: false,
        active: true,
        matchCategories: [category],
        matchKeywords: keywords,
        rates
      });
      return cfg;
    });

    appState.uiState.selectedProductId = id;
    closeModal();
    showToast(`Produk "${name}" berhasil ditambahkan.`);
    render();
  });
}

function openAddSalesTypeModal() {
  openModal(`
    <div class="modal-header">
      <h2 class="modal-title">Tambah Tipe Penjualan</h2>
      <button class="modal-close" data-action="close-modal" aria-label="Tutup">×</button>
    </div>
    <form id="add-st-form">
      <div class="modal-body">
        <div class="field">
          <label for="st-name">Nama Tipe Penjualan *</label>
          <input id="st-name" name="name" class="input" required placeholder="Contoh: Corporate / B2B" />
        </div>
        <div class="field">
          <label for="st-desc">Deskripsi (Opsional)</label>
          <input id="st-desc" name="description" class="input" placeholder="Penjualan volume ke perusahaan atau instansi" />
        </div>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-secondary" data-action="close-modal">Batal</button>
        <button type="submit" class="btn btn-primary">Tambah Tipe</button>
      </div>
    </form>
  `);

  document.getElementById('add-st-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const name = String(fd.get('name') || '').trim();
    const description = String(fd.get('description') || '').trim();
    const id = `st_${name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${Date.now().toString(36).slice(-3)}`;

    store.updateMonthConfig(appState.selectedMonth, (cfg) => {
      cfg.salesTypes.push({ id, name, description, active: true });
      for (const p of cfg.products) {
        if (!p.rates) p.rates = {};
        p.rates[id] = {};
        for (const t of cfg.tiers) {
          p.rates[id][t.id] = p.rates.reguler?.[t.id] ?? p.baseRate ?? 0;
        }
      }
      return cfg;
    });

    closeModal();
    showToast(`Tipe penjualan "${name}" berhasil ditambahkan.`);
    render();
  });
}

function openAddStaffModal() {
  openModal(`
    <div class="modal-header">
      <h2 class="modal-title">Tambah Anggota Staff</h2>
      <button class="modal-close" data-action="close-modal" aria-label="Tutup">×</button>
    </div>
    <form id="add-staff-form">
      <div class="modal-body">
        <div class="field">
          <label for="sf-name">Nama Lengkap *</label>
          <input id="sf-name" name="name" class="input" required placeholder="Nama staff" />
        </div>
        <div class="form-grid-2">
          <div class="field">
            <label for="sf-nik">NIK (Opsional)</label>
            <input id="sf-nik" name="nik" class="input tabular" placeholder="Contoh: 8202619999" />
          </div>
          <div class="field">
            <label for="sf-pos">Posisi</label>
            <input id="sf-pos" name="position" class="input" value="ERO" />
          </div>
        </div>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-secondary" data-action="close-modal">Batal</button>
        <button type="submit" class="btn btn-primary">Tambah Staff</button>
      </div>
    </form>
  `);

  document.getElementById('add-staff-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const name = String(fd.get('name') || '').trim();
    const nik = String(fd.get('nik') || '').trim();
    const position = String(fd.get('position') || 'ERO').trim();
    if (!name) return;

    store.updateMonthConfig(appState.selectedMonth, (cfg) => {
      cfg.teamMembers.push({
        id: `staff_man_${Date.now()}`,
        nik,
        name,
        position,
        active: true,
        source: 'manual'
      });
      return cfg;
    });

    closeModal();
    showToast(`Staff "${name}" berhasil ditambahkan.`);
    render();
  });
}

/* ----------------------- Import / Export Handlers ----------------------- */

function exportFilteredSalesCSV() {
  const est = appState.lastEstimate;
  if (!est) return;
  const rows = filterTransactions(est.allMonthTransactions, appState.uiState.salesFilters);
  const header = ['Tanggal', 'POS / Ref', 'Staff', 'Produk', 'Kategori', 'Tipe Penjualan', 'Qty', 'Nilai Penjualan (IDR)', 'Rate', 'Estimasi Insentif Staff (IDR)', 'Status', 'Rumus', 'Catatan'];
  const lines = [
    header.map(csvEscape).join(','),
    ...rows.map((tx) => [
      tx.date,
      tx.posNumber || '',
      tx.staffName,
      tx.productName,
      tx.category,
      tx.salesTypeName || tx.salesTypeId,
      tx.quantity,
      tx.resolvedAmount,
      tx.trace?.rateDisplay || '-',
      Math.round(tx.estimatedIncentive || 0),
      tx.deleted ? 'Dihapus' : (tx.status === 'valid' ? (tx.eligible ? 'Insentif Aktif' : 'Non-Insentif') : 'Dibatalkan'),
      tx.trace?.formulaText || '-',
      tx.notes || ''
    ].map(csvEscape).join(','))
  ];
  downloadFile(`transaksi-insentif-${est.monthKey}.csv`, '\uFEFF' + lines.join('\n'));
  showToast(`Export ${rows.length} transaksi berhasil.`);
}

function exportTeamSummaryCSV() {
  const est = appState.lastEstimate;
  if (!est) return;
  const header = ['Staff', 'NIK', 'Posisi', 'Total Penjualan (IDR)', 'Insentif Core (IDR)', 'Insentif Aksesoris (IDR)', 'Insentif Bolttech (IDR)', 'Tier Bolttech Toko', 'Estimasi Insentif Pribadi (IDR)'];
  const lines = [
    header.map(csvEscape).join(','),
    ...est.teamSummary.map((m) => [
      m.staffName,
      m.nik,
      m.position,
      Math.round(m.totalSales),
      Math.round(m.coreIncentive),
      Math.round(m.aksesorisIncentive),
      Math.round(m.bolttechIncentive),
      est.summary.activeTier?.label || '-',
      Math.round(m.estimatedIncentive)
    ].map(csvEscape).join(','))
  ];
  downloadFile(`estimasi-insentif-per-staff-${est.monthKey}.csv`, '\uFEFF' + lines.join('\n'));
  showToast('Estimasi insentif per staff berhasil diexport ke CSV.');
}

function exportMemberDetailCSV(staffName) {
  const est = appState.lastEstimate;
  const member = est?.teamSummary.find((m) => m.staffName === staffName);
  if (!member) return;
  const header = ['Tanggal', 'POS / Ref', 'Produk', 'Kategori', 'Tipe Penjualan', 'Qty', 'Nilai Penjualan (IDR)', 'Rate', 'Rumus', 'Estimasi Insentif (IDR)'];
  const eligible = member.transactions.filter((tx) => tx.eligible);
  const lines = [
    header.map(csvEscape).join(','),
    ...eligible.map((tx) => [
      tx.date,
      tx.posNumber || 'Manual',
      tx.productName,
      tx.trace.productCategory,
      tx.trace.salesTypeName,
      tx.quantity,
      Math.round(tx.resolvedAmount),
      tx.trace.rateDisplay,
      tx.trace.formulaText,
      Math.round(tx.estimatedIncentive)
    ].map(csvEscape).join(','))
  ];
  const safeName = staffName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  downloadFile(`rincian-insentif-${safeName}-${est.monthKey}.csv`, '\uFEFF' + lines.join('\n'));
  showToast(`Rincian transaksi ${staffName} berhasil diexport.`);
}

async function handleImportTxFile(file) {
  if (!file) return;
  try {
    const text = await file.text();
    let records = [];
    if (file.name.toLowerCase().endsWith('.json')) {
      const parsed = JSON.parse(text);
      records = Array.isArray(parsed) ? parsed : (parsed.transactions || []);
    } else {
      const matrix = parseCSV(text);
      if (matrix.length < 2) throw new Error('File CSV kosong.');
      const headers = matrix[0].map((h) => String(h || '').trim().toLowerCase());
      const col = (row, names) => {
        for (const n of names) {
          const i = headers.indexOf(n);
          if (i !== -1 && row[i] !== undefined) return String(row[i]).trim();
        }
        return '';
      };
      for (let r = 1; r < matrix.length; r++) {
        const row = matrix[r];
        if (!row || row.every((c) => !c)) continue;
        const isoDate = parseSheetDate(col(row, ['tanggal', 'date', 'order date'])) || `${appState.selectedMonth}-01`;
        const staffName = col(row, ['staff', 'anggota tim', 'nama sales', 'sales', 'ero']);
        const productName = col(row, ['produk', 'nama produk', 'product', 'article desc']);
        const category = col(row, ['kategori', 'category', 'cat apple']) || 'Aksesoris';
        const stRaw = col(row, ['tipe penjualan', 'sales type', 'tipe']).toLowerCase();
        const salesTypeId = stRaw.includes('financ') || stRaw.includes('cicil') ? 'financing'
          : stRaw.includes('bundl') ? 'bundling'
            : stRaw.includes('trade') ? 'trade_in'
              : stRaw.includes('click') ? 'cnp'
                : 'reguler';
        const quantity = Math.max(1, parseIndonesianNumber(col(row, ['qty', 'jumlah', 'quantity'])) || 1);
        const amount = Math.max(0, parseIndonesianNumber(col(row, ['nilai penjualan (idr)', 'nilai', 'harga jual', 'amount', 'gross', 'srp'])));
        const notes = col(row, ['catatan', 'notes']);
        if (staffName && productName) {
          records.push({ date: isoDate, staffName, productName, category, salesTypeId, quantity, amount, grossAmount: amount, srpAmount: amount, notes });
        }
      }
    }
    const result = store.importTransactions(records);
    showToast(`Import selesai: ${result.added} transaksi ditambahkan, ${result.skipped} dilewati/duplikat.`);
    render();
  } catch (err) {
    showToast(`Gagal import: ${err.message}`, { error: true });
  }
}

/* ----------------------- Google Sheets Sync ----------------------- */

async function loadInitialData() {
  try {
    const [sheetsRes, cloud] = await Promise.all([
      fetch(`data/sheets.json?t=${Date.now()}`, { cache: 'no-store' }),
      fetchSharedCloudState()
    ]);
    if (!sheetsRes.ok) throw new Error(`HTTP ${sheetsRes.status}`);
    const payload = await sheetsRes.json();
    appState.bundle = extractSheetBundle(payload);
    appState.cloudState = cloud;

    // Hydrate any shared cloud configs for months not yet customized locally
    if (cloud.sharedConfigs) {
      let changed = false;
      for (const [mKey, sharedCfg] of Object.entries(cloud.sharedConfigs)) {
        if (sharedCfg && !store.state.monthConfigs[mKey]) {
          store.state.monthConfigs[mKey] = structuredClone(sharedCfg);
          changed = true;
        }
      }
      if (changed) store.save();
    }

    // Deterministic startup month: always open on the latest month available in Dashboard 2
    // so every phone, laptop, and timezone displays the exact same initial period & insights.
    const avail = appState.bundle.availableMonths || [];
    appState.selectedMonth = avail.length ? avail[avail.length - 1] : getCurrentMonthKey();
    render();
  } catch (err) {
    console.error('Gagal memuat data/sheets.json:', err);
    rootEl.innerHTML = `
      <div class="card empty-state">
        <h3>Gagal Memuat Data Awal</h3>
        <p style="margin-bottom:14px;">Pastikan file <code>data/sheets.json</code> tersedia atau coba sinkronkan langsung dari Google Sheets.</p>
        <button class="btn btn-primary" data-action="sync-sheets-now">Coba Sync Google Sheets</button>
      </div>
    `;
  }
}

async function syncFromGoogleSheets() {
  if (appState.isSyncing) return;
  appState.isSyncing = true;
  syncBtnEl.disabled = true;
  syncDotEl.classList.add('syncing');

  try {
    const [livePayload, cloud] = await Promise.all([
      fetchLiveFromGoogleSheets(DASHBOARD_2_SPREADSHEET_ID),
      fetchSharedCloudState()
    ]);
    appState.bundle = extractSheetBundle(livePayload);
    appState.cloudState = cloud;
    showToast(`Berhasil sinkronisasi live dari Dashboard 2 (${formatNumber(appState.bundle.transactions.length)} baris).`);
  } catch {
    try {
      const [res, cloud] = await Promise.all([
        fetch(`data/sheets.json?t=${Date.now()}`, { cache: 'no-store' }),
        fetchSharedCloudState()
      ]);
      if (!res.ok) throw new Error('Snapshot tidak tersedia');
      const snap = await res.json();
      appState.bundle = extractSheetBundle(snap);
      appState.cloudState = cloud;
      showToast('Data diperbarui dari snapshot terbaru Dashboard 2 & Cloud State.');
    } catch (err2) {
      showToast(`Sinkronisasi gagal: ${err2.message}`, { error: true });
    }
  } finally {
    appState.isSyncing = false;
    syncBtnEl.disabled = false;
    syncDotEl.classList.remove('syncing');
    render();
  }
}

/* ----------------------- Event Delegation ----------------------- */

function setView(nextView) {
  appState.view = nextView;
  if (nextView !== 'team') {
    appState.uiState.staffFullscreen = false;
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
  render();
}

document.addEventListener('click', (e) => {
  const navBtn = e.target.closest('[data-view], [data-nav]');
  if (navBtn) {
    const target = navBtn.dataset.view || navBtn.dataset.nav;
    setView(target);
    return;
  }

  const actionEl = e.target.closest('[data-action]');
  if (!actionEl) return;
  const action = actionEl.dataset.action;

  switch (action) {
    case 'close-modal':
      closeModal();
      break;
    case 'simulate-bolttech-tier': {
      const pct = Number(actionEl.dataset.pct);
      appState.simulatedBolttechPct = appState.simulatedBolttechPct === pct ? null : pct;
      render();
      break;
    }
    case 'reset-simulation':
      appState.simulatedBolttechPct = null;
      render();
      break;
    case 'set-trend-mode':
      appState.uiState.trendMode = actionEl.dataset.mode;
      render();
      break;
    case 'select-staff-spotlight':
      appState.view = 'team';
      appState.uiState.selectedStaffSpotlight = actionEl.dataset.staff;
      appState.uiState.staffTxCategory = 'all';
      render();
      break;
    case 'select-staff-overview':
      appState.view = 'team';
      appState.uiState.selectedStaffSpotlight = null;
      appState.uiState.staffFullscreen = false;
      render();
      break;
    case 'open-staff-fullscreen':
      appState.view = 'team';
      appState.uiState.selectedStaffSpotlight = actionEl.dataset.staff;
      appState.uiState.staffFullscreen = true;
      appState.uiState.staffTxCategory = 'all';
      render();
      break;
    case 'toggle-staff-fullscreen':
      appState.uiState.staffFullscreen = !appState.uiState.staffFullscreen;
      render();
      break;
    case 'set-staff-inc-mode':
      appState.uiState.staffIncChartMode = actionEl.dataset.mode;
      render();
      break;
    case 'set-staff-sales-mode':
      appState.uiState.staffSalesChartMode = actionEl.dataset.mode;
      render();
      break;
    case 'change-staff-photo':
      appState.pendingPhotoStaff = actionEl.dataset.staff;
      staffPhotoInput.value = '';
      staffPhotoInput.click();
      break;
    case 'reset-staff-photo': {
      const sName = actionEl.dataset.staff;
      store.clearCustomPhoto(sName);
      showToast(`Foto ${sName} dikembalikan ke foto default.`);
      render();
      break;
    }
    case 'set-staff-tx-cat':
      appState.uiState.staffTxCategory = actionEl.dataset.cat;
      render();
      break;
    case 'open-tx-modal':
      openTransactionModal(null);
      break;
    case 'edit-tx': {
      const tx = appState.lastEstimate?.allMonthTransactions.find((t) => t.id === actionEl.dataset.txId);
      if (tx) openTransactionModal(tx);
      break;
    }
    case 'delete-tx': {
      const id = actionEl.dataset.txId;
      const isSynced = actionEl.dataset.synced === 'true';
      if (confirm('Hapus / batalkan transaksi ini? Transaksi yang dihapus tidak akan dihitung.')) {
        store.deleteTransaction(id, isSynced);
        showToast('Transaksi dihapus dan dikecualikan dari perhitungan.');
        render();
      }
      break;
    }
    case 'restore-tx': {
      const id = actionEl.dataset.txId;
      const isSynced = actionEl.dataset.synced === 'true';
      store.restoreTransaction(id, isSynced);
      showToast('Transaksi dipulihkan.');
      render();
      break;
    }
    case 'show-formula': {
      const tx = appState.lastEstimate?.transactions.find((t) => t.id === actionEl.dataset.txId);
      if (tx) openFormulaModal(tx);
      break;
    }
    case 'set-tx-status-filter':
      appState.uiState.salesFilters.status = actionEl.dataset.status;
      appState.uiState.salesPage = 1;
      render();
      break;
    case 'reset-sales-filters':
      appState.uiState.salesFilters = { search: '', dateFrom: '', dateTo: '', staff: '', category: '', salesType: '', status: 'eligible' };
      appState.uiState.salesPage = 1;
      render();
      break;
    case 'sales-page': {
      const page = Number(actionEl.dataset.page);
      if (page >= 1) {
        appState.uiState.salesPage = page;
        render();
      }
      break;
    }
    case 'trigger-import-tx':
      importTxInput.value = '';
      importTxInput.click();
      break;
    case 'export-sales-csv':
      exportFilteredSalesCSV();
      break;
    case 'export-team-csv':
      exportTeamSummaryCSV();
      break;
    case 'export-member-csv':
      exportMemberDetailCSV(actionEl.dataset.staff);
      break;
    case 'sort-team': {
      const col = actionEl.dataset.col;
      if (appState.uiState.teamSortBy === col) {
        appState.uiState.teamSortDir = appState.uiState.teamSortDir === 'desc' ? 'asc' : 'desc';
      } else {
        appState.uiState.teamSortBy = col;
        appState.uiState.teamSortDir = col === 'staffName' ? 'asc' : 'desc';
      }
      render();
      break;
    }
    case 'select-product':
      appState.uiState.selectedProductId = actionEl.dataset.productId;
      render();
      break;
    case 'open-product-modal':
      openAddProductModal();
      break;
    case 'open-salestype-modal':
      openAddSalesTypeModal();
      break;
    case 'open-staff-modal':
      openAddStaffModal();
      break;
    case 'toggle-product-active': {
      const pid = actionEl.dataset.productId;
      store.updateMonthConfig(appState.selectedMonth, (cfg) => {
        const p = cfg.products.find((x) => x.id === pid);
        if (p) p.active = p.active === false;
        return cfg;
      });
      showToast('Status produk diperbarui.');
      render();
      break;
    }
    case 'delete-product': {
      const pid = actionEl.dataset.productId;
      if (confirm('Hapus rule produk ini dari periode berjalan?')) {
        store.updateMonthConfig(appState.selectedMonth, (cfg) => {
          cfg.products = cfg.products.filter((x) => x.id !== pid);
          return cfg;
        });
        appState.uiState.selectedProductId = null;
        showToast('Produk dihapus.');
        render();
      }
      break;
    }
    case 'autofill-product-rates': {
      const pid = actionEl.dataset.productId;
      store.updateMonthConfig(appState.selectedMonth, (cfg) => {
        const p = cfg.products.find((x) => x.id === pid);
        if (!p) return cfg;
        const base = Math.max(0, Number(p.baseRate) || 0);
        if (!p.rates) p.rates = {};
        for (const st of cfg.salesTypes) {
          if (!p.rates[st.id]) p.rates[st.id] = {};
          for (const t of cfg.tiers) {
            p.rates[st.id][t.id] = p.usesStoreTier ? (t.defaultBolttechRate ?? base) : base;
          }
        }
        return cfg;
      });
      showToast('Seluruh sel matriks produk diperbarui.');
      render();
      break;
    }
    case 'set-settings-tab':
      appState.uiState.settingsTab = actionEl.dataset.tab;
      render();
      break;
    case 'switch-month':
      appState.selectedMonth = actionEl.dataset.month;
      appState.simulatedBolttechPct = null;
      appState.uiState.salesPage = 1;
      render();
      break;
    case 'copy-config-from-month': {
      const srcMonth = actionEl.dataset.sourceMonth;
      const srcCfg = store.state.monthConfigs[srcMonth];
      if (srcCfg && confirm(`Salin konfigurasi dari ${formatMonthID(srcMonth)} ke ${formatMonthID(appState.selectedMonth)}?`)) {
        store.updateMonthConfig(appState.selectedMonth, () => structuredClone(srcCfg));
        showToast(`Konfigurasi berhasil disalin dari ${formatMonthID(srcMonth)}.`);
        render();
      }
      break;
    }
    case 'sync-sheets-now':
      syncFromGoogleSheets();
      break;
    case 'add-tier': {
      store.updateMonthConfig(appState.selectedMonth, (cfg) => {
        const sorted = sortTiers(cfg.tiers);
        const last = sorted[sorted.length - 1];
        const newMin = last ? (last.maxPct !== null ? Number(last.maxPct) : Number(last.minPct) + 15) : 0;
        if (last && last.maxPct === null) {
          last.maxPct = newMin;
          last.label = `${last.minPct}% – ${(newMin - 0.1).toFixed(1).replace('.', ',')}%`;
        }
        const id = `tier_${Date.now()}`;
        cfg.tiers.push({ id, label: `${newMin}% – 999,9%`, minPct: newMin, maxPct: null, defaultBolttechRate: 10 });
        for (const p of cfg.products) {
          for (const st of cfg.salesTypes) {
            if (!p.rates[st.id]) p.rates[st.id] = {};
            const prevVal = last ? (p.rates[st.id][last.id] ?? p.baseRate ?? 0) : (p.baseRate ?? 0);
            p.rates[st.id][id] = prevVal;
          }
        }
        return cfg;
      });
      showToast('Tier Bolttech baru ditambahkan.');
      render();
      break;
    }
    case 'delete-tier': {
      const tid = actionEl.dataset.tierId;
      store.updateMonthConfig(appState.selectedMonth, (cfg) => {
        if (cfg.tiers.length <= 1) return cfg;
        cfg.tiers = cfg.tiers.filter((t) => t.id !== tid);
        return cfg;
      });
      showToast('Tier dihapus.');
      render();
      break;
    }
    case 'add-category': {
      const inp = document.getElementById('new-category-input');
      const val = String(inp?.value || '').trim();
      if (!val) return;
      store.updateMonthConfig(appState.selectedMonth, (cfg) => {
        if (!cfg.categories.includes(val)) cfg.categories.push(val);
        return cfg;
      });
      showToast(`Kategori "${val}" ditambahkan.`);
      render();
      break;
    }
    case 'delete-category': {
      const cat = actionEl.dataset.category;
      store.updateMonthConfig(appState.selectedMonth, (cfg) => {
        cfg.categories = cfg.categories.filter((c) => c !== cat);
        return cfg;
      });
      showToast(`Kategori "${cat}" dihapus.`);
      render();
      break;
    }
    case 'toggle-salestype': {
      const stId = actionEl.dataset.id;
      store.updateMonthConfig(appState.selectedMonth, (cfg) => {
        const st = cfg.salesTypes.find((x) => x.id === stId);
        if (st) st.active = st.active === false;
        return cfg;
      });
      render();
      break;
    }
    case 'delete-salestype': {
      const stId = actionEl.dataset.id;
      store.updateMonthConfig(appState.selectedMonth, (cfg) => {
        if (cfg.salesTypes.length <= 1) return cfg;
        cfg.salesTypes = cfg.salesTypes.filter((x) => x.id !== stId);
        return cfg;
      });
      showToast('Tipe penjualan dihapus.');
      render();
      break;
    }
    case 'toggle-staff': {
      const sid = actionEl.dataset.id;
      store.updateMonthConfig(appState.selectedMonth, (cfg) => {
        const m = cfg.teamMembers.find((x) => x.id === sid);
        if (m) m.active = m.active === false;
        return cfg;
      });
      render();
      break;
    }
    case 'delete-staff': {
      const sid = actionEl.dataset.id;
      if (confirm('Hapus staff ini dari daftar periode berjalan?')) {
        store.updateMonthConfig(appState.selectedMonth, (cfg) => {
          cfg.teamMembers = cfg.teamMembers.filter((x) => x.id !== sid);
          return cfg;
        });
        showToast('Staff dihapus.');
        render();
      }
      break;
    }
    case 'export-backup-json':
      downloadFile(`backup-incentive-estimator-${appState.selectedMonth}.json`, store.exportBackupJSON(), 'application/json');
      showToast('File backup konfigurasi berhasil diunduh.');
      break;
    case 'trigger-import-backup':
      importBackupInput.value = '';
      importBackupInput.click();
      break;
    case 'reset-month-config':
      if (confirm(`Reset pengaturan bulan ${formatMonthID(appState.selectedMonth)} ke standar 5 produk & 4 tier Bolttech?`)) {
        store.resetMonthConfig(appState.selectedMonth, {
          defaultStoreTarget: appState.bundle?.storeTarget || 10403947000,
          defaultBolttechTarget: appState.bundle?.bolttechTarget || 244149000,
          defaultTeamMembers: appState.bundle?.staff || []
        });
        showToast('Konfigurasi bulan ini dikembalikan ke default.');
        render();
      }
      break;
    case 'open-cloud-settings':
      closeModal();
      appState.view = 'settings';
      appState.uiState.settingsTab = 'cloud';
      appState.uiState.staffFullscreen = false;
      window.scrollTo({ top: 0, behavior: 'smooth' });
      render();
      break;
    case 'save-cloud-credentials': {
      const ghToken = (document.getElementById('cloud-gh-token')?.value || '').trim();
      if (!ghToken) {
        showToast('Mohon masukkan GitHub Fine-Grained Token terlebih dahulu.', { error: true });
        break;
      }
      (async () => {
        try {
          showToast('Memverifikasi token ke GitHub…');
          const verified = await verifyGithubToken(ghToken);
          saveGithubSyncState({
            githubToken: ghToken,
            verifiedUser: verified.login,
            verifiedAt: new Date().toISOString()
          });
          showToast(`Terhubung ke ${verified.repoFullName}!`);

          // Auto-publish any local photos the user already uploaded before connecting!
          const localPhotos = store.getCustomPhotosMap();
          const pendingKeys = Object.keys(localPhotos);
          if (pendingKeys.length > 0) {
            showToast(`Mempublikasikan ${pendingKeys.length} foto lokal Anda ke HP…`);
            for (const k of pendingKeys) {
              const member = appState.lastEstimate?.teamSummary.find((m) => m.staffName.toLowerCase() === k);
              const displayName = member ? member.staffName : k;
              const res = await syncStaffPhotoToCloud({
                staffName: displayName,
                dataUrl: localPhotos[k],
                currentCloudState: appState.cloudState
              });
              if (res.synced && res.nextCloudState) {
                appState.cloudState = res.nextCloudState;
                store.clearCustomPhoto(displayName);
              }
            }
            showToast('Semua foto lokal berhasil di-push ke GitHub! Silakan refresh di HP Anda.');
          }
          render();
        } catch (err) {
          showToast(`Verifikasi token gagal: ${err.message}`, { error: true });
        }
      })();
      break;
    }
    case 'disconnect-cloud-sync':
      if (confirm('Putuskan koneksi GitHub Direct Sync di browser ini? Foto yang sudah terpublikasi di GitHub tetap tersimpan.')) {
        clearGithubSyncState();
        showToast('Koneksi GitHub Direct Sync diputuskan.');
        render();
      }
      break;
    case 'publish-all-to-cloud': {
      const status = isCloudSyncConfigured();
      if (!status.connected) {
        showToast('Simpan & verifikasi GitHub Token terlebih dahulu.', { error: true });
        break;
      }
      (async () => {
        try {
          showToast('Mempublikasikan foto & pengaturan ke GitHub…');
          const localPhotos = store.getCustomPhotosMap();
          for (const [k, dataUrl] of Object.entries(localPhotos)) {
            const member = appState.lastEstimate?.teamSummary.find((m) => m.staffName.toLowerCase() === k);
            const displayName = member ? member.staffName : k;
            const res = await syncStaffPhotoToCloud({
              staffName: displayName,
              dataUrl,
              currentCloudState: appState.cloudState
            });
            if (res.synced && res.nextCloudState) {
              appState.cloudState = res.nextCloudState;
              store.clearCustomPhoto(displayName);
            }
          }
          const cfgRes = await syncConfigToCloud({
            monthKey: appState.selectedMonth,
            config: getActiveConfig(),
            currentCloudState: appState.cloudState
          });
          if (cfgRes.nextCloudState) appState.cloudState = cfgRes.nextCloudState;
          showToast('Berhasil di-push ke GitHub! Foto & konfigurasi langsung sinkron di HP.');
          render();
        } catch (err) {
          showToast(`Gagal publikasi ke GitHub: ${err.message}`, { error: true });
        }
      })();
      break;
    }
    case 'reset-all-local':
      if (confirm('Hapus seluruh konfigurasi tersimpan, override, dan transaksi manual di browser ini?')) {
        store.clearAllLocalOverrides();
        appState.simulatedBolttechPct = null;
        showToast('Semua data lokal dibersihkan.');
        render();
      }
      break;
  }
});

// Input & Change Delegation
document.addEventListener('change', (e) => {
  const target = e.target;

  if (target.dataset.filter) {
    appState.uiState.salesFilters[target.dataset.filter] = target.value;
    appState.uiState.salesPage = 1;
    render();
    return;
  }

  const action = target.dataset.action;
  if (!action) return;

  if (action === 'edit-rate-cell') {
    const { productId, salesTypeId, tierId } = target.dataset;
    const raw = target.value.trim();
    const num = raw === '' ? '' : Number(raw);
    store.updateMonthConfig(appState.selectedMonth, (cfg) => {
      const p = cfg.products.find((x) => x.id === productId);
      if (p) {
        if (!p.rates) p.rates = {};
        if (!p.rates[salesTypeId]) p.rates[salesTypeId] = {};
        p.rates[salesTypeId][tierId] = num;
      }
      return cfg;
    });
    render();
  } else if (action === 'edit-bolttech-tier-rate') {
    const { tierId } = target.dataset;
    const val = Math.max(0, Number(target.value) || 0);
    store.updateMonthConfig(appState.selectedMonth, (cfg) => {
      const t = cfg.tiers.find((x) => x.id === tierId);
      if (t) t.defaultBolttechRate = val;
      const bolt = cfg.products.find((p) => p.id === 'prod_bolttech');
      if (bolt) {
        for (const st of cfg.salesTypes) {
          if (!bolt.rates[st.id]) bolt.rates[st.id] = {};
          bolt.rates[st.id][tierId] = val;
        }
      }
      return cfg;
    });
    showToast('Rate Bolttech pada tier diperbarui.');
    render();
  } else if (action === 'edit-product-field') {
    const { productId, field } = target.dataset;
    const val = field === 'baseRate' ? Math.max(0, Number(target.value) || 0) : target.value;
    store.updateMonthConfig(appState.selectedMonth, (cfg) => {
      const p = cfg.products.find((x) => x.id === productId);
      if (p) {
        p[field] = val;
        if (field === 'category') p.matchCategories = [val];
      }
      return cfg;
    });
    render();
  } else if (action === 'edit-product-keywords') {
    const { productId } = target.dataset;
    const kws = String(target.value || '').split(',').map((s) => s.trim()).filter(Boolean);
    store.updateMonthConfig(appState.selectedMonth, (cfg) => {
      const p = cfg.products.find((x) => x.id === productId);
      if (p) p.matchKeywords = kws;
      return cfg;
    });
    render();
  } else if (action === 'edit-store-target') {
    const val = Math.max(0, Number(target.value) || 0);
    store.updateMonthConfig(appState.selectedMonth, (cfg) => {
      cfg.storeTarget = val;
      return cfg;
    });
    showToast('Target penjualan toko diperbarui.');
    render();
  } else if (action === 'edit-bolttech-target') {
    const val = Math.max(0, Number(target.value) || 0);
    store.updateMonthConfig(appState.selectedMonth, (cfg) => {
      cfg.bolttechTarget = val;
      return cfg;
    });
    showToast('Target Bolttech toko diperbarui.');
    render();
  } else if (action === 'edit-sales-basis') {
    store.updateMonthConfig(appState.selectedMonth, (cfg) => {
      cfg.salesValueBasis = target.value === 'SRP' ? 'SRP' : 'Gross';
      return cfg;
    });
    showToast(`Basis nilai penjualan diubah ke ${target.value}.`);
    render();
  } else if (action === 'edit-tier-field') {
    const { tierId, field } = target.dataset;
    store.updateMonthConfig(appState.selectedMonth, (cfg) => {
      const t = cfg.tiers.find((x) => x.id === tierId);
      if (!t) return cfg;
      if (field === 'label') t.label = target.value;
      else if (field === 'minPct') t.minPct = Math.max(0, Number(target.value) || 0);
      else if (field === 'maxPct') t.maxPct = target.value.trim() === '' ? null : Number(target.value);
      return cfg;
    });
    render();
  }
});

// Debounced live search on Sales Data
let searchTimer = null;
document.addEventListener('input', (e) => {
  if (e.target.dataset.filter === 'search') {
    clearTimeout(searchTimer);
    const val = e.target.value;
    searchTimer = setTimeout(() => {
      appState.uiState.salesFilters.search = val;
      appState.uiState.salesPage = 1;
      render();
      const restored = document.getElementById('f-search');
      if (restored) {
        restored.focus();
        restored.setSelectionRange(val.length, val.length);
      }
    }, 180);
  }
});

// Global controls
monthSelectEl.addEventListener('change', (e) => {
  appState.selectedMonth = e.target.value;
  appState.simulatedBolttechPct = null;
  appState.uiState.salesPage = 1;
  render();
});

syncBtnEl.addEventListener('click', syncFromGoogleSheets);
document.getElementById('brand-home').addEventListener('click', () => setView('dashboard'));

modalBackdropEl.addEventListener('click', (e) => {
  if (e.target === modalBackdropEl) closeModal();
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (modalBackdropEl.classList.contains('open')) {
      closeModal();
    } else if (appState.uiState.staffFullscreen) {
      appState.uiState.staffFullscreen = false;
      render();
    }
  }
});

function resizeImageFileToDataUrl(file, maxDim = 480) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('File bukan gambar yang valid.'));
      img.onload = () => {
        const ratio = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * ratio));
        const h = Math.max(1, Math.round(img.height * ratio));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

staffPhotoInput.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  const staffName = appState.pendingPhotoStaff;
  if (!file || !staffName) return;
  try {
    const dataUrl = await resizeImageFileToDataUrl(file, 480);
    const saved = store.setCustomPhoto(staffName, dataUrl);
    if (!saved) throw new Error('Penyimpanan browser penuh.');
    render();

    const cloudStatus = isCloudSyncConfigured();
    if (cloudStatus.connected) {
      showToast(`Mengunggah foto ${staffName} ke GitHub agar langsung tampil di HP…`);
      const res = await syncStaffPhotoToCloud({
        staffName,
        dataUrl,
        currentCloudState: appState.cloudState
      });
      if (res.synced && res.nextCloudState) {
        appState.cloudState = res.nextCloudState;
        store.clearCustomPhoto(staffName);
        showToast(`Foto ${staffName} berhasil di-push ke GitHub & langsung sinkron di HP!`);
        render();
      }
    } else {
      openModal(`
        <div class="modal-header">
          <h2 class="modal-title">Foto Tersimpan di Browser Ini</h2>
          <button class="modal-close" data-action="close-modal" aria-label="Tutup">×</button>
        </div>
        <div class="modal-body">
          <p style="margin:0;color:var(--text-secondary);">
            Foto baru untuk <strong>${escapeHtml(staffName)}</strong> sudah tampil di perangkat ini. Untuk mengirimkannya ke <strong>HP dan browser lain</strong> secara otomatis, hubungkan <strong>Sinkronisasi GitHub</strong> sekali saja (foto lokal ini akan langsung ikut terpublikasi otomatis!).
          </p>
        </div>
        <div class="modal-footer">
          <button class="btn btn-secondary" data-action="close-modal">Nanti Saja</button>
          <button class="btn btn-primary" data-action="open-cloud-settings">Hubungkan GitHub Sync →</button>
        </div>
      `);
    }
  } catch (err) {
    showToast(`Gagal mengubah foto: ${err.message}`, { error: true });
  } finally {
    appState.pendingPhotoStaff = null;
  }
});

importTxInput.addEventListener('change', (e) => handleImportTxFile(e.target.files?.[0]));
importBackupInput.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    store.importBackupJSON(await file.text());
    showToast('Backup konfigurasi berhasil dipulihkan.');
    render();
  } catch (err) {
    showToast(`Gagal memulihkan backup: ${err.message}`, { error: true });
  }
});

/* ----------------------- Floating SVG Chart Tooltip ----------------------- */

document.addEventListener('mousemove', (e) => {
  const target = e.target.closest('.chart-hover-col');
  if (!target || !target.dataset.tooltip) {
    tooltipEl.classList.remove('visible');
    return;
  }
  try {
    const data = JSON.parse(target.dataset.tooltip);
    tooltipEl.innerHTML = `
      <div class="chart-tooltip-title">${escapeHtml(data.title)}</div>
      ${(data.rows || []).map(([k, v]) => `
        <div class="chart-tooltip-row">
          <span>${escapeHtml(k)}</span>
          <strong class="tabular">${escapeHtml(v)}</strong>
        </div>
      `).join('')}
    `;
    const pad = 14;
    const rect = tooltipEl.getBoundingClientRect();
    const x = Math.min(window.innerWidth - rect.width - pad, e.clientX + pad);
    const y = Math.max(pad, e.clientY - rect.height - pad);
    tooltipEl.style.left = `${Math.max(pad, x)}px`;
    tooltipEl.style.top = `${y}px`;
    tooltipEl.classList.add('visible');
  } catch {
    tooltipEl.classList.remove('visible');
  }
});

document.addEventListener('mouseleave', () => tooltipEl.classList.remove('visible'));

loadInitialData();
