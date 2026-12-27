# Sales Incentive Estimator — iBox Team Performance

Website **Sales Incentive Estimator** bergaya minimalis profesional (terinspirasi estetika clean [apple.com](https://www.apple.com/)) untuk mencatat, memantau, dan menghitung **estimasi insentif tim penjualan secara otomatis dan real-time** berdasarkan pencapaian target toko per bulan berjalan.

Sumber data staff dan transaksi penjualan terhubung langsung ke Google Sheets **`Dashboard 2`** (`1oOqQJw0H3hk3Za1bTrgevljFBx2BGJWWjJXVZfJzZJQ`), dengan sinkronisasi otomatis setiap 30 menit melalui GitHub Actions serta tombol **Sync Sheets** langsung di aplikasi.

> **Catatan Penting:** Seluruh nilai insentif yang ditampilkan merupakan **estimasi** berdasarkan pencapaian target toko bulan berjalan, bukan nilai final pembayaran.

## Fitur Utama

1. **Dashboard Utama**
   - Ringkasan Total Sales bulan berjalan, Target Penjualan Toko, Persentase Pencapaian Target, Sisa Target / Surplus, Total Estimasi Insentif Tim, Jumlah Transaksi Valid, dan Total Unit Terjual.
   - Progress bar pencapaian target toko lengkap dengan penanda tingkatan (tier) & fitur **Pratinjau / Simulasi Tier** tanpa mengubah data asli.
   - Grafik SVG interaktif **Tren Penjualan Harian & Kumulatif vs Target**, **Estimasi Insentif per Anggota Tim**, dan **Kontribusi Kategori Produk**.
2. **Data Penjualan**
   - Tambah, edit, hapus/pulihkan transaksi, pencarian cepat, filter (tanggal, anggota tim, kategori, tipe penjualan, status valid/dibatalkan), serta **Import & Export CSV/JSON**.
   - Transaksi retur/void (`RX...` atau qty negatif) otomatis ditandai sebagai *Dibatalkan / Retur* dan tidak dihitung dalam estimasi.
   - Penelusuran **Rumus Perhitungan** pada setiap baris transaksi.
3. **Produk, Tipe Penjualan & Matriks Rate Dinamis**
   - Tidak ada persentase permanen di dalam kode. Admin dapat mengubah daftar produk, kategori, tipe penjualan (Reguler, Financing/Cicilan, Bundling, Trade-In, Click & Pick Up, atau tambah manual), basis perhitungan (`% Nilai Penjualan` atau `Rp / Unit`), status aktif/nonaktif, dan matriks rate per **Produk × Tipe Penjualan × Tier Target Toko**.
4. **Sistem Perhitungan Berbasis Target Toko**
   - Pencapaian Target (%) = `Total Penjualan Toko Valid ÷ Target Penjualan Toko × 100%`.
   - Seluruh transaksi valid dalam bulan berjalan otomatis menggunakan tier pencapaian target toko terkini.
   - Isolasi periode bulanan ketat: transaksi bulan lain tidak memengaruhi bulan berjalan, dan histori konfigurasi tiap bulan tersimpan terpisah.
5. **Summary Insentif Tim & Detail Anggota**
   - Tabel peringkat yang dapat diurutkan berdasarkan Estimasi Insentif, Total Penjualan, Transaksi, Unit, atau Kontribusi Toko.
   - Klik anggota tim untuk membuka halaman detail berisi breakdown per produk, per tipe penjualan, dan seluruh transaksi beserta rate & rumus perhitungannya.
6. **Pengaturan Admin & Validasi**
   - Kelola target bulanan, rentang tier (dengan validasi celah/tumpang tindih otomatis), kategori, tipe penjualan, anggota tim, serta backup/restore JSON.

## Struktur Repository

- `index.html` — Halaman utama aplikasi web statis siap tayang di GitHub Pages.
- `assets/styles.css` — Design system minimalis bergaya Apple (neutral light canvas, Apple Blue `#0071e3`, responsif desktop/tablet/smartphone).
- `src/engine.js` — Mesin perhitungan insentif murni (deterministik, tervalidasi, dan dapat ditelusuri).
- `src/sheets-adapter.js` — Parser & normalisasi data dari Google Sheets `Dashboard 2` (`Data Sales`, `Data Payment`, `Target`, `Staff`).
- `src/default-config.js` — Template awal konfigurasi yang sepenuhnya dapat diedit dari halaman Pengaturan.
- `src/storage.js` — Penyimpanan per-bulan di browser (`localStorage`) + backup/restore JSON.
- `src/charts.js` — Grafik SVG ringan dan tajam tanpa ketergantungan eksternal.
- `src/views/` — Modul tampilan (`dashboard.js`, `sales.js`, `team.js`, `products.js`, `settings.js`).
- `data/sheets.json` — Snapshot data terbaru bebas PII dari `Dashboard 2`.
- `scripts/sync-sheets.mjs` & `.github/workflows/refresh-data.yml` — Auto-sync Google Sheets setiap 30 menit.
- `tests/engine.test.mjs` — Unit & integration test akurasi perhitungan.

## Menjalankan Secara Lokal & Pengujian

```bash
# Jalankan unit test engine kalkulasi
node --test tests/engine.test.mjs

# Jalankan server lokal untuk preview
python3 -m http.server 8080
```

## Sinkronisasi Otomatis Google Sheets (`Dashboard 2`)

Workflow `.github/workflows/refresh-data.yml` berjalan otomatis setiap 30 menit (dan bisa dipicu manual dari tab **Actions → Refresh Google Sheets Data**):
- **Mode Public CSV (aktif default):** langsung mengambil tab `Data Sales`, `Data Payment`, `Target`, dan `Staff` dari `Dashboard 2` jika akses link disetel *Anyone with the link → Viewer*.
- **Mode Service Account (opsional jika sheet private):** tambahkan repository secret `GOOGLE_SERVICE_ACCOUNT_JSON` dan bagikan sheet ke email Service Account sebagai *Viewer*.
