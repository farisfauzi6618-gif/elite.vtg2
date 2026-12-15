# ELITE Campaign

Sistem campaign reusable pada `/admin/campaign`, menggantikan editor 12.12. Implementasi ini belum dirilis ke produksi.

## Membuat campaign

1. Buka **ELITE Campaign → Buat campaign**.
2. Isi nama, pilih **Product Discount** atau **Shipping Discount**.
3. Isi mulai dan berakhir dalam **WIB (Asia/Jakarta)**. Pilihan **Durasi 24 jam** menghitung akhir dari waktu mulai. Batas akhir eksklusif: berakhir 19.00 berarti tidak tersedia mulai 19.00.
4. Pilih persentase atau nominal, maksimum per transaksi dan minimum belanja jika diperlukan. Budget total subsidi boleh kosong. Pilih pembatasan satu kali per akun/nomor WhatsApp sesuai kebutuhan.
5. Untuk produk, pilih semua/produk tertentu dan pengecualian. Cari menggunakan nama atau kode E…; pencarian mempertahankan pilihan. Maksimal 500 ID berbeda pada satu campaign. Untuk shipping, semua layanan valid atau pilihan layanan yang didukung.
6. Pilih banner teks, gambar, atau tanpa banner. Gambar JPG/PNG/WebP statis maksimal 4 MB/16 megapiksel; server menghapus metadata dan mengubah ke WebP, sisi maksimal 1800 px. Melepas gambar tidak menghapus file lama secara otomatis.
7. Periksa simulasi serta preview mobile/desktop. Simulasi ongkir bukan tarif pelanggan.
8. Simpan **Draft**, atau pilih **Scheduled/Active** lalu konfirmasikan ringkasan. Jadwal publik yang bertumpuk ditolak, termasuk Product vs Shipping.

**Duplicate** menyalin pengaturan dan banner, tanpa penggunaan/statistik. Salinan menjadi Draft dengan jadwal kosong. Tentukan periode baru sebelum menerbitkan. Utamakan Duplicate untuk mengulang campaign yang sudah berakhir.

**Akhiri** menghentikan promo baru; diskon invoice sah tetap disimpan. Campaign aktif harus diakhiri sebelum Archive/Delete. Delete menghapus campaign tanpa penggunaan; jika pernah terkait order, campaign diarsipkan. Riwayat order dan audit dipertahankan. Campaign arsip hanya dapat dilihat/diduplikasi.

## Aturan harga

- Server memilih satu skema termurah untuk keseluruhan pesanan: harga sale, voucher yang memenuhi syarat, atau campaign terhadap harga reguler. Tidak ada tumpukan sale + voucher + campaign. Harga sale menang jika totalnya sama.
- Potongan barang maksimum berlaku **per transaksi**. Minimum campaign memakai subtotal barang sebelum potongan, tidak termasuk ongkir/proteksi. Pengecualian menang atas pilihan produk.
- Harga campaign di kartu katalog merupakan estimasi satu barang; hak pelanggan, batas per pesanan, dan budget dipastikan saat checkout. Checkout manual dengan harga hasil kesepakatan tidak mendapat potongan produk karena tidak memiliki SKU yang dapat divalidasi. Shipping dapat dihitung dari tarif valid pada checkout manual.
- Subsidi ongkir hanya untuk **ongkir dibayar melalui website**. Pilihan bayar ke kurir/DFOD tersedia tanpa subsidi. Server memakai quote pengiriman existing, memeriksa ulang expiry, tujuan/kode pos, berat, kurir dan layanan. Tidak ada provider/integrasi J&T membership baru. RajaOngkir/Komerce dan konfigurasi shipping existing tetap digunakan; jalur proteksi/provider existing tidak diganti.
- Ongkir dasar, subsidi, ongkir akhir dan Shipping Protection ditampilkan terpisah. Proteksi tidak didiskon. Pada campaign ongkir, basis proteksi harga reguler tetap konsisten saat pemilihan skema terbaik agar tidak terjadi siklus quote yang terus berubah.
- Reserve: potongan barang mendahului DP minimum existing; subsidi ongkir tidak mengurangi DP minimum. Ongkir akhir masuk total pelunasan satu kali. Pelunasan tidak mengevaluasi ulang campaign.

## Budget dan invoice

- Pembuatan/edit invoice, perhitungan akhir, klaim pelanggan dan hold subsidi dilakukan dalam satu transaksi write.
- Pending normal atau DP pertama menahan subsidi sampai 7 hari dari pembuatan invoice. Bukti yang masuk tepat waktu menahan alokasi selama pemeriksaan. Setelah DP dikonfirmasi, alokasi mengikuti deadline Reserve dan bukti tepat waktu existing. Pembayaran lunas tetap dihitung sebagai subsidi yang dipakai.
- Pembatalan/kedaluwarsa tanpa hak pembayaran yang masih valid melepaskan budget secara terhitung; baris hold dipertahankan sebagai riwayat. Bukti DP pertama yang masuk setelah hold habis ditolak, sehingga tidak dapat membangkitkan budget yang sudah dilepas. Jika sudah terlanjur transfer, pelanggan diminta menghubungi ELITE, tanpa transfer ulang.
- Jika budget/revision/nominal berubah setelah preview, pembuatan invoice dibatalkan dan pelanggan diminta memeriksa ringkasan. Invoice tersimpan tidak diganti diam-diam.
- Snapshot menyimpan identitas/nama/aturan campaign, potongan barang, ongkir dasar/potongan/akhir, total, deadline hold, quote dan tujuan. Perubahan alamat/layanan sebelum konfirmasi ulang memakai aturan invoice yang dibekukan dan memeriksa tambahan budget di transaksi yang sama.
- Performa: hanya pembayaran lunas terverifikasi, Reserve harus PAID. Pending dan DP belum lunas tidak dihitung sebagai penjualan. Revenue mencakup total invoice setelah diskon termasuk ongkir akhir/proteksi; nilai barang bersih dan subsidi disimpan terpisah. Bukan laporan profit atau bukti kenaikan penjualan akibat campaign.

## Arsitektur dan migrasi

- `modules/order/campaign.ts`: evaluator integer rupiah, status/jadwal, snapshot.
- `campaign-server.ts`: pemilihan campaign, eligibility akun/telepon, budget, validasi quote, snapshot dan pembayaran.
- `campaign-admin.ts`: CRUD, audit, validasi revisi/jadwal dan performa.
- `campaign-banner-server.ts`: storage privat dan publikasi aset hanya ketika banner campaign aktif; preview memerlukan pemilik.
- Route admin existing `/api/admin/campaign`, quote existing `/api/rewards/quote`, order/Reserve existing dipakai kembali.
- Banner/kartu menerima konfigurasi bersama payload katalog; menggunakan timer batas waktu relatif server, tanpa request per kartu atau cron baru.

Migrasi baru: **release_0034_campaign_management.sql**. Menghapus CHECK satu-ID melalui rebuild parent/children yang mempertahankan FK, konfigurasi, pengecualian, dan klaim lama. Menambah aturan/banner/lifecycle/budget, pilihan produk, hold budget, aset banner, audit dan revision state; `orders.campaign_snapshot` menyimpan snapshot baru. Hold historical 12.12 disalin dari nominal diskon order tanpa mengubah total order. Trigger overlap melindungi perubahan bersamaan. Migrasi lama tidak diubah.

Campaign 12.12 mempertahankan ID, tanggal, enabled, revision, dan penggunaan. **Tidak diaktifkan ulang dan tidak diperpanjang otomatis.**

## Sebelum rilis

Perlu persetujuan deployment terpisah. Periksa ulang deployment/GitHub dan seluruh ledger/checksum Turso; terapkan hanya migrasi baru lewat runner existing. Jangan ulang migrasi lama. Jalankan migrasi baru sebelum merilis kode karena pembaca baru membutuhkan kolom/tabel baru; kode lama tetap dapat membaca konfigurasi legacy selama transisi. Verifikasi read-only setelah rilis; tidak perlu transaksi produksi.

Sesi Turso pada audit 15 Desember 2026 meminta login: kondisi live ledger/config terbaru belum dapat dibaca ulang. Uji migrasi dan transaksi dilakukan pada fixture SQLite/libSQL lokal, dengan seluruh jaringan eksternal dilarang. Provider shipping live dan browser iPhone fisik belum diuji; screenshot mobile memakai Chrome dengan viewport kecil. Hasil uji lengkap dan screenshot tersedia di laporan campaign management lokal.
