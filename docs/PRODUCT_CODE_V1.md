# Product Code V1

Implementasi 27 November 2026. Rilis diotorisasi pemilik; status commit, deployment, dan verifikasi produksi dicatat dalam laporan rilis terpisah.

## Cakupan sesuai klarifikasi pemilik

Kode awal hanya diisi untuk produk terbit, tidak di Sampah, dan mempunyai stok yang dapat dijual pada warna aktif. Barang lama yang sudah SOLD, draf, dihapus, atau seluruh stoknya Reserved tidak diisi kode.

Produk baru menerima UUID seperti sebelumnya. Kode baru muncul otomatis ketika produk pertama kali terbit dengan stok tersedia. Barang lama yang kembali tersedia juga mendapatkan kode saat itu. Kode yang sudah diterbitkan tetap tersimpan saat barang kemudian SOLD/diarsipkan/dipindah ke Sampah/dipulihkan; kode tidak ditawarkan ulang kepada barang lain dalam siklus aplikasi yang memakai soft-delete.

## Audit identitas

- Primary key `products.id` berupa teks; alur pembuatan sekarang menggunakan UUID dari `crypto.randomUUID()`. ID tidak diubah.
- `shortcode` adalah identitas posting Instagram atau token idempotensi draf `local_<UUID>`, bukan SKU publik. Nilainya tidak diubah atau dipakai ulang.
- Snapshot katalog publik yang diperiksa berisi 205 produk; 203 mempunyai stok tersedia, semuanya UUID. Tidak ada benturan delapan karakter pertama di antara 203 produk itu.
- Audit privat seluruh sejarah tidak selesai karena sesi API admin telah berakhir; setelah pemilik membatasi cakupan ke barang tersedia, audit menggunakan katalog publik. Ini bukan klaim bahwa seluruh sejarah termasuk hard-deleted sudah diperiksa. Data SOLD tidak diberi kode dalam audit ini dan tidak ada data produksi ditulis.

## Keunikan dan migrasi minimal

Format biasa: `EV-` + delapan karakter awal UUID dalam huruf besar. Contoh `1cce9ca2-1d95-48f0-be3f-a4b7b0d3e9fe` menjadi `EV-1CCE9CA2`.

Prefiks UUID delapan karakter hanya memiliki 32 bit dan tidak menjamin unik. Jika hanya dihitung ulang dari kumpulan produk saat ini, benturan di masa depan berisiko mengubah kode yang sudah dipakai Instagram. Karena itu release_0030 menambah **satu kolom nullable `products.public_code`**, satu indeks unik case-insensitive, dan trigger penetapan/immutability. Tidak ada tabel SKU atau pemetaan baru.

- Backfill awal deterministik: di antara barang tersedia dengan prefiks sama, ID terkecil secara leksikografis memperoleh kode pendek. Sisanya memakai `EV-X` + seluruh UUID tanpa tanda hubung.
- Untuk produk yang kemudian tersedia, prefiks pendek dipakai bila belum diterbitkan; jika sudah terpakai, hanya produk baru memakai fallback panjang. Kode sebelumnya tidak pernah diganti.
- Fallback `EV-X<32 hex>` mempunyai namespace berbeda dari kode pendek, sehingga kode potongannya tidak dianggap kode pendek milik barang lain.
- ID legacy bukan UUID lowercase mendapat `EV-L` + encoding hex UTF-8 dari seluruh ID, agar tetap injective tanpa mengganti primary key. Tidak ada kasus ini pada 203 barang tersedia yang diaudit. Format tersebut bisa panjang dan bukan format utama.
- Indeks unik dan trigger bekerja dalam transaksi database yang sama, termasuk dua perubahan stok/publikasi bersamaan. Indeks memakai kode yang sudah diterbitkan pada semua status, termasuk Sampah. Trigger menolak pengubahan/pengosongan kode terbit.
- Trigger hanya menulis kolom kode. Harga, stok, status pesanan, media dan primary key tidak diubah oleh penetapan kode. Logika stok/Reserve tetap milik fungsi lama; trigger pelepasan Reserve hanya melengkapi kode jika barang tanpa kode kembali tersedia.
- Tidak ada query HTTP database per produk saat mencari/menampilkan kode. Pencarian tetap memakai snapshot dan matcher katalog existing; indeks tambahan dipakai untuk keunikan penetapan kode, bukan membangun mesin pencarian baru.

Hanya file migrasi baru dibuat. Semua migrasi lama tetap byte-for-byte. Rilis wajib memeriksa ledger/checksum dan menerapkan hanya release_0030 yang belum tercatat dalam transaksi atomik bersama pencatatan ledger, sebelum source yang membutuhkan kolom ini diaktifkan. Jangan menjalankan ulang migrasi yang sudah tercatat.

## UI dan pencarian

- Admin editor: blok **PRODUCT CODE**, **Copy Code**, **Copy IG Caption** pada Data barang.
- Daftar admin: kode kecil dan **Copy Code**, ditambah pencarian melalui field yang sama.
- Detail customer: **Product Code** dan **Copy** di dekat nama/harga. UUID panjang tidak ditampilkan sebagai label customer.
- `EV-1CCE9CA2`, `ev-1cce9ca2`, `EV1CCE9CA2` cocok dengan kode yang sama. Case tidak signifikan; separator setelah EV opsional; spasi di luar input diabaikan. Spasi di dalam kode atau separator tambahan tidak dinormalisasi.
- Pencocokan kode persis diprioritaskan daripada teks nama. Kode parsial yang dikenali sebagai input kode menghasilkan nol barang, bukan pencarian prefiks. Pencarian nama/brand/warna/ciri/alias serta filter tetap memakai jalur lama.
- Kode tidak memberikan akses baru: aturan publication, stok, warna aktif, soft-delete, SOLD/Recently Sold tetap berlaku. Produk lama SOLD tanpa kode tidak memiliki blok atau caption kode.

## Copy IG Caption

Caption menggunakan nama, fit yang dicatat, kondisi dan harga transaksi/display aktual. Variasi harga ditulis sebagai rentang; variasi kondisi dijelaskan sebagai bervariasi. Informasi kosong diarahkan ke detail website, tidak ditebak. Jika objek mempunyai pilihan warna eksplisit yang valid, hanya informasi warna tersebut dipakai; editor admin menampilkan semua warna bersamaan sehingga caption utama bersifat umum.

Caption tidak otomatis diposting. Pengelola dapat mengedit hasil salinan di Instagram. Ketika editor dirty, caption dinonaktifkan hingga perubahan disimpan; Copy Code tetap tersedia karena identitas tidak berubah. Produk tanpa stok yang dapat dibeli tidak ditawarkan caption jual. Jadwal yang belum dibuka dicantumkan saat ada.

Clipboard menggunakan `modules/order/clipboard.ts` yang sudah ada. Jika browser menolak salin otomatis, tersedia teks read-only untuk disalin manual. Tombol berukuran sentuh minimal 44px. Tidak memakai API Instagram, AI atau exporter foto baru; Save All Photos tetap utuh.

## Validasi dan batas

Tes migrasi memakai salinan migrasi lama di direktori sementara dan database fixture; mencakup backfill barang tersedia, SOLD/draf/Sampah tidak diisi, benturan sekarang/masa depan, immutability, restock, dan idempotensi. Tes aplikasi mencakup pembuatan draf aktual, pencarian case/separator/parsial, visibilitas, pencarian lama, multicolor, isi caption dan rendering kontrol.

Browser lokal pada 390×844 memverifikasi pencarian kode lowercase tanpa separator, detail, nol hasil untuk kode potong, daftar admin, Copy Code yang hanya menyalin kode di Chrome, caption multicolor dengan rentang dan kondisi berbeda, serta caption dirty dinonaktifkan. Clipboard browser dalam Codex tidak dapat dikonfirmasi melalui API bacanya; pemeriksaan isi clipboard yang berhasil dilakukan di Chrome desktop.

Belum diuji pada iPhone Safari fisik. Hasil tes/build final dan daftar file tersedia pada laporan implementasi. Tes order/payment dan Telegram memakai fixture terisolasi; tidak dilakukan transaksi atau pesan produksi untuk pengujian. Aktivasi produksi mengikuti persetujuan rilis pemilik dan diverifikasi pada laporan rilis terpisah.
