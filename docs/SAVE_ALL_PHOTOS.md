# Save All Photos di Admin Katalog

Implementasi 26 November 2026. Status rilis dicatat pada laporan deployment. Penyimpanan ke Photos melalui iPhone Safari fisik belum terverifikasi.

## Cara menggunakan

1. Login sebagai pemilik atau tim katalog, buka barang di `/admin/katalog`.
2. Pada **Foto produk**, tekan **Save All Photos (X)**. Tunggu jumlah foto selesai disiapkan.
3. Tekan **Save X Photos**. Tindakan kedua memanggil Web Share API langsung dari klik, tanpa download/konversi di antara klik dan pemanggilan share.
4. Pada iPhone, pilih **Save Images / Simpan Gambar** jika tersedia di Share Sheet. Periksa hasilnya di aplikasi Photos.

Untuk satu foto, tombol siap berbunyi **Save 1 Photo**. Website tidak bisa memilih tindakan Share Sheet atau memastikan bahwa pengguna sudah menyimpan foto. Promise `navigator.share()` selesai juga bukan bukti foto masuk ke Photos.

Pada barang multicolor, setiap galeri warna mempunyai tombol sendiri. Tombol dalam warna Navy mengambil galeri Navy saja, sesuai urutan yang tampil; tidak mengambil Cream. Tombol di bagian Foto produk mengikuti galeri bagian tersebut dan menjelaskan bahwa galeri warna disimpan terpisah. Ekspor tidak menyimpan perubahan editor secara otomatis.

## Implementasi dan penggunaan ulang

- `components/admin-photo-export.tsx`: satu komponen tombol dengan tahap persiapan, siap, menunggu share, batal, error dan unsupported. Dipasang pada editor produk dan editor warna yang sudah ada.
- `modules/catalog/photo-export-client.ts`: mengumpulkan File secara berurutan, mengatur pembatalan, deadline, batas memori dan penguncian klik berulang. Hanya satu galeri mempertahankan batch siap pada satu waktu; pindah barang/galeri atau menyiapkan batch lain melepas batch sebelumnya.
- `modules/catalog/product-share.ts`: helper file sharing yang juga digunakan oleh Instagram Story diperluas menjadi `shareImageFiles`; wrapper Story mempertahankan perilaku dan judul sebelumnya.
- `app/api/photos/[key]/route.ts`: jalur foto existing mendapat mode `?export=ios`. Setiap request ekspor mewajibkan `requireAdmin`, termasuk foto yang sudah terbit. Izin tim mengikuti `teamIdentity`; sesi yang dicabut tidak dapat mengambil file baru.
- `modules/catalog/photo-export.ts`: hanya key UUID yang tercatat pada tabel `photos`, memakai `bucket()`/Vercel Blob privat yang sama. Tidak menerima URL bebas atau key bukti/QRIS. Tidak membuat objek Blob baru atau mengubah sumber.
- JPG/PNG dipertahankan byte-for-byte. WebP dikonversi menjadi JPG kualitas 95, tanpa resize/crop/watermark, dengan orientasi diterapkan dan transparansi menjadi putih. Format lain/animasi ditolak secara jelas.
- Thumbnail `thumb/card` dan galeri original viewer tetap memakai mekanisme lama. Parameter ekspor tidak dapat digabungkan dengan `size`.

## Batas aman

- Maksimal 17 foto per galeri, mengikuti batas existing.
- Maksimal 4 MiB per hasil ekspor, supaya respons tetap di bawah batas payload server. Sumber legacy lebih besar dapat ditolak dengan pesan ukuran; sumber tidak diubah untuk memaksakan ekspor.
- Maksimal 48 MiB untuk batch. File dibaca satu per satu; tidak mendekode seluruh galeri ke canvas di iPhone. Karena satu file dibaca sebelum pemeriksaan total, puncak byte batch bisa bertambah paling banyak satu file terbatas sebelum dibersihkan.
- Sumber maksimal 8 MiB dan 64 MP saat dibaca server; format/metadata diperiksa. Konversi WebP terjadi di server, satu foto per request.
- Deadline 30 detik per foto; persiapan dapat dibatalkan. Kegagalan satu foto membatalkan batch, tidak membagikan galeri parsial diam-diam.
- Response ekspor `private, no-store`, `nosniff`, `Cross-Origin-Resource-Policy: same-origin`, tanpa URL Blob publik atau credential ke browser. Tidak ada ZIP atau download otomatis berulang.
- Browser tanpa dukungan `canShare({files})`/`share({files})` mendapat penjelasan untuk membuka Safari iPhone terbaru. Tidak ada klaim berhasil atau download pengganti otomatis.

## Hasil verifikasi

- Full regression: 791/791 tes lulus pada perubahan inti (termasuk 15 tes baru). Setelah perapian pesan/abort, 81/81 tes ekspor dan regresi media/share lulus.
- Build produksi dan TypeScript berhasil pada fixture terisolasi tanpa environment produksi.
- Lint modul/komponen baru dan route/helper share yang disentuh diperiksa tersendiri. Perbandingan baseline pada editor existing menunjukkan 30 diagnostik lama yang sama, tanpa diagnostik baru.
- Pengujian server menggunakan database lokal, JPEG/PNG/WebP valid yang dapat didekode, serta akun pemilik/tim dummy. Memeriksa sesi tanpa izin, revocation, original tidak berubah, source invalid/missing, batas ukuran, dan larangan akses objek di luar `photos`.
- Pengujian client mencakup 1/6/17 foto, urutan, nama file, pengambilan sequential, variasi warna terpisah, tidak ada foto, klik berulang, batch gagal parsial, pembatalan, dukungan multi-file tidak tersedia, batas byte, serta pelepasan batch lama.
- Browser lokal viewport 390×844: persiapan 1/6/17 foto mencapai tombol siap; galeri Navy hanya menyiapkan 3 foto Navy. Tombol 44px dan tidak menambah horizontal overflow pada sampel. Tidak ada transaksi/pesan produksi.
- Pemanggilan share dicoba pada browser dalam Codex. Promise native belum memberi hasil penyimpanan yang dapat dipastikan; halaman lokal dimuat ulang untuk melepaskan keadaan uji. Ini bukan bukti Save Images berhasil pada iPhone.

## Acceptance test iPhone yang masih harus dilakukan

Gunakan build berisi fitur ini melalui HTTPS pada lingkungan uji yang disetujui. `localhost` Mac tidak dapat dipakai sebagai alamat localhost iPhone; browser viewport desktop juga bukan iPhone fisik.

1. Pada Safari iPhone, login dan buka produk fixture 1, 6, serta 17 foto; coba **Save All Photos**, lalu **Save X Photos**.
2. Pastikan Share Sheet muncul dari klik kedua. Pilih **Save Images / Simpan Gambar** dan periksa jumlah, foto, orientasi, rasio, detail dan urutan input di Photos. Urutan tampilan akhir Photos dapat dipengaruhi metadata dan pengaturan iOS.
3. Pada multicolor, ekspor satu warna dan pastikan tidak ada foto warna lain.
4. Tutup Share Sheet tanpa menyimpan; pastikan website tidak mengklaim tersimpan dan dapat dicoba lagi tanpa mengunduh ulang.
5. Periksa jaringan lambat/putus, foto hilang, sesi kedaluwarsa, serta galeri mendekati batas ukuran. Jangan gunakan order, foto pembayaran atau data pelanggan untuk uji.
6. Periksa bahwa upload, edit foto, ganti foto utama, hapus dari galeri, simpan draf dan publish masih berfungsi pada fixture.

Fitur belum memenuhi acceptance end-to-end bisnis sampai penyimpanan sekaligus ke Photos benar-benar diuji pada iPhone fisik. Deployment produksi membutuhkan persetujuan owner terpisah.

## Rujukan perilaku browser

[WebKit User Activation API](https://webkit.org/blog/13862/the-user-activation-api/) menjelaskan mengapa proses download asynchronous bisa menghabiskan aktivasi klik sebelum native share. Pemisahan persiapan dan klik berbagi mengikuti batas tersebut. [Web Share API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Share_API) menjelaskan pemeriksaan `canShare` dan pemanggilan `share`.
