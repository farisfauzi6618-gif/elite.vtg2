# Customer Reviews V1

Implementasi lokal berdasarkan produksi `9b29be9` (13 Desember 2026, Australia/Sydney). Belum dirilis ke produksi. Tidak menambah paket, environment variable, WhatsApp API, scheduler, atau pemrosesan AI.

## Halaman

- Homepage: **Words From Our Customers**, maksimal empat review publik; pilihan posisi admin 1–4 lebih dulu, lalu yang terbaru. Tidak mengurutkan rating. Jika belum ada review nyata yang berizin dan dipublikasikan, section disembunyikan. Tidak mengisi jumlah minimum dengan data contoh.
- `/reviews`: semua review publik, 20 per halaman.
- `/review#<capability>`: form pelanggan tanpa login. Token pada fragment tidak ikut request URL, referrer atau analytics. Rating wajib 1–5; komentar dan nama tampilan opsional; alias default “Customer ELITE”, bukan nama dari order. Izin publikasi opsional dan tidak dicentang otomatis.
- `/admin/customer-reviews`: khusus akun pemilik/pengelola penuh yang sudah memakai sesi owner existing. Akun editor katalog tidak mendapat akses. Menu **Customer Reviews** tersedia di navigasi admin.

## Cara pengelola memakai

### Testimoni WhatsApp / Instagram lama

1. Buka **Tambah testimoni lama**. Salin teks asli dan gunakan alias yang telah disepakati.
2. Pilih sumber dan tanggal sebenarnya. Biarkan rating kosong jika pelanggan tidak memberikan bintang.
3. Screenshot bukti internal bersifat opsional. File JPG/PNG/WebP maksimal 4 MB dan 16 juta piksel; disimpan sebagai file privat di storage existing. Bukti tidak menjadi foto katalog atau URL publik.
4. Catat izin publikasi hanya jika memang diberikan pelanggan. Tanpa izin, testimoni tetap privat.
5. Review kartu yang tersimpan; isi alasan tindakan dan centang pemeriksaan data pribadi sebelum **Publish**.

Jika testimoni berhasil disimpan tetapi unggahan bukti gagal, UI menyatakan keduanya secara terpisah. Upload ulang dari kartu tanpa membuat testimoni baru.

### Review baru terkait order

1. Masukkan invoice di panel **Minta review pelanggan** lalu **Periksa order**.
2. Catat izin pelanggan untuk dihubungi lewat WhatsApp mengenai review. Ini bukan izin checkout dan bukan izin publikasi. Catat dasar izin, bukan menyalin nomor HP/alamat pelanggan ke catatan.
3. Sistem menerima tracking cached dengan stage `delivered` hanya bila resi cocok, sudah diperiksa, dan shipment merupakan production. Label atau resi baru tidak cukup. Untuk pengiriman manual, pengelola harus memeriksa bahwa pelanggan benar-benar menerima paket, kemudian mencatat tanggal dan dasar konfirmasinya. Ini tidak mengubah status transaksi/pengiriman.
4. Order wajib `submitted`, `payment_confirmed`, memiliki bukti dan waktu konfirmasi, nilai positif, serta stok checkout sudah applied jika terkait katalog. Reserve harus `PAID`; DP pertama belum memenuhi syarat.
5. **Simpan catatan izin**, lalu **Send Review Request**. Sistem menyimpan satu permintaan, membuat token acak 32 byte, lalu membuka draft WhatsApp. Pengelola sendiri memeriksa dan menekan Kirim di WhatsApp. Tidak ada request backend ke WhatsApp atau pesan otomatis.
6. “Draft sudah pernah disiapkan” tidak berarti pesan benar-benar terkirim. Sistem tidak menyiapkan link kedua, termasuk saat link lama kedaluwarsa. Fallback di layar hanya membuka draft yang sama bila popup diblokir. Bila respons pertama hilang setelah server menyimpannya, sistem tetap menahan undangan ulang; jangan menganggapnya sebagai bukti terkirim. V1 sengaja tidak memiliki reminder/reissue otomatis.
7. Link berlaku 30 hari, satu review per order. Pelanggan dapat mengirim feedback privat. Review berizin masuk pending; tidak langsung published.

## Moderasi

- Original komentar/rating pelanggan tidak bisa diedit oleh endpoint moderasi. Tidak ada tombol untuk memperbaiki sentimen atau mengganti rating pelanggan.
- Rating rendah bukan alasan penolakan. Pilihan kategori: data pribadi, spam, duplikat, permintaan pelanggan, atau bukan ulasan pengalaman belanja. Semua tindakan mencatat alasan dan actor dalam audit.
- Publikasi memerlukan izin dan pemeriksaan manusia atas alias, komentar serta balasan. Detektor tambahan memblokir pola umum email, nomor panjang dan URL; ini bukan jaminan otomatis semua alamat/data pribadi terdeteksi. Jika komentar mengandung PII, biarkan privat dan hubungi pelanggan untuk penanganan; jangan mengarang versi review baru.
- Izin review order hanya diberikan pelanggan, bukan admin. Pengelola dapat mencabut izin; untuk testimoni historis, pengelola dapat mencatat izin baru dengan bukti/dasar.
- Balasan hanya tampil bersama review publik. Tidak mengirim DM/WhatsApp balasan otomatis.
- Pelanggan dapat **Tarik izin publikasi** melalui link selama berlaku. Setelah kedaluwarsa, pelanggan dapat meminta tim ELITE mencabutnya dari dashboard. Pencabutan menghapus slot homepage dan menghalangi pembacaan publik berikutnya; konten yang sebelumnya sudah dilihat/disalin bukan sesuatu yang bisa dihapus otomatis dari perangkat lain.
- Perubahan moderasi memakai revision sehingga isian lama tidak menimpa tindakan pengelola lain.
- Badge **Verified Purchase** dihitung ulang dari order valid; tidak dapat ditambahkan ke testimoni historis. Bila order kemudian tidak valid, review order tidak ditampilkan publik.

## Data dan keamanan

Migrasi baru: `release_0033_customer_reviews.sql`, tanpa mengubah migrasi lama atau tabel checkout/stok/Reserve.

- `customer_review_requests`: order unik, catatan izin komunikasi dan penerimaan, hash token unik, masa berlaku, waktu draft disiapkan dan pencabutan. Token mentah hanya dikembalikan sekali ketika draft disiapkan; tidak disimpan di database.
- `customer_reviews`: sumber, hubungan order unik untuk review order, teks asli, alias, rating nullable, izin publikasi, status, posisi homepage, balasan serta pointer bukti privat.
- `customer_review_audit`: tindakan, alasan dan actor; tidak dipublikasikan.

Semua query berparameter. Mutasi memakai transaksi libSQL; link/order/payment/delivery/consent diperiksa ulang saat submit. API admin mengecek sesi owner pada tiap request, bukan hanya layout. Mutasi memerlukan same-origin. Input dan ukuran body dibatasi; rate limit memakai mekanisme existing. Screenshot hanya dapat diunduh melalui endpoint admin terautentikasi dengan `private, no-store`, attachment dan `nosniff`. Screenshot yang diganti tidak otomatis dihapus; penghapusan/retensi memerlukan keputusan pemilik. Tidak ada endpoint publik yang mengembalikan invoice, kontak, alamat, token, consent notes atau storage keys.

Homepage memakai Server Component dalam Suspense dan satu query terbatas empat review. Tidak ada carousel, polling review, font/gambar eksternal baru, atau request per kartu. Kegagalan pembacaan section tidak menggagalkan belanja. Halaman review dinamis; tidak menambahkan cache lintas request agar pencabutan izin tidak tertahan cache fitur ini. Dampak biaya produksi belum diukur.

## Verifikasi dan aktivasi

Tes khusus: `tests/customer-reviews.test.mjs` memakai database/storage sementara, melarang network, dan mencakup token, consent, konkurensi, rating null, kritik, XSS, PII, permission, upload privat dan pagination. Browser fixture meliputi homepage 320/390/430/1440, halaman seluruh review, form tanpa login, pergantian hash link pada tab sama, moderasi, pencabutan izin dan draft WhatsApp yang dicegat. Screenshot diberi nama SIMULASI dan bukan review pelanggan nyata.

Sebelum rilis, pemilik perlu menyetujui deployment dan penerapan migrasi baru. Cocokkan checkout/commit produksi, periksa ledger/checksum seluruh migrasi existing; terapkan hanya migrasi baru yang benar-benar pending melalui runner existing. Jangan mengulang manual migrasi release_0001–0032. Verifikasi UI kosong tanpa memasukkan review dummy ke produksi. Migrasi ini belum dijalankan terhadap Turso produksi selama implementasi.

Native iPhone/Safari, popup WhatsApp di iOS, review pelanggan sungguhan, serta live biaya Vercel/Turso belum diuji. Pengujian browser menggunakan Chrome dan fixture lokal terisolasi. Deployment produksi tetap utuh selama pengembangan ini.
