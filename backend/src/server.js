import 'dotenv/config';
import bcrypt from 'bcryptjs';
import cors from 'cors';
import express from 'express';
import jwt from 'jsonwebtoken';
import pool from './db.js';
import { pointWkt, searchBoundsWkt, validCoordinates } from './geo.js';
import { groupServicesByLaundryId } from './services.js';

const app = express();
const port = Number(process.env.PORT || 4000);
const statuses = [
  'menunggu_konfirmasi',
  'dikonfirmasi',
  'dijemput',
  'diproses',
  'siap_diambil',
  'selesai',
  'ditolak',
  'dibatalkan',
];
const transitions = {
  menunggu_konfirmasi: ['dikonfirmasi', 'ditolak'],
  dikonfirmasi: ['dijemput', 'diproses'],
  dijemput: ['diproses'],
  diproses: ['siap_diambil'],
  siap_diambil: ['selesai'],
};
let laundryInstagramColumnExists;

app.use(cors({ origin: process.env.CLIENT_ORIGIN?.split(',') || 'http://localhost:5173' }));
app.use(express.json({ limit: '1mb' }));

async function laundryInstagramSelect(alias, resultAlias) {
  if (!laundryInstagramColumnExists) {
    laundryInstagramColumnExists = pool.execute(
      `SELECT 1
       FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE()
         AND TABLE_NAME = 'laundry'
         AND COLUMN_NAME = 'instagram'
       LIMIT 1`,
    ).then(([rows]) => rows.length > 0).catch((error) => {
      laundryInstagramColumnExists = undefined;
      throw error;
    });
  }
  const exists = await laundryInstagramColumnExists;
  return exists ? `${alias}.instagram AS ${resultAlias}` : `NULL AS ${resultAlias}`;
}

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function requireAuth(req, _res, next) {
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
  if (!token) return next(httpError(401, 'Silakan masuk terlebih dahulu.'));
  let claims;
  try {
    claims = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return next(httpError(401, 'Sesi tidak valid atau telah berakhir.'));
  }
  publicUser(claims.id_pengguna).then((user) => {
    if (!user) return next(httpError(401, 'Akun tidak ditemukan.'));
    req.user = user;
    return next();
  }, next);
}

function requireRole(...roles) {
  return (req, _res, next) => {
    if (!roles.includes(req.user.peran)) return next(httpError(403, 'Akses tidak diizinkan.'));
    return next();
  };
}

function signIn(user) {
  const token = jwt.sign(
    { id_pengguna: user.id_pengguna, peran: user.peran },
    process.env.JWT_SECRET,
    { expiresIn: '12h' },
  );
  return { token, user };
}

async function publicUser(id) {
  const instagramSelect = await laundryInstagramSelect('l', 'instagram_laundry');
  const [rows] = await pool.execute(
    `SELECT p.id_pengguna, p.nama_lengkap, p.nomor_hp, p.peran,
            m.id_masjid, m.nama_masjid, m.alamat AS alamat_masjid,
            ST_Longitude(m.lokasi) AS lng_masjid, ST_Latitude(m.lokasi) AS lat_masjid,
            l.id_laundry, l.nama_laundry, l.alamat AS alamat_laundry,
            l.telepon AS telepon_laundry, ${instagramSelect},
            l.area_layanan, l.status_verifikasi, l.status_operasional
     FROM pengguna p
     LEFT JOIN masjid m ON m.id_pengguna = p.id_pengguna
     LEFT JOIN laundry l ON l.id_pengguna = p.id_pengguna
     WHERE p.id_pengguna = ?`,
    [id],
  );
  return rows[0] || null;
}

async function activeServicesByLaundryIds(laundryIds) {
  if (!laundryIds.length) return new Map();

  const [services] = await pool.query(
    `SELECT id_layanan, id_laundry, nama_layanan, harga, satuan
     FROM layanan
     WHERE aktif = TRUE AND id_laundry IN (${laundryIds.map(() => '?').join(',')})
     ORDER BY nama_layanan`,
    laundryIds,
  );
  return groupServicesByLaundryId(laundryIds, services);
}

function attachServices(laundries, serviceMap) {
  return laundries.map((laundry) => ({
    ...laundry,
    layanan: serviceMap.get(String(laundry.id_laundry)) || [],
  }));
}

app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));

app.post('/api/auth/register', asyncRoute(async (req, res) => {
  const { nama_lengkap, nomor_hp, password, peran, nama_entitas, alamat, lat, lng, area_layanan } = req.body;
  if (!nama_lengkap || !nomor_hp || !password || !['takmir', 'pemilik_laundry'].includes(peran) ||
      !nama_entitas || !alamat || lat === '' || lng === '' ||
      !validCoordinates(Number(lat), Number(lng)) ||
      (peran === 'pemilik_laundry' && (!Number.isFinite(Number(area_layanan)) || Number(area_layanan) <= 0))) {
    throw httpError(400, 'Lengkapi data akun, lokasi, dan radius layanan yang valid.');
  }
  if (String(password).length < 8) throw httpError(400, 'Kata sandi minimal 8 karakter.');
  if (Buffer.byteLength(String(password), 'utf8') > 72) {
    throw httpError(400, 'Kata sandi tidak boleh lebih dari 72 byte.');
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [userResult] = await connection.execute(
      'INSERT INTO pengguna (nama_lengkap, nomor_hp, password_hash, peran) VALUES (?, ?, ?, ?)',
      [nama_lengkap.trim(), nomor_hp.trim(), await bcrypt.hash(password, 12), peran],
    );
    if (peran === 'takmir') {
      await connection.execute(
        `INSERT INTO masjid (id_pengguna, nama_masjid, alamat, lokasi)
         VALUES (?, ?, ?, ST_GeomFromText(?, 4326, 'axis-order=long-lat'))`,
        [userResult.insertId, nama_entitas.trim(), alamat.trim(), pointWkt(Number(lat), Number(lng))],
      );
    } else {
      await connection.execute(
        `INSERT INTO laundry
           (id_pengguna, nama_laundry, alamat, telepon, lokasi, area_layanan, status_verifikasi)
         VALUES (?, ?, ?, ?, ST_GeomFromText(?, 4326, 'axis-order=long-lat'), ?, 'menunggu_verifikasi')`,
        [userResult.insertId, nama_entitas.trim(), alamat.trim(), nomor_hp.trim(),
          pointWkt(Number(lat), Number(lng)), Number(area_layanan)],
      );
    }
    await connection.commit();
    res.status(201).json(signIn(await publicUser(userResult.insertId)));
  } catch (error) {
    await connection.rollback();
    if (error.code === 'ER_DUP_ENTRY') throw httpError(409, 'Nomor HP sudah terdaftar.');
    throw error;
  } finally {
    connection.release();
  }
}));

app.post('/api/auth/login', asyncRoute(async (req, res) => {
  const { nomor_hp, password } = req.body;
  if (!nomor_hp || !password) throw httpError(400, 'Nomor HP dan kata sandi wajib diisi.');
  const [rows] = await pool.execute('SELECT id_pengguna, password_hash FROM pengguna WHERE nomor_hp = ?', [nomor_hp.trim()]);
  if (!rows[0] || !rows[0].password_hash || !(await bcrypt.compare(password, rows[0].password_hash))) {
    throw httpError(401, 'Nomor HP atau kata sandi salah.');
  }
  res.json(signIn(await publicUser(rows[0].id_pengguna)));
}));

app.get('/api/auth/me', requireAuth, asyncRoute(async (req, res) => {
  const user = await publicUser(req.user.id_pengguna);
  if (!user) throw httpError(401, 'Akun tidak ditemukan.');
  res.json({ user });
}));

app.get('/api/laundries', asyncRoute(async (req, res) => {
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  const radiusKm = Math.min(Math.max(Number(req.query.radiusKm || 50), 1), 500);
  if (!validCoordinates(lat, lng)) throw httpError(400, 'Tentukan latitude dan longitude yang valid.');
  const origin = pointWkt(lat, lng);
  const bounds = searchBoundsWkt(lat, lng, radiusKm);
  const where = [
    "l.status_verifikasi = 'disetujui'",
    "ST_Distance_Sphere(l.lokasi, ST_GeomFromText(?, 4326, 'axis-order=long-lat')) <= l.area_layanan * 1000",
    "ST_Distance_Sphere(l.lokasi, ST_GeomFromText(?, 4326, 'axis-order=long-lat')) <= ? * 1000",
  ];
  const params = [origin, origin, radiusKm];
  if (bounds) {
    where.unshift("MBRContains(ST_GeomFromText(?, 4326, 'axis-order=long-lat'), l.lokasi)");
    params.unshift(bounds);
  }
  if (req.query.service) {
    where.push('EXISTS (SELECT 1 FROM layanan x WHERE x.id_laundry = l.id_laundry AND x.nama_layanan = ? AND x.aktif = TRUE)');
    params.push(String(req.query.service).slice(0, 255));
  }
  if (req.query.q) {
    where.push('(l.nama_laundry LIKE ? OR l.alamat LIKE ?)');
    params.push(`%${req.query.q}%`, `%${req.query.q}%`);
  }

  const instagramSelect = await laundryInstagramSelect('l', 'instagram');
  const [rows] = await pool.execute(
    `SELECT l.id_laundry, l.nama_laundry, l.alamat, l.telepon, ${instagramSelect},
            l.area_layanan, l.status_operasional,
            ST_Longitude(l.lokasi) AS lng, ST_Latitude(l.lokasi) AS lat,
            ROUND(ST_Distance_Sphere(l.lokasi, ST_GeomFromText(?, 4326, 'axis-order=long-lat')) / 1000, 2) AS jarak_km
     FROM laundry l
     WHERE ${where.join(' AND ')}
     ORDER BY jarak_km ASC
     LIMIT 100`,
    [origin, ...params],
  );
  const serviceMap = await activeServicesByLaundryIds(rows.map((row) => row.id_laundry));
  res.json({ laundries: attachServices(rows, serviceMap) });
}));

app.get('/api/laundries/verified', requireAuth, requireRole('takmir'), asyncRoute(async (_req, res) => {
  const instagramSelect = await laundryInstagramSelect('laundry', 'instagram');
  const [rows] = await pool.execute(
    `SELECT id_laundry, nama_laundry, alamat, telepon, ${instagramSelect},
            area_layanan, status_operasional
     FROM laundry
     WHERE status_verifikasi = 'disetujui'
     ORDER BY nama_laundry
     LIMIT 500`,
  );
  const serviceMap = await activeServicesByLaundryIds(rows.map((row) => row.id_laundry));
  res.json({ laundries: attachServices(rows, serviceMap) });
}));

app.get('/api/services', requireAuth, asyncRoute(async (req, res) => {
  const laundryId = Number(req.query.laundryId);
  if (!laundryId) throw httpError(400, 'laundryId wajib diisi.');
  if (req.user.peran !== 'admin' && req.user.id_laundry !== laundryId) {
    throw httpError(403, 'Anda hanya dapat melihat layanan milik akun sendiri.');
  }
  const [rows] = await pool.execute(
    'SELECT id_layanan, id_laundry, nama_layanan, harga, satuan, aktif FROM layanan WHERE id_laundry = ? ORDER BY nama_layanan',
    [laundryId],
  );
  res.json({ services: rows });
}));

app.patch('/api/laundries/me/operational-status', requireAuth, requireRole('pemilik_laundry'), asyncRoute(async (req, res) => {
  const { status_operasional: status } = req.body;
  if (!['buka', 'tutup_sementara'].includes(status)) {
    throw httpError(400, 'Status operasional harus buka atau tutup sementara.');
  }
  const [result] = await pool.execute(
    'UPDATE laundry SET status_operasional = ? WHERE id_laundry = ?',
    [status, req.user.id_laundry],
  );
  if (!result.affectedRows) {
    const [rows] = await pool.execute(
      'SELECT status_operasional FROM laundry WHERE id_laundry = ?',
      [req.user.id_laundry],
    );
    if (!rows.length) throw httpError(404, 'Data laundry tidak ditemukan.');
  }
  res.json({ status_operasional: status });
}));

app.post('/api/services', requireAuth, requireRole('pemilik_laundry'), asyncRoute(async (req, res) => {
  const { nama_layanan, harga, satuan } = req.body;
  if (typeof nama_layanan !== 'string' || !nama_layanan.trim() || nama_layanan.trim().length > 255 ||
      harga === '' || !Number.isFinite(Number(harga)) || Number(harga) < 0 ||
      typeof satuan !== 'string' || !satuan.trim() || satuan.trim().length > 50) {
    throw httpError(400, 'Nama layanan, harga, dan satuan harus valid.');
  }
  const [result] = await pool.execute(
    'INSERT INTO layanan (id_laundry, nama_layanan, harga, satuan) VALUES (?, ?, ?, ?)',
    [req.user.id_laundry, nama_layanan.trim(), Number(harga), satuan.trim()],
  );
  res.status(201).json({ id_layanan: result.insertId });
}));

app.patch('/api/services/:id', requireAuth, requireRole('pemilik_laundry'), asyncRoute(async (req, res) => {
  const { nama_layanan, harga, satuan, aktif } = req.body;
  if (Object.keys(req.body).length === 0 ||
      (nama_layanan !== undefined && (typeof nama_layanan !== 'string' || !nama_layanan.trim() || nama_layanan.trim().length > 255)) ||
      (harga !== undefined && (harga === '' || !Number.isFinite(Number(harga)) || Number(harga) < 0)) ||
      (aktif !== undefined && typeof aktif !== 'boolean') ||
      (satuan !== undefined && (typeof satuan !== 'string' || !satuan.trim() || satuan.trim().length > 50))) {
    throw httpError(400, 'Harga, status aktif, dan detail layanan tidak valid.');
  }
  const [result] = await pool.execute(
    `UPDATE layanan SET nama_layanan = COALESCE(?, nama_layanan),
       harga = COALESCE(?, harga), satuan = COALESCE(?, satuan), aktif = COALESCE(?, aktif)
     WHERE id_layanan = ? AND id_laundry = ?`,
    [nama_layanan?.trim() || null, harga === undefined ? null : Number(harga),
      satuan?.trim() || null, aktif === undefined ? null : Boolean(aktif),
      Number(req.params.id), req.user.id_laundry],
  );
  if (!result.affectedRows) throw httpError(404, 'Layanan tidak ditemukan.');
  res.json({ message: 'Layanan diperbarui.' });
}));

app.delete('/api/services/:id', requireAuth, requireRole('pemilik_laundry'), asyncRoute(async (req, res) => {
  const serviceId = Number(req.params.id);
  if (!Number.isInteger(serviceId) || serviceId <= 0) throw httpError(400, 'ID layanan tidak valid.');

  const [services] = await pool.execute(
    'SELECT id_layanan FROM layanan WHERE id_layanan = ? AND id_laundry = ?',
    [serviceId, req.user.id_laundry],
  );
  if (!services.length) throw httpError(404, 'Layanan tidak ditemukan.');

  const [orders] = await pool.execute(
    'SELECT 1 FROM detail_pesanan WHERE id_layanan = ? LIMIT 1',
    [serviceId],
  );
  if (orders.length) {
    throw httpError(409, 'Layanan ini sudah digunakan pada pesanan. Nonaktifkan layanan agar riwayat pesanan tetap utuh.');
  }

  try {
    const [result] = await pool.execute(
      'DELETE FROM layanan WHERE id_layanan = ? AND id_laundry = ?',
      [serviceId, req.user.id_laundry],
    );
    if (!result.affectedRows) throw httpError(404, 'Layanan tidak ditemukan.');
  } catch (error) {
    if (error.code === 'ER_ROW_IS_REFERENCED_2') {
      throw httpError(409, 'Layanan sudah digunakan pada pesanan dan tidak dapat dihapus. Nonaktifkan layanan sebagai gantinya.');
    }
    throw error;
  }

  res.json({ message: 'Layanan berhasil dihapus.' });
}));

app.get('/api/admin/laundries', requireAuth, requireRole('admin'), asyncRoute(async (req, res) => {
  const status = ['menunggu_verifikasi', 'disetujui', 'ditolak'].includes(req.query.status)
    ? req.query.status : 'menunggu_verifikasi';
  const [rows] = await pool.execute(
    `SELECT l.id_laundry, l.nama_laundry, l.alamat, l.telepon, l.area_layanan,
            l.status_verifikasi, l.status_operasional, p.nama_lengkap, p.nomor_hp,
            ST_Longitude(l.lokasi) AS lng, ST_Latitude(l.lokasi) AS lat
     FROM laundry l JOIN pengguna p ON p.id_pengguna = l.id_pengguna
     WHERE l.status_verifikasi = ? ORDER BY l.dibuat_pada`,
    [status],
  );
  if (rows.length) {
    const laundryIds = rows.map((row) => row.id_laundry);
    const [services] = await pool.query(
      `SELECT id_layanan, id_laundry, nama_layanan, harga, satuan, aktif
       FROM layanan
       WHERE id_laundry IN (${laundryIds.map(() => '?').join(',')})
       ORDER BY nama_layanan`,
      laundryIds,
    );
    const serviceMap = groupServicesByLaundryId(laundryIds, services);
    for (const laundry of rows) {
      laundry.layanan = serviceMap.get(String(laundry.id_laundry)) || [];
    }
  }
  res.json({ laundries: rows });
}));

app.get('/api/admin/partnerships', requireAuth, requireRole('admin'), asyncRoute(async (_req, res) => {
  const [laundries] = await pool.execute(
    `SELECT id_laundry, nama_laundry, status_operasional
     FROM laundry
     WHERE status_verifikasi = 'disetujui'
     ORDER BY nama_laundry`,
  );
  const [mosques] = await pool.execute(
    `SELECT m.id_masjid, m.nama_masjid, m.alamat
     FROM masjid m
     ORDER BY m.nama_masjid`,
  );
  const [partnerships] = await pool.execute(
    `SELECT DISTINCT p.id_laundry, p.id_masjid, m.nama_masjid
     FROM pesanan p
     JOIN laundry l ON l.id_laundry = p.id_laundry
     JOIN masjid m ON m.id_masjid = p.id_masjid
     WHERE l.status_verifikasi = 'disetujui'
     ORDER BY m.nama_masjid`,
  );
  const mosquesByLaundry = new Map(laundries.map((laundry) => [String(laundry.id_laundry), []]));
  const laundriesByMosque = new Map(mosques.map((mosque) => [String(mosque.id_masjid), []]));
  for (const partnership of partnerships) {
    const laundryMosques = mosquesByLaundry.get(String(partnership.id_laundry));
    if (laundryMosques && !laundryMosques.some((mosque) => mosque.id_masjid === partnership.id_masjid)) {
      laundryMosques.push({ id_masjid: partnership.id_masjid, nama_masjid: partnership.nama_masjid });
    }
    const mosqueLaundries = laundriesByMosque.get(String(partnership.id_masjid));
    if (mosqueLaundries && !mosqueLaundries.some((laundry) => laundry.id_laundry === partnership.id_laundry)) {
      const laundry = laundries.find((item) => item.id_laundry === partnership.id_laundry);
      if (laundry) mosqueLaundries.push({ id_laundry: laundry.id_laundry, nama_laundry: laundry.nama_laundry });
    }
  }
  res.json({
    laundries: laundries.map((laundry) => ({
      ...laundry,
      masjid: mosquesByLaundry.get(String(laundry.id_laundry)) || [],
    })),
    masjid: mosques.map((mosque) => ({
      ...mosque,
      laundry: laundriesByMosque.get(String(mosque.id_masjid)) || [],
    })),
  });
}));

app.patch('/api/admin/laundries/:id/verification', requireAuth, requireRole('admin'), asyncRoute(async (req, res) => {
  const { status } = req.body;
  if (!['disetujui', 'ditolak'].includes(status)) throw httpError(400, 'Status verifikasi tidak valid.');
  const [result] = await pool.execute(
    'UPDATE laundry SET status_verifikasi = ? WHERE id_laundry = ?',
    [status, Number(req.params.id)],
  );
  if (!result.affectedRows) throw httpError(404, 'Mitra tidak ditemukan.');
  res.json({ message: 'Status verifikasi diperbarui.' });
}));

app.post('/api/orders', requireAuth, requireRole('takmir'), asyncRoute(async (req, res) => {
  const items = req.body.items;
  const requestedLaundryId = Number(req.body.id_laundry);
  const pickupOptions = ['tidak_perlu', 'antar_saja', 'jemput_saja', 'antar_jemput'];
  const pickupOption = req.body.opsi_antar_jemput || 'tidak_perlu';
  if (!Array.isArray(items) || items.length === 0 || items.length > 30) {
    throw httpError(400, 'Pesanan harus memiliki antara 1 dan 30 item layanan.');
  }
  if (!Number.isInteger(requestedLaundryId) || requestedLaundryId <= 0) {
    throw httpError(400, 'Pilih mitra laundry yang valid.');
  }
  if (!pickupOptions.includes(pickupOption)) {
    throw httpError(400, 'Opsi antar-jemput tidak valid.');
  }
  if (req.body.catatan !== undefined &&
      (typeof req.body.catatan !== 'string' || Buffer.byteLength(req.body.catatan, 'utf8') > 65535)) {
    throw httpError(400, 'Catatan pesanan tidak valid.');
  }
  const normalized = items.map((item) => ({
    id_layanan: Number(item.id_layanan),
    kuantitas: Number(item.kuantitas),
  }));
  if (normalized.some((item) => !Number.isInteger(item.id_layanan) || !Number.isFinite(item.kuantitas) ||
      item.kuantitas <= 0 || item.kuantitas > 9999.99)) {
    throw httpError(400, 'Layanan atau kuantitas tidak valid.');
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const serviceIds = [...new Set(normalized.map((item) => item.id_layanan))];
    const [serviceRows] = await connection.query(
      `SELECT s.id_layanan, s.id_laundry, s.nama_layanan, s.harga, s.satuan,
              l.status_operasional
       FROM layanan s JOIN laundry l ON l.id_laundry = s.id_laundry
       WHERE s.aktif = TRUE AND l.status_verifikasi = 'disetujui'
         AND s.id_layanan IN (${serviceIds.map(() => '?').join(',')})
       FOR UPDATE`,
      serviceIds,
    );
    if (serviceRows.length !== serviceIds.length) throw httpError(400, 'Ada layanan yang sudah tidak tersedia.');
    if (serviceRows.some((service) => service.status_operasional === 'tutup_sementara')) {
      throw httpError(409, 'Mitra sedang tutup sementara dan belum menerima pesanan baru.');
    }
    const laundryIds = new Set(serviceRows.map((row) => row.id_laundry));
    if (laundryIds.size !== 1 || !laundryIds.has(requestedLaundryId)) {
      throw httpError(400, 'Semua layanan harus aktif dan berasal dari mitra yang dipilih.');
    }

    const [mosqueRows] = await connection.execute(
      'SELECT id_masjid FROM masjid WHERE id_pengguna = ?',
      [req.user.id_pengguna],
    );
    if (!mosqueRows[0]) throw httpError(403, 'Akun ini belum memiliki data masjid.');
    const laundryId = serviceRows[0].id_laundry;
    const serviceById = new Map(serviceRows.map((service) => [service.id_layanan, service]));
    let total = 0;
    const lines = normalized.map((item) => {
      const service = serviceById.get(item.id_layanan);
      const subtotal = Math.round(Number(service.harga) * item.kuantitas * 100) / 100;
      total += subtotal;
      return { ...item, service, subtotal };
    });
    total = Math.round(total * 100) / 100;
    if (total > 9999999999.99) throw httpError(400, 'Total pesanan melebihi batas maksimum.');

    const [orderResult] = await connection.execute(
      `INSERT INTO pesanan
       (id_masjid, id_laundry, total_harga, catatan, opsi_antar_jemput)
       VALUES (?, ?, ?, ?, ?)`,
      [mosqueRows[0].id_masjid, laundryId, total, req.body.catatan?.trim() || null, pickupOption],
    );
    for (const line of lines) {
      await connection.execute(
        `INSERT INTO detail_pesanan
         (id_pesanan, id_laundry, id_layanan, nama_layanan_snapshot, kuantitas,
          satuan_snapshot, harga_satuan_snapshot, subtotal)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [orderResult.insertId, laundryId, line.id_layanan, line.service.nama_layanan,
          line.kuantitas, line.service.satuan, line.service.harga, line.subtotal],
      );
    }
    await connection.execute(
      `INSERT INTO riwayat_status_pesanan (id_pesanan, id_pengguna, status)
       VALUES (?, ?, 'menunggu_konfirmasi')`,
      [orderResult.insertId, req.user.id_pengguna],
    );
    await connection.commit();
    res.status(201).json({ id_pesanan: orderResult.insertId, total_harga: total });
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}));

app.get('/api/orders', requireAuth, asyncRoute(async (req, res) => {
  const instagramSelect = await laundryInstagramSelect('l', 'instagram_laundry');
  let filter = '';
  const params = [];
  if (req.user.peran === 'takmir') {
    filter = 'WHERE m.id_pengguna = ?';
    params.push(req.user.id_pengguna);
  } else if (req.user.peran === 'pemilik_laundry') {
    filter = 'WHERE p.id_laundry = ?';
    params.push(req.user.id_laundry);
  }
  const [orders] = await pool.execute(
    `SELECT p.id_pesanan, p.tanggal_pesan, p.total_harga, p.status, p.catatan,
            p.opsi_antar_jemput,
            m.nama_masjid, l.nama_laundry, l.telepon AS telepon_laundry,
            ${instagramSelect}, pm.nomor_hp AS telepon_masjid,
            m.id_pengguna AS id_pengguna_masjid, l.id_pengguna AS id_pengguna_laundry
     FROM pesanan p JOIN masjid m ON m.id_masjid = p.id_masjid
     JOIN laundry l ON l.id_laundry = p.id_laundry
     JOIN pengguna pm ON pm.id_pengguna = m.id_pengguna
     ${filter}
     ORDER BY p.tanggal_pesan DESC LIMIT 100`,
    params,
  );
  if (orders.length) {
    const ids = orders.map((order) => order.id_pesanan);
    const [details] = await pool.query(
      `SELECT id_pesanan, nama_layanan_snapshot AS nama_layanan, kuantitas,
              satuan_snapshot AS satuan, harga_satuan_snapshot AS harga_satuan, subtotal
       FROM detail_pesanan WHERE id_pesanan IN (${ids.map(() => '?').join(',')})`,
      ids,
    );
    const [history] = await pool.query(
      `SELECT h.id_pesanan, h.status, h.catatan, h.dibuat_pada, u.nama_lengkap
       FROM riwayat_status_pesanan h JOIN pengguna u ON u.id_pengguna = h.id_pengguna
       WHERE h.id_pesanan IN (${ids.map(() => '?').join(',')})
       ORDER BY h.dibuat_pada`,
      ids,
    );
    for (const order of orders) {
      order.items = details.filter((detail) => detail.id_pesanan === order.id_pesanan);
      order.riwayat = history.filter((entry) => entry.id_pesanan === order.id_pesanan);
    }
  }
  res.json({ orders });
}));

app.patch('/api/orders/:id/status', requireAuth, asyncRoute(async (req, res) => {
  const nextStatus = req.body.status;
  if (!statuses.includes(nextStatus)) throw httpError(400, 'Status pesanan tidak valid.');
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.execute(
      `SELECT p.id_pesanan, p.id_laundry, p.status, m.id_pengguna AS id_pengguna_masjid,
              l.id_pengguna AS id_pengguna_laundry
       FROM pesanan p JOIN masjid m ON m.id_masjid = p.id_masjid
       JOIN laundry l ON l.id_laundry = p.id_laundry
       WHERE p.id_pesanan = ? FOR UPDATE`,
      [Number(req.params.id)],
    );
    const order = rows[0];
    if (!order) throw httpError(404, 'Pesanan tidak ditemukan.');
    const isOwner = req.user.peran === 'pemilik_laundry' &&
      req.user.id_pengguna === order.id_pengguna_laundry;
    const isTakmir = req.user.peran === 'takmir' &&
      req.user.id_pengguna === order.id_pengguna_masjid;
    if (isOwner && !transitions[order.status]?.includes(nextStatus)) {
      throw httpError(409, 'Perubahan status tidak sesuai tahapan pesanan.');
    }
    if (isTakmir && !(nextStatus === 'dibatalkan' && order.status === 'menunggu_konfirmasi')) {
      throw httpError(403, 'Takmir hanya dapat membatalkan pesanan yang belum dikonfirmasi.');
    }
    if (!isOwner && !isTakmir) throw httpError(403, 'Akses tidak diizinkan.');
    await connection.execute('UPDATE pesanan SET status = ? WHERE id_pesanan = ?', [nextStatus, order.id_pesanan]);
    await connection.execute(
      'INSERT INTO riwayat_status_pesanan (id_pesanan, id_pengguna, status, catatan) VALUES (?, ?, ?, ?)',
      [order.id_pesanan, req.user.id_pengguna, nextStatus, req.body.catatan?.trim() || null],
    );
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
  res.json({ message: 'Status pesanan diperbarui.' });
}));

app.use((err, _req, res, _next) => {
  if (err.code === 'ER_DUP_ENTRY') {
    return res.status(409).json({ error: 'Data sudah terdaftar atau nama layanan sudah digunakan.' });
  }
  if (err.code?.startsWith('ER_')) {
    console.error('Database error:', err.code, err.message);
    return res.status(500).json({ error: 'Terjadi kesalahan saat menyimpan data.' });
  }
  if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
    return res.status(401).json({ error: 'Sesi tidak valid atau telah berakhir.' });
  }
  if (err.status) return res.status(err.status).json({ error: err.message });
  console.error(err);
  return res.status(500).json({ error: 'Terjadi kesalahan pada server.' });
});

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 24) {
  throw new Error('JWT_SECRET wajib diatur dan memiliki minimal 24 karakter.');
}

app.listen(port, () => {
  console.log(`MitraLaundry API listening on http://localhost:${port}`);
});
