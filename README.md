# MitraLaundry

Aplikasi web untuk membantu pengurus masjid dan mushola menemukan laundry resmi yang menangani perlengkapan ibadah. Frontend React/Tailwind dan API Express dijalankan sebagai dua aplikasi terpisah; penyimpanan menggunakan MySQL 8.4.3.

## Fitur MVP

- **Takmir:** daftar/masuk, pencarian mitra berdasarkan titik pada peta atau GPS, filter layanan/nama, jarak terdekat, katalog harga per satuan, pemesanan beberapa layanan dari satu laundry, catatan, pembatalan sebelum konfirmasi, dan riwayat status.
- **Pemilik laundry:** pendaftaran yang menunggu persetujuan, pengelolaan daftar dan harga layanan, daftar pesanan masuk, serta perubahan status sesuai tahapan operasional.
- **Admin:** meninjau pengajuan laundry dan menyetujui/menolak mitra. Hanya laundry berstatus disetujui yang ditampilkan sebagai mitra resmi.
- **Peta dan pencarian:** Leaflet + OpenStreetMap, titik lokasi pengguna/masjid dan laundry. Pencarian membatasi hasil menurut radius pencarian dan radius layanan masing-masing laundry.
- **Transaksi:** total dihitung ulang di server; detail menyimpan nama layanan, kuantitas, satuan, dan harga saat pemesanan agar perubahan harga berikutnya tidak mengubah histori.
- **Pelacakan:** status berurutan dari menunggu konfirmasi hingga selesai, dengan riwayat waktu dan pelaku perubahan.

## Persyaratan dan setup lokal (Windows/Laragon)

Butuh Node.js 20+ (diuji dengan Node 26), npm, dan MySQL 8.4.3 yang berjalan dari Laragon. PHP/phpMyAdmin dapat digunakan untuk mengimpor skema. Siapkan dua terminal PowerShell yang terpisah.

### 1. Siapkan database dan API

1. Pastikan MySQL aktif di Laragon. Di phpMyAdmin, impor `backend/database/schema.sql`. Skema ini ditujukan untuk database pengembangan baru bernama `proyek_mitralaundry`.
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

Buka URL yang ditampilkan Vite (umumnya `http://localhost:5173`). Ubah `VITE_API_URL` di `frontend/.env` bila API berjalan di alamat lain. Akses geolokasi browser memerlukan izin pengguna dan konteks localhost/HTTPS; lokasi juga dapat dipilih dengan mengeklik peta. Peta memerlukan koneksi internet ke tile OpenStreetMap dan menampilkan atribusi sesuai ketentuan penyedia tile.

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

## Efisiensi pencarian dan cara evaluasi

Kueri direktori pertama-tama menyaring kandidat di bounding box menggunakan `MBRContains` yang dapat memanfaatkan `SPATIAL INDEX`, lalu menghitung jarak geodesik dengan `ST_Distance_Sphere`. Hasil wajib berada di radius pencarian dan di dalam radius layanan laundry, kemudian diurutkan menurut jarak lurus. Untuk lokasi dekat garis tanggal atau kutub, penyaring bounding box dilewati agar hasil tidak terbuang; jarak tepat tetap menjadi filter. Penyaringan layanan memakai pencocokan nama lintas mitra di `EXISTS`, sehingga hasil cocok tidak terbatas ke ID layanan milik satu laundry dan tidak menggandakan baris.

Indeks spasial menghindari penghitungan jarak untuk seluruh mitra pada area biasa, tetapi tidak menjamin waktu tertentu untuk setiap ukuran data. Ukur dengan dataset uji yang bertambah (misalnya 1 ribu, 10 ribu, dan 100 ribu lokasi), catat `EXPLAIN ANALYZE` dan waktu respons p50/p95 untuk kueri berindeks, lalu bandingkan dengan baseline yang meniadakan predikat `MBRContains`. Pastikan rencana kueri memakai indeks spasial dan hasil kedua pendekatan identik; jangan menyimpulkan angka performa sebelum pengujian di mesin target. Untuk skala besar, pertimbangkan pagination, pembatasan hasil, full-text/prefix search nama/alamat (pencarian `%teks%` saat ini tidak memanfaatkan B-tree), cache hasil yang aman, dan metrik API.

Jarak adalah jarak garis lurus, bukan waktu/jarak tempuh di jalan. Kecocokan radius juga mengasumsikan alamat dan titik koordinat laundry akurat. Area layanan dimodelkan sebagai radius, bukan polygon; jika batas operasional mengikuti kecamatan/jalan, perlu model geometri area tersendiri.

## Dampak operasional

- **Takmir:** mengurangi pencarian manual/telepon awal, membandingkan layanan dan satuan harga, serta melihat tahapan dan histori pesanan. Tetap perlu konfirmasi kapasitas, jadwal, dan mekanisme serah-terima langsung dengan laundry.
- **Pemilik laundry:** satu daftar pesanan dan katalog harga, mengurangi kekeliruan nominal melalui snapshot, serta memperjelas status yang perlu ditindaklanjuti. Perubahan status tetap bergantung pada disiplin pembaruan operator.
- **Admin:** persetujuan mengurangi listing mitra yang belum diperiksa, tetapi keputusan “resmi” memerlukan proses verifikasi manusia (misalnya identitas usaha, alamat, dan kontak); aplikasi belum memverifikasi dokumen otomatis.
- **Organisasi:** koordinat, kontak, dan nomor HP merupakan data pribadi/operasional. Batasi akun database, akses admin, backup, dan retensi sesuai kebijakan; prototipe ini belum mencakup pembayaran, notifikasi otomatis, pickup/delivery, atau kebijakan privasi produksi.
