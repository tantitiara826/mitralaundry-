USE proyek_mitralaundry;

ALTER TABLE laundry
  ADD COLUMN status_operasional ENUM('buka', 'tutup_sementara')
    NOT NULL DEFAULT 'buka' AFTER status_verifikasi;
