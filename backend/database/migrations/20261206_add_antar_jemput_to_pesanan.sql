USE proyek_mitralaundry;

ALTER TABLE pesanan
  ADD COLUMN opsi_antar_jemput ENUM(
    'tidak_perlu',
    'antar_saja',
    'jemput_saja',
    'antar_jemput'
  ) NOT NULL DEFAULT 'tidak_perlu' AFTER catatan;
