/**
 * Pengaturan Produk, Tipe Penjualan, dan Matriks Rate Insentif.
 * Mendukung 5 kategori aktif:
 *  - Core (iPhone, iPad, MacBook) => per unit (nominal Rp)
 *  - Aksesoris (incl. Apple Watch & lainnya) => % dari revenue
 *  - Bolttech => % dari revenue sesuai Tier Pencapaian Target Bolttech Toko (1%, 3%, 5%, 8%)
 * Admin tetap dapat menambah produk baru atau mengubah rate/basis kapan saja.
 */

import { sortTiers } from '../engine.js';
import { escapeHtml, formatIDR, formatMonthID, formatRatePercent } from '../formatters.js';

export function renderProductsView({ estimate, config, uiState }) {
  const products = config.products || [];
  const salesTypes = config.salesTypes || [];
  const tiers = sortTiers(config.tiers || []);
  const activeTierId = estimate.summary.activeTier?.id || null;

  const selectedProduct = products.find((p) => p.id === uiState.selectedProductId) || products[0] || null;

  const productListHtml = products.map((p) => {
    const isSel = selectedProduct && p.id === selectedProduct.id;
    const basisLabel = p.basis === 'unit'
      ? `${formatIDR(p.baseRate)} / unit`
      : (p.usesStoreTier ? '1% – 8% (Tier Bolttech)' : `${formatRatePercent(p.baseRate)} revenue`);
    return `
      <button class="product-list-item ${isSel ? 'active' : ''} ${p.active === false ? 'inactive' : ''}"
              data-action="select-product" data-product-id="${escapeHtml(p.id)}">
        <div class="product-list-head">
          <span style="font-weight:600;font-size:13.5px;color:var(--text-primary)">${escapeHtml(p.name)}</span>
          <span class="badge ${p.active === false ? 'badge-neutral' : 'badge-success'}">${p.active === false ? 'Nonaktif' : 'Aktif'}</span>
        </div>
        <div style="display:flex;justify-content:space-between;font-size:12px;color:var(--text-secondary);">
          <span>${p.basis === 'unit' ? 'Per Unit (Rp)' : 'By Revenue (%)'}</span>
          <span class="tabular">${escapeHtml(basisLabel)}</span>
        </div>
      </button>
    `;
  }).join('');

  let detailHtml = `
    <div class="card empty-state">
      <h3>Belum ada produk</h3>
      <p>Klik "+ Tambah Produk" untuk membuat aturan insentif produk.</p>
    </div>
  `;

  if (selectedProduct) {
    const isUnit = selectedProduct.basis === 'unit';
    const unitSuffix = isUnit ? 'Rp / unit' : '% revenue';

    const matrixHeaderCols = tiers.map((t) => `
      <th class="num" style="${t.id === activeTierId ? 'background:var(--accent-soft);color:var(--accent);' : ''}">
        <div>${escapeHtml(t.label)}</div>
        <div style="font-size:10.5px;font-weight:500;text-transform:none;opacity:0.85;">
          ${t.id === activeTierId ? 'Tier Bolttech Aktif' : (t.maxPct === null ? `≥ ${t.minPct}%` : `${t.minPct}% – <${t.maxPct}%`)}
        </div>
      </th>
    `).join('');

    const matrixBodyRows = salesTypes.map((st) => {
      const cells = tiers.map((t) => {
        const val = selectedProduct.rates?.[st.id]?.[t.id] ?? '';
        const isMissing = val === '' || val === null || val === undefined || Number(val) < 0;
        return `
          <td class="num" style="${t.id === activeTierId ? 'background:rgba(0,113,227,0.035);' : ''}">
            <input type="number"
                   step="${isUnit ? '500' : '0.1'}"
                   min="0"
                   class="input input-sm input-rate"
                   style="${isMissing ? 'border-color:var(--danger);' : ''}"
                   value="${escapeHtml(val)}"
                   data-action="edit-rate-cell"
                   data-product-id="${escapeHtml(selectedProduct.id)}"
                   data-sales-type-id="${escapeHtml(st.id)}"
                   data-tier-id="${escapeHtml(t.id)}"
                   aria-label="Rate ${escapeHtml(selectedProduct.name)} ${escapeHtml(st.name)} ${escapeHtml(t.label)}" />
          </td>
        `;
      }).join('');

      return `
        <tr style="${st.active === false ? 'opacity:0.5;' : ''}">
          <td>
            <div class="cell-primary">${escapeHtml(st.name)}</div>
            <div class="cell-sub">${escapeHtml(st.description || '')}</div>
          </td>
          ${cells}
        </tr>
      `;
    }).join('');

    detailHtml = `
      <div class="stack-lg">
        <div class="card">
          <div class="card-header">
            <div>
              <h2 class="card-title">${escapeHtml(selectedProduct.name)}</h2>
              <p class="card-subtitle">
                ${isUnit
                  ? 'Perhitungan insentif per unit (nominal Rupiah). Ubah angka di bawah dan langsung berlaku untuk periode ' + escapeHtml(formatMonthID(estimate.monthKey)) + '.'
                  : selectedProduct.usesStoreTier
                    ? 'Perhitungan berdasarkan revenue staff dengan persentase mengikuti tier pencapaian target Bolttech toko.'
                    : 'Perhitungan berdasarkan persentase revenue penjualan staff.'}
              </p>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button class="btn btn-secondary btn-sm" data-action="toggle-product-active" data-product-id="${escapeHtml(selectedProduct.id)}">
                ${selectedProduct.active === false ? 'Aktifkan Produk' : 'Nonaktifkan'}
              </button>
              <button class="btn btn-danger-ghost btn-sm" data-action="delete-product" data-product-id="${escapeHtml(selectedProduct.id)}">Hapus</button>
            </div>
          </div>

          <div class="form-grid-2">
            <div class="field">
              <label for="prod-name">Nama Produk / Kelompok Rule</label>
              <input id="prod-name" class="input" value="${escapeHtml(selectedProduct.name)}"
                     data-action="edit-product-field" data-product-id="${escapeHtml(selectedProduct.id)}" data-field="name" />
            </div>
            <div class="field">
              <label for="prod-cat">Kategori Produk</label>
              <select id="prod-cat" class="select"
                      data-action="edit-product-field" data-product-id="${escapeHtml(selectedProduct.id)}" data-field="category">
                ${(config.categories || []).map((c) => `<option value="${escapeHtml(c)}" ${selectedProduct.category === c ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label for="prod-basis">Basis Perhitungan Insentif</label>
              <select id="prod-basis" class="select"
                      data-action="edit-product-field" data-product-id="${escapeHtml(selectedProduct.id)}" data-field="basis">
                <option value="unit" ${selectedProduct.basis === 'unit' ? 'selected' : ''}>Per Unit — Nominal Rupiah (Rp / unit)</option>
                <option value="revenue" ${selectedProduct.basis === 'revenue' ? 'selected' : ''}>By Revenue / Value — Persentase (%)</option>
              </select>
            </div>
            <div class="field">
              <label for="prod-base-rate">${isUnit ? 'Nominal Insentif per Unit (Rp)' : 'Persentase Dasar (%)'}</label>
              <div style="display:flex;gap:8px;">
                <input id="prod-base-rate" type="number" step="${isUnit ? '500' : '0.1'}" min="0" class="input tabular"
                       value="${escapeHtml(selectedProduct.baseRate ?? 0)}"
                       data-action="edit-product-field" data-product-id="${escapeHtml(selectedProduct.id)}" data-field="baseRate" />
                <button class="btn btn-secondary btn-sm" style="height:36px;"
                        data-action="autofill-product-rates" data-product-id="${escapeHtml(selectedProduct.id)}"
                        title="Terapkan nilai ini ke seluruh sel matriks produk ini">
                  Terapkan Semua
                </button>
              </div>
            </div>
          </div>

          <div class="field" style="margin-top:14px;">
            <label for="prod-keywords">Kata Kunci Pencocokan Otomatis dari Google Sheets (opsional)</label>
            <input id="prod-keywords" class="input" placeholder="contoh: iphone, ipad, macbook, watch, tecprotec"
                   value="${escapeHtml((selectedProduct.matchKeywords || []).join(', '))}"
                   data-action="edit-product-keywords" data-product-id="${escapeHtml(selectedProduct.id)}" />
          </div>
        </div>

        <div class="card" style="padding:0;overflow:hidden;">
          <div style="padding:20px 24px 14px;display:flex;align-items:flex-start;justify-content:space-between;gap:14px;flex-wrap:wrap;">
            <div>
              <h2 class="card-title">Matriks Rate Insentif (${unitSuffix})</h2>
              <p class="card-subtitle">
                ${selectedProduct.usesStoreTier
                  ? 'Bolttech memakai tier pencapaian Bolttech toko: 0–89,9% (1%), 90–99,9% (3%), 100–114,9% (5%), 115–999,9% (8%). Semua angka dapat diubah langsung.'
                  : 'Anda dapat mengisi angka yang sama di semua kolom, atau membedakan rate per tipe penjualan maupun per tier jika diperlukan.'}
              </p>
            </div>
            <button class="btn btn-secondary btn-sm" data-action="open-salestype-modal">+ Tambah Tipe Penjualan</button>
          </div>
          <div class="table-wrap">
            <table class="data-table matrix-table">
              <thead>
                <tr>
                  <th style="min-width:190px;">Tipe Penjualan</th>
                  ${matrixHeaderCols}
                </tr>
              </thead>
              <tbody>${matrixBodyRows}</tbody>
            </table>
          </div>
          <div style="padding:12px 24px;background:var(--bg-subtle);border-top:1px solid var(--border-hairline);font-size:12px;color:var(--text-secondary);">
            Rumus untuk produk ini:
            <strong style="color:var(--text-primary)">
              ${isUnit
                ? 'Estimasi Insentif Staff = Jumlah Unit Terjual × Nominal Rp/unit'
                : selectedProduct.usesStoreTier
                  ? 'Estimasi Insentif Staff = Akumulasi Revenue Bolttech Staff × Rate % sesuai Tier Pencapaian Bolttech Toko'
                  : 'Estimasi Insentif Staff = Akumulasi Revenue Penjualan Staff × Rate %'}
            </strong>
          </div>
        </div>
      </div>
    `;
  }

  return `
    <section class="stack-lg">
      <div class="page-header">
        <div>
          <div class="page-eyebrow">Skema 5 Produk Aktif · ${escapeHtml(formatMonthID(estimate.monthKey))}</div>
          <h1 class="page-title">Produk &amp; Pengaturan Rate</h1>
          <p class="page-subtitle">
            Saat ini aktif 5 kategori: <strong>iPhone</strong> (Rp 8rb/unit), <strong>iPad</strong> (Rp 8rb/unit), <strong>MacBook</strong> (Rp 25rb/unit), <strong>Aksesoris + Watch</strong> (1% revenue), dan <strong>Bolttech</strong> (1% / 3% / 5% / 8% sesuai tier Bolttech toko).
          </p>
        </div>
        <div class="page-actions">
          <button class="btn btn-secondary" data-nav="settings">Atur Target &amp; Tier</button>
          <button class="btn btn-primary" data-action="open-product-modal">+ Tambah Produk</button>
        </div>
      </div>

      ${!estimate.validation.valid || estimate.validation.warnings.length
        ? `
          <div class="alert-banner ${estimate.validation.valid ? 'warning' : 'error'}">
            <div>
              <strong>Validasi Skema Insentif</strong>
              <ul class="alert-list">
                ${estimate.validation.errors.map((e) => `<li>${escapeHtml(e)}</li>`).join('')}
                ${estimate.validation.warnings.map((w) => `<li>${escapeHtml(w)}</li>`).join('')}
              </ul>
            </div>
          </div>
        `
        : ''}

      <div class="product-grid">
        <div class="card card-compact">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;">
            <span style="font-size:13px;font-weight:600;color:var(--text-primary)">Produk Insentif (${products.length})</span>
            <span class="badge badge-neutral">Periode ini</span>
          </div>
          <div class="product-list">${productListHtml}</div>
        </div>

        <div>${detailHtml}</div>
      </div>
    </section>
  `;
}
