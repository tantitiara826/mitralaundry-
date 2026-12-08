# MitraLaundry

Aplikasi web untuk membantu pengurus masjid dan mushola menemukan laundry resmi yang menangani perlengkapan ibadah. Frontend React/Tailwind dan API Express dijalankan sebagai dua aplikasi terpisah; penyimpanan menggunakan MySQL 8.4.3.

## Fitur MVP

- **Takmir:** daftar/masuk, pencarian mitra berdasarkan titik pada peta atau GPS, filter layanan/nama, jarak terdekat, katalog harga per satuan, pemesanan beberapa layanan dari satu laundry, catatan, pembatalan sebelum konfirmasi, dan riwayat status.
- **Pemilik laundry:** pendaftaran yang menunggu persetujuan, pengelolaan daftar dan harga layanan, daftar pesanan masuk, serta perubahan status sesuai tahapan operasional.
- **Katalog mandiri:** pemilik dapat menambah, mengedit, mengaktifkan/menonaktifkan, dan menghapus layanan pada laundry miliknya. Layanan yang sudah tercatat di pesanan tidak dapat dihapus agar snapshot dan integritas riwayat tetap utuh; nonaktifkan layanan tersebut jika tidak ingin menawarkannya lagi.
- **Admin:** meninjau pengajuan laundry dan menyetujui/menolak mitra. Hanya laundry berstatus disetujui yang ditampilkan sebagai mitra resmi.
- **Peta dan pencarian:** Leaflet + OpenStreetMap dengan titik awal Pangkalpinang (`-2.1316, 106.1169`), pencarian nama tempat/wilayah melalui Nominatim, pilihan radius 3/5/10/25/50 km, lingkaran jangkauan di peta, dan penyaringan hasil menurut radius pilihan serta radius layanan laundry.
- **Transaksi:** total dihitung ulang di server; detail menyimpan nama layanan, kuantitas, satuan, dan harga saat pemesanan agar perubahan harga berikutnya tidak mengubah histori.
- **Antar-jemput:** pilihan layanan antar/ambil tersimpan pada pesanan, terpisah dari catatan perlengkapan.
- **Pelacakan:** status berurutan dari menunggu konfirmasi hingga selesai, dengan riwayat waktu dan pelaku perubahan.
- **Form pesanan takmir:** tersedia dari kartu mitra dan tab “Pesanan saya”; memilih mitra terverifikasi dan layanan aktifnya, jumlah/berat, opsi antar-jemput, catatan barang, serta menghitung estimasi harga sebelum dikirim.

## Persyaratan dan setup lokal (Windows/Laragon)

Butuh Node.js 20+ (diuji dengan Node 26), npm, dan MySQL 8.4.3 yang berjalan dari Laragon. PHP/phpMyAdmin dapat digunakan untuk mengimpor skema. Siapkan dua terminal PowerShell yang terpisah.

### 1. Siapkan database dan API

1. Pastikan MySQL aktif di Laragon. Di phpMyAdmin, impor `backend/database/schema.sql`. Skema ini ditujukan untuk database pengembangan baru bernama `proyek_mitralaundry`.
   Untuk database yang sudah berisi tabel dan data, jangan impor ulang seluruh skema; jalankan migrasi satu kali yang relevan: `backend/database/migrations/20261206_add_antar_jemput_to_pesanan.sql`, `backend/database/migrations/20261207_add_instagram_to_laundry.sql`, dan `backend/database/migrations/20261208_add_laundry_operational_status.sql`.
2. Pada **Terminal 1**:

   ```powershell
   cd C:\laragon\www\mitralaundry-\backend
   npm install
   Copy-Item .env.example .env
   ```

3. Edit `backend/.env`: isi koneksi MySQL setempat dan ganti `JWT_SECRET` dengan nilai acak minimal 24 karakter. Atur `SEED_PASSWORD` ke kata sandi lokal minimal 8 karakter.
4. Di Terminal 1, buat akun dan data contoh, lalu jalankan API:

   ```powershell
   npm run seed
   npm run dev
   ```

   API tersedia di `http://localhost:4000`. Seed membuat admin (`080000000001`), takmir (`080000000002`), dan pemilik laundry (`080000000003`); ketiganya memakai `SEED_PASSWORD`. Data contoh berada di Jakarta Pusat. Jangan gunakan akun/demo password tersebut untuk deployment.

### 2. Jalankan aplikasi web

Pada **Terminal 2**:

```powershell
cd C:\laragon\www\mitralaundry-\frontend
npm install
Copy-Item .env.example .env
npm run dev
```

Buka URL yang ditampilkan Vite (umumnya `http://localhost:5173`). Ubah `VITE_API_URL` di `frontend/.env` bila API berjalan di alamat lain. Akses geolokasi browser memerlukan izin pengguna dan konteks localhost/HTTPS; lokasi juga dapat dipilih dengan mengeklik peta atau mencari nama wilayah. Geocoding Nominatim berjalan hanya setelah pencarian manual (bukan autocomplete), dan aplikasi menampilkan atribusi OpenStreetMap. Peta memerlukan koneksi internet ke tile OpenStreetMap dan menampilkan atribusi sesuai ketentuan penyedia tile.

### Pemeriksaan

```powershell
cd C:\laragon\www\mitralaundry-\backend
npm test
```

```powershell
cd C:\laragon\www\mitralaundry-\frontend
npm run build
```

## Evaluasi skema awal

Tabel `pengguna`, `masjid`, `laundry`, `layanan`, dan `pesanan` dari proposal sudah tepat sebagai kerangka domain; foreign key dasarnya juga menggambarkan hubungan utama. Dump SQL awal belum cukup untuk semua fitur dan perlu dilengkapi:

| Kebutuhan | Kesenjangan pada skema awal | Implementasi |
|---|---|---|
| Pencarian lokasi | Kolom `POINT SRID 4326` ada, tetapi belum ada indeks spasial dan aturan urutan axis | `SPATIAL INDEX` pada lokasi masjid/laundry; masukan WKT memakai `axis-order=long-lat` |
| Jangkauan dan mitra resmi | Radius layanan ada, namun belum ada status kelayakan tampil | `area_layanan` dalam km dan `status_verifikasi`; hanya status `disetujui` masuk direktori |
| Pengguna dan akses | Tidak ada hash kata sandi atau admin | Hash bcrypt dan peran takmir/pemilik laundry/admin |
| Pemesanan multi-layanan | Pesanan hanya menunjuk satu layanan, tanpa kuantitas | `detail_pesanan` menghubungkan beberapa layanan pada satu pesanan dan memvalidasi setiap layanan berasal dari laundry yang sama |
| Harga transaksi | Total saja tidak menjelaskan dasar tagihan saat harga berubah | Kuantitas, satuan, nama, harga satuan, subtotal snapshot, dan total dihitung server |
| Pemantauan | Status awal hanya diproses/selesai/dibatalkan, tanpa riwayat | Tahapan konfirmasi sampai selesai serta `riwayat_status_pesanan` |
| Integritas historis | Relasi lama mengizinkan `id_layanan` tidak cocok dengan `id_laundry` pada pesanan | Detail memakai foreign key gabungan ke pesanan dan layanan dengan `id_laundry` yang sama; penghapusan data yang sudah dipakai dibatasi |

`backend/database/schema.sql` adalah skema target untuk database baru. Jika database lokal sudah berisi dump lama atau data operasional, **jangan** mengimpor skema ini dengan harapan tabel `IF NOT EXISTS` akan mengubah struktur lama; buat backup dan lakukan migrasi terencana sebelum menghubungkan aplikasi. Geometri lama perlu dipastikan benar-benar memakai longitude/latitude dan SRID 4326 sebelum dipakai.

Layanan dibaca lewat relasi `layanan.id_laundry = laundry.id_laundry` dan hanya `aktif = 1` yang ditampilkan/ditawarkan. Endpoint direktori menormalisasi tipe ID sebelum mengelompokkan layanan, dan `/api/laundries/verified` menyediakan mitra terverifikasi beserta layanan aktif untuk form pesanan. Bila kartu mitra tetap kosong, periksa relasi data tanpa mengubahnya secara otomatis:

```sql
SELECT l.id_laundry, l.nama_laundry, l.status_verifikasi,
       COUNT(s.id_layanan) AS jumlah_layanan,
       SUM(CASE WHEN s.aktif = 1 THEN 1 ELSE 0 END) AS jumlah_layanan_aktif
FROM laundry l
LEFT JOIN layanan s ON s.id_laundry = l.id_laundry
GROUP BY l.id_laundry, l.nama_laundry, l.status_verifikasi;
```

Pastikan layanan yang dimaksud benar-benar menunjuk `id_laundry` mitra yang tepat dan status `aktif` bernilai `1`. Jangan mengganti `id_laundry` dengan tebakan: tiap layanan/harga milik mitra tertentu.

API katalog mewajibkan peran `pemilik_laundry` untuk `POST`, `PATCH`, dan `DELETE`, dan selalu memakai `id_laundry` dari akun terautentikasi (bukan nilai dari payload). Endpoint mitra terverifikasi hanya menyertakan layanan `aktif = 1`, sedangkan `GET /api/services?laundryId=...` untuk dashboard pemilik menampilkan layanan aktif dan nonaktif milik sendiri.

## Efisiensi pencarian dan cara evaluasi

Kueri direktori pertama-tama menyaring kandidat di bounding box menggunakan `MBRContains` yang dapat memanfaatkan `SPATIAL INDEX`, lalu menghitung jarak geodesik dengan `ST_Distance_Sphere`. Hasil wajib berada di radius pencarian dan di dalam radius layanan laundry, kemudian diurutkan menurut jarak lurus. Untuk lokasi dekat garis tanggal atau kutub, penyaring bounding box dilewati agar hasil tidak terbuang; jarak tepat tetap menjadi filter. Penyaringan layanan memakai pencocokan nama lintas mitra di `EXISTS`, sehingga hasil cocok tidak terbatas ke ID layanan milik satu laundry dan tidak menggandakan baris.

Indeks spasial menghindari penghitungan jarak untuk seluruh mitra pada area biasa, tetapi tidak menjamin waktu tertentu untuk setiap ukuran data. Ukur dengan dataset uji yang bertambah (misalnya 1 ribu, 10 ribu, dan 100 ribu lokasi), catat `EXPLAIN ANALYZE` dan waktu respons p50/p95 untuk kueri berindeks, lalu bandingkan dengan baseline yang meniadakan predikat `MBRContains`. Pastikan rencana kueri memakai indeks spasial dan hasil kedua pendekatan identik; jangan menyimpulkan angka performa sebelum pengujian di mesin target. Untuk skala besar, pertimbangkan pagination, pembatasan hasil, full-text/prefix search nama/alamat (pencarian `%teks%` saat ini tidak memanfaatkan B-tree), cache hasil yang aman, dan metrik API.

Jarak adalah jarak garis lurus, bukan waktu/jarak tempuh di jalan. Kecocokan radius juga mengasumsikan alamat dan titik koordinat laundry akurat. Area layanan dimodelkan sebagai radius, bukan polygon; jika batas operasional mengikuti kecamatan/jalan, perlu model geometri area tersendiri.

## Dampak operasional

- **Takmir:** mengurangi pencarian manual/telepon awal, membandingkan layanan dan satuan harga, serta melihat tahapan dan histori pesanan. Tetap perlu konfirmasi kapasitas, jadwal, dan mekanisme serah-terima langsung dengan laundry.
- **Pemilik laundry:** satu daftar pesanan dan katalog harga, mengurangi kekeliruan nominal melalui snapshot, serta memperjelas status yang perlu ditindaklanjuti. Perubahan status tetap bergantung pada disiplin pembaruan operator.
- **Admin:** persetujuan mengurangi listing mitra yang belum diperiksa, tetapi keputusan “resmi” memerlukan proses verifikasi manusia (misalnya identitas usaha, alamat, dan kontak); aplikasi belum memverifikasi dokumen otomatis.
- **Organisasi:** koordinat, kontak, dan nomor HP merupakan data pribadi/operasional. Batasi akun database, akses admin, backup, dan retensi sesuai kebijakan; prototipe ini belum mencakup pembayaran, notifikasi otomatis, pickup/delivery, atau kebijakan privasi produksi.
