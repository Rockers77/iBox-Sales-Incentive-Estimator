# Sales Incentive Estimator — iBox Staff Performance

Website **Sales Incentive Estimator** bergaya minimalis profesional (terinspirasi estetika clean [apple.com](https://www.apple.com/)) untuk mencatat, memantau, dan menghitung **estimasi insentif masing-masing staff penjualan secara otomatis dan real-time**.

Sumber data staff dan transaksi penjualan terhubung ke Google Sheets **`Dashboard 2`** (`1oOqQJw0H3hk3Za1bTrgevljFBx2BGJWWjJXVZfJzZJQ`) dengan auto-refresh berkala via GitHub Actions, serta foto profil resmi staff dari folder Google Drive **`Foto Staff`**.

> **Catatan Penting:** Seluruh nilai insentif ditampilkan **per masing-masing staff** (tanpa akumulasi insentif total toko) dan bersifat **estimasi**, bukan nilai final pembayaran.

## Skema 5 Kategori Insentif Aktif (Seluruhnya Dapat Diedit di Pengaturan)

| Kategori | Basis Perhitungan | Ketentuan Default |
|---|---|---|
| **iPhone** (Core) | Per Unit (Nominal Rp) | `Rp 8.000 / unit` |
| **iPad** (Core) | Per Unit (Nominal Rp) | `Rp 8.000 / unit` |
| **MacBook** (Core) | Per Unit (Nominal Rp) | `Rp 25.000 / unit` |
| **Aksesoris** *(termasuk Apple Watch & aksesoris lainnya)* | By Revenue (%) | `1%` dari revenue penjualan staff |
| **Bolttech** | By Revenue (%) mengikuti **Tier Pencapaian Bolttech Toko** | `0%–89,9%` → `1%` · `90%–99,9%` → `3%` · `100%–114,9%` → `5%` · `115%–999,9%` → `8%` |

*Produk di luar 5 kategori di atas sementara dikecualikan dari estimasi insentif dan dapat ditambahkan kapan saja melalui halaman **Produk & Rate**.*

## Fitur Utama

1. **Dashboard Performa & Tier Bolttech Toko**
   - Monitor pencapaian target Bolttech toko (`Revenue Bolttech Toko ÷ Target Bolttech Toko × 100%`) lengkap dengan progress bar & **Simulasi Tier Bolttech** (`1% / 3% / 5% / 8%`).
   - Ringkasan penjualan toko, sisa target, unit Core terjual (iPhone, iPad, MacBook), tren harian, kontribusi 5 kategori, dan daftar estimasi insentif per staff (tanpa akumulasi total toko).
2. **Halaman Insentif Staff (Foto Profil, Toggle per Staff, Mode 1 Layar Full & Grafik Interaktif)**
   - Toggle cepat dengan foto profil asli untuk memilih masing-masing staff atau melihat ringkasan perbandingan antar staff.
   - Tombol **1 Layar Full (`⛶`)** untuk menampilkan profil, foto, kartu 5 kategori, grafik interaktif (**Tren Insentif/Kumulatif/Penjualan Harian**, **Komposisi 5 Kategori**, dan **Simulasi 4 Tier Bolttech Pribadi**), serta rincian transaksi & rumus dalam 1 layar penuh.
3. **Data Penjualan**
   - Tambah, edit, hapus/pulihkan transaksi, pencarian, filter (termasuk filter khusus 5 kategori insentif), penelusuran rumus per transaksi, serta Import & Export CSV/JSON.
4. **Produk & Rate + Pengaturan Admin**
   - Edit nominal per unit Core, persentase Aksesoris, batas & persentase Tier Bolttech, Target Bolttech Toko, Target Toko bulanan, daftar staff, kategori, tipe penjualan, serta backup/restore JSON.

## Pengujian Lokal

```bash
node --test tests/engine.test.mjs
python3 -m http.server 8080
```
