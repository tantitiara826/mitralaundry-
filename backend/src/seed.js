import 'dotenv/config';
import bcrypt from 'bcryptjs';
import pool from './db.js';
import { pointWkt } from './geo.js';

const password = process.env.SEED_PASSWORD;
if (!password || password.length < 8) {
  throw new Error('Atur SEED_PASSWORD (minimal 8 karakter) sebelum menjalankan npm run seed.');
}

const accounts = [
  { name: 'Admin MitraLaundry', phone: '080000000001', role: 'admin' },
  { name: 'Takmir Masjid Demo', phone: '080000000002', role: 'takmir' },
  { name: 'Pemilik Laundry Demo', phone: '080000000003', role: 'pemilik_laundry' },
];

try {
  const passwordHash = await bcrypt.hash(password, 12);
  const ids = {};
  for (const account of accounts) {
    const [existing] = await pool.execute(
      'SELECT id_pengguna FROM pengguna WHERE nomor_hp = ?',
      [account.phone],
    );
    if (existing[0]) {
      ids[account.role] = existing[0].id_pengguna;
      continue;
    }
    const [result] = await pool.execute(
      'INSERT INTO pengguna (nama_lengkap, nomor_hp, password_hash, peran) VALUES (?, ?, ?, ?)',
      [account.name, account.phone, passwordHash, account.role],
    );
    ids[account.role] = result.insertId;
  }

  await pool.execute(
    `INSERT INTO masjid (id_pengguna, nama_masjid, alamat, lokasi)
     VALUES (?, 'Masjid Demo', 'Jakarta Pusat', ST_GeomFromText(?, 4326, 'axis-order=long-lat'))
     ON DUPLICATE KEY UPDATE nama_masjid = VALUES(nama_masjid)`,
    [ids.takmir, pointWkt(-6.2003, 106.8451)],
  );
  await pool.execute(
    `INSERT INTO laundry (id_pengguna, nama_laundry, alamat, telepon, lokasi, area_layanan, status_verifikasi)
     VALUES (?, 'Laundry Ibadah Demo', 'Jakarta Pusat', '080000000003',
             ST_GeomFromText(?, 4326, 'axis-order=long-lat'), 15, 'disetujui')
     ON DUPLICATE KEY UPDATE nama_laundry = VALUES(nama_laundry), status_verifikasi = 'disetujui'`,
    [ids.pemilik_laundry, pointWkt(-6.205, 106.838)],
  );
  const [laundries] = await pool.execute('SELECT id_laundry FROM laundry WHERE id_pengguna = ?', [ids.pemilik_laundry]);
  const serviceRows = [
    ['Cuci karpet masjid', 12000, 'm²'],
    ['Cuci mukena', 8000, 'pcs'],
    ['Cuci sarung', 8000, 'pcs'],
    ['Cuci sajadah', 8000, 'pcs'],
    ['Cuci gorden', 15000, 'm²'],
  ];
  for (const [name, price, unit] of serviceRows) {
    await pool.execute(
      `INSERT INTO layanan (id_laundry, nama_layanan, harga, satuan)
       VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE harga = VALUES(harga), satuan = VALUES(satuan)`,
      [laundries[0].id_laundry, name, price, unit],
    );
  }
  console.log(`Data demo siap. Nomor akun: ${accounts.map((account) => account.phone).join(', ')}`);
  console.log('Kata sandi seluruh akun menggunakan nilai SEED_PASSWORD pada .env.');
} finally {
  await pool.end();
}
