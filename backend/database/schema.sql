CREATE DATABASE IF NOT EXISTS proyek_mitralaundry
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_0900_ai_ci;
USE proyek_mitralaundry;

CREATE TABLE IF NOT EXISTS pengguna (
  id_pengguna INT NOT NULL AUTO_INCREMENT,
  nama_lengkap VARCHAR(255) NOT NULL,
  nomor_hp VARCHAR(20) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  peran ENUM('takmir', 'pemilik_laundry', 'admin') NOT NULL,
  dibuat_pada TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id_pengguna),
  UNIQUE KEY uq_pengguna_nomor_hp (nomor_hp)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS masjid (
  id_masjid INT NOT NULL AUTO_INCREMENT,
  id_pengguna INT NOT NULL,
  nama_masjid VARCHAR(255) NOT NULL,
  alamat TEXT NOT NULL,
  lokasi POINT NOT NULL SRID 4326,
  dibuat_pada TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id_masjid),
  UNIQUE KEY uq_masjid_pengguna (id_pengguna),
  SPATIAL INDEX spx_masjid_lokasi (lokasi),
  CONSTRAINT fk_masjid_pengguna FOREIGN KEY (id_pengguna)
    REFERENCES pengguna (id_pengguna) ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS laundry (
  id_laundry INT NOT NULL AUTO_INCREMENT,
  id_pengguna INT NOT NULL,
  nama_laundry VARCHAR(255) NOT NULL,
  alamat TEXT NOT NULL,
  telepon VARCHAR(20) NOT NULL,
  instagram VARCHAR(255) NULL,
  lokasi POINT NOT NULL SRID 4326,
  area_layanan DECIMAL(7,2) NOT NULL COMMENT 'Radius maksimal layanan dalam KM',
  status_verifikasi ENUM('menunggu_verifikasi', 'disetujui', 'ditolak')
    NOT NULL DEFAULT 'menunggu_verifikasi',
  status_operasional ENUM('buka', 'tutup_sementara')
    NOT NULL DEFAULT 'buka',
  dibuat_pada TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id_laundry),
  UNIQUE KEY uq_laundry_pengguna (id_pengguna),
  SPATIAL INDEX spx_laundry_lokasi (lokasi),
  KEY ix_laundry_status (status_verifikasi),
  CONSTRAINT chk_laundry_area CHECK (area_layanan > 0 AND area_layanan <= 500),
  CONSTRAINT fk_laundry_pengguna FOREIGN KEY (id_pengguna)
    REFERENCES pengguna (id_pengguna) ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS layanan (
  id_layanan INT NOT NULL AUTO_INCREMENT,
  id_laundry INT NOT NULL,
  nama_layanan VARCHAR(255) NOT NULL,
  harga DECIMAL(10,2) NOT NULL,
  satuan VARCHAR(50) NOT NULL COMMENT 'Contoh: Kg, Pcs, Meter',
  aktif BOOLEAN NOT NULL DEFAULT TRUE,
  PRIMARY KEY (id_layanan),
  UNIQUE KEY uq_layanan_id_laundry (id_layanan, id_laundry),
  UNIQUE KEY uq_layanan_nama_per_laundry (id_laundry, nama_layanan),
  CONSTRAINT chk_layanan_harga CHECK (harga >= 0),
  CONSTRAINT fk_layanan_laundry FOREIGN KEY (id_laundry)
    REFERENCES laundry (id_laundry) ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS pesanan (
  id_pesanan INT NOT NULL AUTO_INCREMENT,
  id_masjid INT NOT NULL,
  id_laundry INT NOT NULL,
  tanggal_pesan DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  total_harga DECIMAL(12,2) NOT NULL,
  catatan TEXT NULL,
  opsi_antar_jemput ENUM('tidak_perlu', 'antar_saja', 'jemput_saja', 'antar_jemput')
    NOT NULL DEFAULT 'tidak_perlu',
  status ENUM(
    'menunggu_konfirmasi', 'dikonfirmasi', 'dijemput', 'diproses',
    'siap_diambil', 'selesai', 'ditolak', 'dibatalkan'
  ) NOT NULL DEFAULT 'menunggu_konfirmasi',
  PRIMARY KEY (id_pesanan),
  UNIQUE KEY uq_pesanan_laundry (id_pesanan, id_laundry),
  KEY ix_pesanan_masjid_tanggal (id_masjid, tanggal_pesan),
  KEY ix_pesanan_laundry_status (id_laundry, status),
  CONSTRAINT chk_pesanan_total CHECK (total_harga >= 0),
  CONSTRAINT fk_pesanan_masjid FOREIGN KEY (id_masjid)
    REFERENCES masjid (id_masjid) ON DELETE RESTRICT,
  CONSTRAINT fk_pesanan_laundry FOREIGN KEY (id_laundry)
    REFERENCES laundry (id_laundry) ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS detail_pesanan (
  id_detail INT NOT NULL AUTO_INCREMENT,
  id_pesanan INT NOT NULL,
  id_laundry INT NOT NULL,
  id_layanan INT NOT NULL,
  nama_layanan_snapshot VARCHAR(255) NOT NULL,
  kuantitas DECIMAL(10,2) NOT NULL,
  satuan_snapshot VARCHAR(50) NOT NULL,
  harga_satuan_snapshot DECIMAL(10,2) NOT NULL,
  subtotal DECIMAL(12,2) NOT NULL,
  PRIMARY KEY (id_detail),
  KEY ix_detail_pesanan (id_pesanan),
  CONSTRAINT chk_detail_kuantitas CHECK (kuantitas > 0),
  CONSTRAINT chk_detail_harga CHECK (harga_satuan_snapshot >= 0 AND subtotal >= 0),
  CONSTRAINT fk_detail_pesanan_laundry FOREIGN KEY (id_pesanan, id_laundry)
    REFERENCES pesanan (id_pesanan, id_laundry) ON DELETE RESTRICT,
  CONSTRAINT fk_detail_layanan_laundry FOREIGN KEY (id_layanan, id_laundry)
    REFERENCES layanan (id_layanan, id_laundry) ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS riwayat_status_pesanan (
  id_riwayat INT NOT NULL AUTO_INCREMENT,
  id_pesanan INT NOT NULL,
  id_pengguna INT NOT NULL,
  status ENUM(
    'menunggu_konfirmasi', 'dikonfirmasi', 'dijemput', 'diproses',
    'siap_diambil', 'selesai', 'ditolak', 'dibatalkan'
  ) NOT NULL,
  catatan VARCHAR(500) NULL,
  dibuat_pada TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id_riwayat),
  KEY ix_riwayat_pesanan_waktu (id_pesanan, dibuat_pada),
  CONSTRAINT fk_riwayat_pesanan FOREIGN KEY (id_pesanan)
    REFERENCES pesanan (id_pesanan) ON DELETE RESTRICT,
  CONSTRAINT fk_riwayat_pengguna FOREIGN KEY (id_pengguna)
    REFERENCES pengguna (id_pengguna) ON DELETE RESTRICT
) ENGINE=InnoDB;
