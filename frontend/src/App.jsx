import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, clearSession, saveSession } from './api.js';
import MapView from './MapView.jsx';

const roleName = {
  takmir: 'Pengurus masjid',
  pemilik_laundry: 'Mitra laundry',
  admin: 'Administrator',
};
const DEFAULT_SEARCH_CENTER = { lat: -2.1316, lng: 106.1169 };
const SEARCH_RADII = [3, 5, 10, 25, 50];
const isValidCoordinate = (lat, lng) => Number.isFinite(lat) && Number.isFinite(lng) &&
  lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
const statusNames = {
  menunggu_konfirmasi: 'Menunggu konfirmasi',
  dikonfirmasi: 'Dikonfirmasi',
  dijemput: 'Dijemput',
  diproses: 'Sedang diproses',
  siap_diambil: 'Siap diambil',
  selesai: 'Selesai',
  ditolak: 'Ditolak',
  dibatalkan: 'Dibatalkan',
};
const pickupOptionNames = {
  tidak_perlu: 'Tidak perlu antar-jemput',
  antar_saja: 'Laundry mengantar',
  jemput_saja: 'Laundry menjemput',
  antar_jemput: 'Antar-jemput',
};
const nextOwnerStatus = {
  menunggu_konfirmasi: ['dikonfirmasi', 'ditolak'],
  dikonfirmasi: ['dijemput', 'diproses'],
  dijemput: ['diproses'],
  diproses: ['siap_diambil'],
  siap_diambil: ['selesai'],
};

const money = (value) => new Intl.NumberFormat('id-ID', {
  style: 'currency', currency: 'IDR', maximumFractionDigits: 0,
}).format(Number(value || 0));
const shortDate = (value) => new Intl.DateTimeFormat('id-ID', {
  dateStyle: 'medium', timeStyle: 'short',
}).format(new Date(value));

function Icon({ name, size = 18 }) {
  const paths = {
    pin: <><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="2.5" /></>,
    search: <><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 5 5" /></>,
    basket: <><path d="m3 8 2 12h14l2-12H3Z" /><path d="m8 8 4-5 4 5m-4 3v5" /></>,
    order: <><path d="M5 4h14v17H5z" /><path d="M9 8h6M9 12h6M9 16h4" /></>,
    shop: <><path d="M3 10h18l-2-6H5l-2 6Z" /><path d="M5 10v10h14V10m-9 10v-6h4v6" /></>,
    check: <><path d="m5 12 4 4L19 6" /></>,
    pause: <><path d="M8 5v14m8-14v14" /></>,
    arrow: <><path d="M5 12h14m-7-7 7 7-7 7" /></>,
    locate: <><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="3" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2" /></>,
    plus: <><path d="M12 5v14M5 12h14" /></>,
    logout: <><path d="M10 17l5-5-5-5m5 5H3" /><path d="M12 3h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7" /></>,
    whatsapp: <><path d="M20.2 11.7a8.2 8.2 0 0 1-12.1 7.2L3 20l1.2-4.9a8.2 8.2 0 1 1 16-3.4Z" /><path d="M8.2 7.8c.2-.5.4-.5.7-.5h.5c.2 0 .4.1.5.4l.8 1.8c.1.2.1.4 0 .6l-.6.7c-.2.2-.2.4 0 .7.5.9 1.3 1.7 2.2 2.2.3.2.5.2.7 0l.8-.9c.2-.2.4-.2.7-.1l1.7.8c.3.1.4.3.4.5 0 .3-.2 1.1-.7 1.5-.5.5-1.1.7-1.8.6-.7-.1-1.5-.4-2.5-.9-1.3-.7-2.5-1.9-3.2-3.2-.5-1-.8-1.8-.8-2.5 0-.7.4-1.3.7-1.7Z" /></>,
    instagram: <><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.5" cy="6.5" r=".7" fill="currentColor" stroke="none" /></>,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

function whatsappUrl(phone, message) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  const international = digits.startsWith('62') ? digits
    : digits.startsWith('0') ? `62${digits.slice(1)}`
      : `62${digits}`;
  return `https://wa.me/${international}?text=${encodeURIComponent(message)}`;
}

function instagramUrl(value) {
  const input = String(value || '').trim();
  if (!input) return '';
  if (/^https?:\/\//i.test(input)) {
    try {
      const url = new URL(input);
      return ['instagram.com', 'www.instagram.com'].includes(url.hostname.toLowerCase())
        ? url.href : '';
    } catch {
      return '';
    }
  }
  const username = input.replace(/^@/, '');
  return /^[a-z\d._]{1,30}$/i.test(username)
    ? `https://www.instagram.com/${encodeURIComponent(username)}/`
    : '';
}

function whatsappMessage(order, contactName) {
  const reference = `PESANAN #${String(order.id_pesanan).padStart(4, '0')}`;
  const items = (order.items || []).map((item) =>
    `${item.nama_layanan} (${item.kuantitas} ${item.satuan})`).join(', ');
  return `Halo ${contactName}, saya ingin menghubungi terkait ${reference}. Ringkasan layanan: ${items || 'belum tersedia'}.`;
}

function ContactLinks({ phone, message, instagram }) {
  const whatsapp = whatsappUrl(phone, message);
  const instagramLink = instagramUrl(instagram);
  if (!whatsapp && !instagramLink) return null;
  return <div className="contact-actions">
    {whatsapp && <a className="quick-contact whatsapp-contact" href={whatsapp} target="_blank" rel="noopener noreferrer">
      <Icon name="whatsapp" size={16} /> Hubungi via WhatsApp
    </a>}
    {instagramLink && <a className="quick-contact instagram-contact" href={instagramLink} target="_blank" rel="noopener noreferrer">
      <Icon name="instagram" size={16} /> Instagram
    </a>}
  </div>;
}

function Field({ label, className = '', ...props }) {
  return <label className={`field ${className}`}><span>{label}</span><input {...props} /></label>;
}

function Notice({ tone = 'error', children, onClose }) {
  if (!children) return null;
  return <div className={`notice notice-${tone}`} role="status">{children}
    {onClose && <button className="notice-close" onClick={onClose} aria-label="Tutup">×</button>}
  </div>;
}

const authBubblePositions = [
  { x: '6%', y: '25%', size: 15, duration: 7.3, delay: -2 },
  { x: '92%', y: '23%', size: 25, duration: 8.6, delay: -5 },
  { x: '94%', y: '48%', size: 13, duration: 6.8, delay: -1 },
  { x: '5%', y: '67%', size: 28, duration: 9.2, delay: -6 },
  { x: '88%', y: '75%', size: 18, duration: 7.8, delay: -3 },
  { x: '15%', y: '86%', size: 12, duration: 6.4, delay: -4 },
  { x: '97%', y: '88%', size: 31, duration: 9.5, delay: -7 },
  { x: '79%', y: '34%', size: 14, duration: 7.1, delay: -2 },
];

function FloatingAuthBubbles() {
  const [popped, setPopped] = useState({});
  const timers = useRef(new Map());

  useEffect(() => () => {
    timers.current.forEach((timer) => window.clearTimeout(timer));
  }, []);

  const popBubble = (index) => {
    if (popped[index]) return;
    setPopped((current) => ({ ...current, [index]: true }));
    const timer = window.setTimeout(() => {
      setPopped((current) => ({ ...current, [index]: false }));
      timers.current.delete(index);
    }, 2400 + (index % 3) * 500);
    timers.current.set(index, timer);
  };

  return (
    <div className="auth-bubbles" aria-label="Gelembung dekoratif">
      {authBubblePositions.map((bubble, index) => (
        <button
          key={index}
          type="button"
          className={`auth-bubble ${popped[index] ? 'auth-bubble-popped' : ''}`}
          style={{
            '--bubble-x': bubble.x,
            '--bubble-y': bubble.y,
            '--bubble-size': `${bubble.size}px`,
            '--bubble-duration': `${bubble.duration}s`,
            '--bubble-delay': `${bubble.delay}s`,
          }}
          onClick={() => popBubble(index)}
          aria-label="Pecahkan gelembung"
          tabIndex={0}
        />
      ))}
    </div>
  );
}

function SuccessBubbles({ onDone }) {
  useEffect(() => {
    const timer = window.setTimeout(onDone, 1900);
    return () => window.clearTimeout(timer);
  }, [onDone]);

  return (
    <div className="success-bubbles" aria-hidden="true">
      {Array.from({ length: 14 }, (_, index) => (
        <span
          key={index}
          className="success-bubble"
          style={{
            '--bubble-x': `${5 + ((index * 37) % 91)}%`,
            '--bubble-size': `${12 + ((index * 7) % 21)}px`,
            '--bubble-duration': `${1.45 + ((index % 5) * 0.1)}s`,
            '--bubble-delay': `${(index % 7) * 0.045}s`,
          }}
        />
      ))}
    </div>
  );
}

function AuthScreen({ onSession }) {
  const [mode, setMode] = useState('login');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    nama_lengkap: '', nomor_hp: '', password: '', peran: 'takmir',
    nama_entitas: '', alamat: '', lat: '', lng: '', area_layanan: '15',
  });
  const update = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));
  const locate = () => {
    if (!navigator.geolocation) {
      setError('Browser ini tidak mendukung lokasi otomatis. Isi koordinat secara manual.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => setForm((current) => ({
        ...current, lat: coords.latitude.toFixed(6), lng: coords.longitude.toFixed(6),
      })),
      () => setError('Lokasi tidak dapat diakses. Izinkan lokasi di browser atau isi koordinat secara manual.'),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };
  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const path = mode === 'login' ? '/auth/login' : '/auth/register';
      const payload = mode === 'login'
        ? { nomor_hp: form.nomor_hp, password: form.password }
        : { ...form, lat: Number(form.lat), lng: Number(form.lng), area_layanan: Number(form.area_layanan) };
      onSession(await api(path, { method: 'POST', body: JSON.stringify(payload) }), mode === 'login');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <main className="auth-shell">
      <section className="auth-art">
        <div className="brand brand-light"><span className="brand-mark"><Icon name="basket" size={20} /></span>
          <span>Mitra<span className="brand-accent">Laundry</span></span></div>
        <svg className="prayer-rug-art" viewBox="0 0 300 410" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="rug-fill" x1="150" y1="27" x2="150" y2="385" gradientUnits="userSpaceOnUse">
              <stop stopColor="#F4FFF8" stopOpacity=".23" />
              <stop offset="1" stopColor="#B6E0C8" stopOpacity=".09" />
            </linearGradient>
          </defs>
          <path d="M66 57 150 20l84 37 25 295-109 39-109-39L66 57Z" fill="url(#rug-fill)" stroke="#D8F1E1" strokeOpacity=".7" strokeWidth="2" />
          <path d="m81 68 69-30 69 30 20 271-89 32-89-32L81 68Z" stroke="#E8F7ED" strokeOpacity=".76" strokeWidth="2" />
          <path d="M96 105 150 69l54 36v103c0 34-22 66-54 85-32-19-54-51-54-85V105Z" stroke="#E6F5E9" strokeOpacity=".82" strokeWidth="2" />
          <path d="m112 121 38-27 38 27v77c0 24-14 47-38 64-24-17-38-40-38-64v-77Z" fill="#F4FFF8" fillOpacity=".08" stroke="#D4EEDF" strokeOpacity=".72" strokeWidth="2" />
          <path d="M126 148h48m-42 14h36m-31 14h26m-20 14h14" stroke="#EDF9F0" strokeOpacity=".68" strokeWidth="2" strokeLinecap="round" />
          <path d="M80 82h140M74 320h152" stroke="#E8F7ED" strokeOpacity=".56" strokeWidth="2" />
          <path d="m65 75 9-12 9 12m-27 254 9 12 9-12m148-254 9-12 9 12m-27 254 9 12 9-12" stroke="#D8F1E1" strokeOpacity=".7" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="150" cy="50" r="5" fill="#E8F7ED" fillOpacity=".74" />
          <circle cx="150" cy="363" r="5" fill="#E8F7ED" fillOpacity=".74" />
        </svg>
        <FloatingAuthBubbles />
        <div className="auth-copy">
          <span className="eyebrow eyebrow-light">BERSIH UNTUK RUMAH IBADAH</span>
          <h1>Perawatan perlengkapan ibadah, lebih mudah.</h1>
          <p>Temukan mitra laundry terverifikasi di sekitar masjid dan mushola Anda.</p>
        </div>
        <div className="auth-art-note"><span className="note-dot" /> Mitra terverifikasi · Jangkauan terukur · Status transparan</div>
        <div className="auth-orbit orbit-one" /><div className="auth-orbit orbit-two" />
      </section>
      <section className="auth-panel">
        <form className="auth-form" onSubmit={submit}>
          <div className="mobile-brand brand"><span className="brand-mark"><Icon name="basket" size={20} /></span>
            <span>Mitra<span className="brand-accent">Laundry</span></span></div>
          <span className="eyebrow">{mode === 'login' ? 'SELAMAT DATANG KEMBALI' : 'MULAI BERGABUNG'}</span>
          <h2>{mode === 'login' ? 'Masuk ke akun' : 'Buat akun baru'}</h2>
          <p className="muted">{mode === 'login' ? 'Lanjutkan layanan kebersihan rumah ibadah.' : 'Satu ruang kerja untuk takmir dan mitra laundry.'}</p>
          <Notice>{error}</Notice>
          {mode === 'register' && <>
            <Field label="Nama lengkap" placeholder="Nama Anda" value={form.nama_lengkap} onChange={update('nama_lengkap')} required />
            <label className="field"><span>Daftar sebagai</span>
              <select value={form.peran} onChange={update('peran')}>
                <option value="takmir">Pengurus masjid / mushola</option>
                <option value="pemilik_laundry">Pemilik laundry</option>
              </select>
            </label>
          </>}
          <Field label="Nomor HP" type="tel" placeholder="08xxxxxxxxxx" value={form.nomor_hp} onChange={update('nomor_hp')} required />
          <Field label="Kata sandi" type="password" placeholder="Minimal 8 karakter" minLength={8}
            value={form.password} onChange={update('password')} required />
          {mode === 'register' && <>
            <Field label={form.peran === 'takmir' ? 'Nama masjid / mushola' : 'Nama laundry'}
              placeholder="Contoh: Masjid Al-Ikhlas" value={form.nama_entitas} onChange={update('nama_entitas')} required />
            <Field label="Alamat" placeholder="Nama jalan, kecamatan, kota" value={form.alamat} onChange={update('alamat')} required />
            <div className="form-grid">
              <Field label="Latitude" type="number" step="any" placeholder="-6.2003" value={form.lat} onChange={update('lat')} required />
              <Field label="Longitude" type="number" step="any" placeholder="106.8451" value={form.lng} onChange={update('lng')} required />
            </div>
            <button type="button" className="text-button locate-button" onClick={locate}><Icon name="locate" size={16} /> Gunakan lokasi perangkat</button>
            {form.peran === 'pemilik_laundry' && <Field label="Radius layanan (km)" type="number" min="1" max="500" step="0.5"
              value={form.area_layanan} onChange={update('area_layanan')} required />}
          </>}
          <button className="button button-primary auth-submit" disabled={busy}>
            {busy ? 'Memproses…' : mode === 'login' ? 'Masuk' : 'Buat akun'} <Icon name="arrow" size={17} />
          </button>
          <p className="switch-mode">{mode === 'login' ? 'Belum punya akun?' : 'Sudah punya akun?'}
            <button type="button" className="text-button" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(''); }}>
              {mode === 'login' ? ' Daftar sekarang' : ' Masuk'}
            </button>
          </p>
        </form>
      </section>
    </main>
  );
}

function OrderCard({ order, role, onUpdate }) {
  const next = role === 'pemilik_laundry' ? nextOwnerStatus[order.status] || [] : [];
  const canCancel = role === 'takmir' && order.status === 'menunggu_konfirmasi';
  const contactName = role === 'pemilik_laundry' ? order.nama_masjid : order.nama_laundry;
  const contactPhone = role === 'pemilik_laundry' ? order.telepon_masjid : order.telepon_laundry;
  return (
    <article className="order-card">
      <div className="order-top">
        <div><span className="order-ref">PESANAN #{String(order.id_pesanan).padStart(4, '0')}</span>
          <h3>{role === 'pemilik_laundry' ? order.nama_masjid : order.nama_laundry}</h3>
          <p>{shortDate(order.tanggal_pesan)}</p></div>
        <span className={`status-pill status-${order.status}`}>{statusNames[order.status]}</span>
      </div>
      <div className="order-items">
        {order.items?.map((item) => <div key={`${order.id_pesanan}-${item.nama_layanan}`}>
          <span>{item.nama_layanan} <small>{item.kuantitas} {item.satuan} × {money(item.harga_satuan)}</small></span>
          <strong>{money(item.subtotal)}</strong>
        </div>)}
      </div>
      {order.catatan && <p className="order-note">Catatan: {order.catatan}</p>}
      {order.opsi_antar_jemput && order.opsi_antar_jemput !== 'tidak_perlu' &&
        <p className="order-note">Layanan: {pickupOptionNames[order.opsi_antar_jemput] || order.opsi_antar_jemput}</p>}
      <div className="order-total"><span>Total pesanan</span><strong>{money(order.total_harga)}</strong></div>
      <ContactLinks phone={contactPhone} message={whatsappMessage(order, contactName)} instagram={order.instagram_laundry} />
      {order.riwayat?.length > 0 && <div className="timeline">
        {order.riwayat.map((entry) => <div className="timeline-row" key={entry.id_pesanan + entry.status + entry.dibuat_pada}>
          <i /><span><b>{statusNames[entry.status]}</b> · {entry.nama_lengkap}<small>{shortDate(entry.dibuat_pada)}</small></span>
        </div>)}
      </div>}
      {(next.length > 0 || canCancel) && <div className="order-actions">
        {next.map((status) => <button key={status} className={`button ${status === 'ditolak' ? 'button-outline' : 'button-primary'}`}
          onClick={() => onUpdate(order.id_pesanan, status)}>
          {statusNames[status]}
        </button>)}
        {canCancel && <button className="text-button cancel-order" onClick={() => onUpdate(order.id_pesanan, 'dibatalkan')}>Batalkan pesanan</button>}
      </div>}
    </article>
  );
}

function OrderDialog({ laundries, initialLaundryId, loading, busy, onClose, onSubmit }) {
  const [laundryId, setLaundryId] = useState(initialLaundryId ? String(initialLaundryId) : '');
  const [quantities, setQuantities] = useState({});
  const [pickupOption, setPickupOption] = useState('tidak_perlu');
  const [notes, setNotes] = useState('');
  useEffect(() => {
    if (!laundries.length) return;
    const preferred = laundries.find((item) => String(item.id_laundry) === String(initialLaundryId) &&
      item.status_operasional !== 'tutup_sementara');
    setLaundryId((current) => {
      if (preferred?.id_laundry) return String(preferred.id_laundry);
      if (laundries.some((item) => String(item.id_laundry) === current && item.status_operasional !== 'tutup_sementara')) {
        return current;
      }
      const available = laundries.find((item) => item.status_operasional !== 'tutup_sementara');
      return available ? String(available.id_laundry) : '';
    });
  }, [initialLaundryId, laundries]);

  const laundry = laundries.find((item) => String(item.id_laundry) === laundryId);
  const services = laundry?.layanan || [];
  const selectedItems = services
    .filter((service) => Number(quantities[service.id_layanan]) > 0)
    .map((service) => ({
      id_layanan: service.id_layanan,
      nama_layanan: service.nama_layanan,
      harga: Number(service.harga),
      satuan: service.satuan || 'satuan',
      kuantitas: Number(quantities[service.id_layanan]),
    }));
  const estimatedTotal = selectedItems.reduce((sum, item) => sum + item.harga * item.kuantitas, 0);

  const submit = (event) => {
    event.preventDefault();
    if (!laundry || !selectedItems.length) return;
    onSubmit({
      id_laundry: Number(laundry.id_laundry),
      items: selectedItems.map(({ id_layanan, kuantitas }) => ({ id_layanan, kuantitas })),
      opsi_antar_jemput: pickupOption,
      catatan: notes.trim(),
    });
  };

  return (
    <div className="modal-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !busy) onClose();
    }}>
      <section className="order-dialog" role="dialog" aria-modal="true" aria-labelledby="order-dialog-title">
        <div className="dialog-heading">
          <div><span className="eyebrow">PESANAN BARU</span><h2 id="order-dialog-title">Buat pesanan laundry</h2>
            <p>Pilih mitra dan perlengkapan ibadah yang ingin dicuci.</p></div>
          <button type="button" className="icon-button dialog-close" onClick={onClose} disabled={busy} aria-label="Tutup">×</button>
        </div>
        {loading ? <div className="dialog-loading"><span className="spinner" />Memuat mitra terverifikasi…</div> :
          <form onSubmit={submit} className="order-dialog-form">
            <label className="field"><span>Mitra laundry terverifikasi</span>
              <select value={laundryId} onChange={(event) => {
                setLaundryId(event.target.value);
                setQuantities({});
              }} required>
                <option value="">Pilih mitra laundry</option>
                {laundries.map((item) => <option key={item.id_laundry} value={item.id_laundry}
                  disabled={item.status_operasional === 'tutup_sementara'}>
                  {item.nama_laundry} · radius {item.area_layanan} km
                  {item.status_operasional === 'tutup_sementara' ? ' · Tutup sementara' : ''}
                </option>)}
              </select>
            </label>
            {laundries.length > 0 && laundries.every((item) => item.status_operasional === 'tutup_sementara') &&
              <p className="closed-store-warning" role="status">Semua mitra laundry saat ini tutup sementara.</p>}
            {laundry && <>
              {laundry.status_operasional === 'tutup_sementara' && <p className="closed-store-warning" role="status">
                Mitra ini sedang tutup sementara dan belum menerima pesanan baru.
              </p>}
              <div className="dialog-services">
                <div className="dialog-subheading"><strong>Layanan dan jumlah</strong>
                  <span>Pilih satu atau beberapa layanan</span></div>
                {services.length ? services.map((service) => {
                  const quantity = quantities[service.id_layanan] || '';
                  return <div className="dialog-service-row" key={service.id_layanan}>
                    <label className="dialog-service-check">
                      <input type="checkbox" checked={Number(quantity) > 0} onChange={(event) => {
                        setQuantities((current) => ({
                          ...current,
                          [service.id_layanan]: event.target.checked ? (current[service.id_layanan] || '1') : '',
                        }));
                      }} />
                      <span><strong>{service.nama_layanan}</strong>
                        <small>{money(service.harga)} / {service.satuan || 'satuan'}</small></span>
                    </label>
                    <input className="quantity-input" aria-label={`Jumlah ${service.nama_layanan}`}
                      type="number" min="0.01" max="9999.99" step="0.01" inputMode="decimal"
                      value={quantity} placeholder="Jumlah"
                      onChange={(event) => setQuantities((current) => ({
                        ...current, [service.id_layanan]: event.target.value,
                      }))} />
                  </div>;
                }) : <p className="empty-mini">Mitra ini belum memiliki layanan aktif yang dapat dipesan.</p>}
              </div>
              <label className="field"><span>Opsi antar-jemput</span>
                <select value={pickupOption} onChange={(event) => setPickupOption(event.target.value)}>
                  <option value="tidak_perlu">Tidak perlu antar-jemput</option>
                  <option value="antar_saja">Laundry mengantar</option>
                  <option value="jemput_saja">Laundry menjemput</option>
                  <option value="antar_jemput">Antar-jemput</option>
                </select>
              </label>
              <label className="field"><span>Catatan perlengkapan ibadah</span>
                <textarea rows="3" maxLength="1000" value={notes} onChange={(event) => setNotes(event.target.value)}
                  placeholder="Contoh: 4 karpet utama dan 12 mukena; noda di bagian ujung karpet." />
              </label>
              <div className="dialog-estimate"><span>Estimasi total</span><strong>{money(estimatedTotal)}</strong>
                <small>Harga akhir dikonfirmasi mitra setelah penimbangan/pemeriksaan.</small>
              </div>
            </>}
            <div className="dialog-actions">
              <button type="button" className="button button-outline" onClick={onClose} disabled={busy}>Batal</button>
              <button type="submit" className="button button-primary"
                disabled={busy || loading || !selectedItems.length || laundry?.status_operasional === 'tutup_sementara'}>
                {busy ? 'Mengirim pesanan…' : 'Kirim pesanan'}
              </button>
            </div>
          </form>}
      </section>
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState('directory');
  const [notice, setNotice] = useState('');
  const [noticeTone, setNoticeTone] = useState('error');
  const [laundries, setLaundries] = useState([]);
  const [orders, setOrders] = useState([]);
  const [pending, setPending] = useState([]);
  const [partnerships, setPartnerships] = useState({ laundries: [], masjid: [] });
  const [partnershipSearch, setPartnershipSearch] = useState('');
  const [services, setServices] = useState([]);
  const [orderLaundries, setOrderLaundries] = useState([]);
  const [orderModalOpen, setOrderModalOpen] = useState(false);
  const [orderLaundryId, setOrderLaundryId] = useState(null);
  const [loadingOrderLaundries, setLoadingOrderLaundries] = useState(false);
  const [center, setCenter] = useState(DEFAULT_SEARCH_CENTER);
  const [radiusKm, setRadiusKm] = useState(10);
  const [searchText, setSearchText] = useState('');
  const [locationQuery, setLocationQuery] = useState('');
  const [placeMatches, setPlaceMatches] = useState([]);
  const [selectedPlaceId, setSelectedPlaceId] = useState('');
  const [geocoding, setGeocoding] = useState(false);
  const [geocodeError, setGeocodeError] = useState('');
  const [serviceFilter, setServiceFilter] = useState('');
  const [serviceForm, setServiceForm] = useState({ nama_layanan: '', harga: '', satuan: 'pcs' });
  const [editingServiceId, setEditingServiceId] = useState(null);
  const [savingService, setSavingService] = useState(false);
  const [savingOperationalStatus, setSavingOperationalStatus] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [celebrationId, setCelebrationId] = useState(0);
  const isOwner = user?.peran === 'pemilik_laundry';
  const isTakmir = user?.peran === 'takmir';
  const isAdmin = user?.peran === 'admin';

  const flash = useCallback((message, tone = 'error') => {
    setNotice(message);
    setNoticeTone(tone);
    window.setTimeout(() => setNotice(''), 5000);
  }, []);

  const acceptSession = useCallback((session, celebrateLogin = false) => {
    saveSession(session);
    setUser(session.user);
    if (celebrateLogin) setCelebrationId((current) => current + 1);
    setTab(session.user?.peran === 'takmir' ? 'directory' : session.user?.peran === 'admin' ? 'verification' : 'orders');
    const rawLat = session.user?.lat_masjid;
    const rawLng = session.user?.lng_masjid;
    const lat = Number(rawLat);
    const lng = Number(rawLng);
    setCenter(rawLat != null && rawLng != null && isValidCoordinate(lat, lng)
      ? { lat, lng }
      : DEFAULT_SEARCH_CENTER);
  }, []);

  useEffect(() => {
    if (!localStorage.getItem('mitralaundry-token')) {
      setReady(true);
      return;
    }
    api('/auth/me').then(({ user: current }) => {
      setUser(current);
      setTab(current.peran === 'takmir' ? 'directory' : current.peran === 'admin' ? 'verification' : 'orders');
      const rawLat = current.lat_masjid;
      const rawLng = current.lng_masjid;
      const lat = Number(rawLat);
      const lng = Number(rawLng);
      setCenter(rawLat != null && rawLng != null && isValidCoordinate(lat, lng)
        ? { lat, lng }
        : DEFAULT_SEARCH_CENTER);
    }).catch((error) => {
      clearSession();
      setNotice(error.message);
    }).finally(() => setReady(true));
  }, []);

  const loadOrders = useCallback(async () => {
    const result = await api('/orders');
    setOrders(result.orders);
  }, []);

  const loadServices = useCallback(async () => {
    if (!user?.id_laundry) return;
    const result = await api(`/services?laundryId=${user.id_laundry}`);
    setServices(result.services);
  }, [user?.id_laundry]);

  const loadPending = useCallback(async () => {
    const result = await api('/admin/laundries?status=menunggu_verifikasi');
    setPending(result.laundries);
  }, []);

  const loadPartnerships = useCallback(async () => {
    const result = await api('/admin/partnerships');
    setPartnerships({
      laundries: result.laundries || [],
      masjid: result.masjid || [],
    });
  }, []);

  useEffect(() => {
    if (!user) return;
    loadOrders().catch((error) => flash(error.message));
    if (isOwner) loadServices().catch((error) => flash(error.message));
    if (isAdmin) {
      loadPending().catch((error) => flash(error.message));
      loadPartnerships().catch((error) => flash(error.message));
    }
  }, [user, isOwner, isAdmin, loadOrders, loadServices, loadPending, loadPartnerships, flash]);

  const search = async (event) => {
    event?.preventDefault();
    if (!center || !Number.isFinite(center.lat) || !Number.isFinite(center.lng)) {
      flash('Pilih lokasi pencarian melalui GPS, nama wilayah, atau klik titik pada peta.');
      return;
    }
    setLoading(true);
    try {
      const query = new URLSearchParams({
        lat: String(center.lat), lng: String(center.lng), radiusKm: String(radiusKm),
      });
      if (serviceFilter) query.set('service', serviceFilter);
      if (searchText.trim()) query.set('q', searchText.trim());
      const result = await api(`/laundries?${query}`);
      setLaundries(result.laundries);
      if (result.laundries.length === 0) flash('Belum ada mitra terverifikasi dalam jangkauan yang sesuai.', 'success');
    } catch (error) {
      flash(error.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user && isTakmir && isValidCoordinate(center?.lat, center?.lng)) search();
  }, [user, isTakmir, center?.lat, center?.lng, radiusKm]);

  const findLocation = async (event) => {
    event.preventDefault();
    const queryText = locationQuery.trim();
    if (!queryText) {
      setGeocodeError('Masukkan nama kota, kecamatan, atau wilayah yang ingin dicari.');
      return;
    }

    setGeocoding(true);
    setGeocodeError('');
    setPlaceMatches([]);
    try {
      const params = new URLSearchParams({
        q: queryText,
        format: 'jsonv2',
        limit: '5',
      });
      const response = await fetch(`https://nominatim.openstreetmap.org/search?${params}`);
      if (!response.ok) {
        throw new Error(response.status === 429
          ? 'Pencarian lokasi sedang dibatasi. Tunggu sebentar lalu coba lagi.'
          : 'Layanan pencarian lokasi tidak tersedia. Coba kembali nanti.');
      }
      const places = await response.json();
      if (!places.length) {
        setGeocodeError('Lokasi tidak ditemukan. Coba nama wilayah yang lebih spesifik.');
        return;
      }
      if (!Number.isFinite(Number(places[0].lat)) || !Number.isFinite(Number(places[0].lon))) {
        throw new Error('Lokasi yang ditemukan tidak memiliki koordinat yang valid.');
      }
      setPlaceMatches(places);
      setSelectedPlaceId(String(places[0].place_id));
      setCenter({ lat: Number(places[0].lat), lng: Number(places[0].lon) });
      setLocationQuery(places[0].display_name);
    } catch (error) {
      setGeocodeError(error.message || 'Lokasi tidak dapat dicari. Periksa koneksi internet Anda.');
    } finally {
      setGeocoding(false);
    }
  };

  const choosePlace = (place) => {
    const lat = Number(place.lat);
    const lng = Number(place.lon);
    if (!isValidCoordinate(lat, lng)) {
      setGeocodeError('Lokasi yang dipilih tidak memiliki koordinat yang valid.');
      return;
    }
    setSelectedPlaceId(String(place.place_id));
    setCenter({ lat, lng });
    setLocationQuery(place.display_name);
  };

  const useLocation = () => {
    if (!navigator.geolocation) {
      flash('Browser tidak mendukung lokasi otomatis. Klik titik lokasi pada peta.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => setCenter({ lat: coords.latitude, lng: coords.longitude }),
      () => flash('Lokasi tidak dapat diakses. Izinkan akses lokasi atau klik titik pada peta.'),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const openOrderDialog = async (laundry = null) => {
    setOrderModalOpen(true);
    setOrderLaundryId(laundry?.id_laundry ?? null);
    setLoadingOrderLaundries(true);
    try {
      const result = await api('/laundries/verified');
      setOrderLaundries(result.laundries);
      if (!result.laundries.length) flash('Belum ada mitra terverifikasi yang tersedia untuk dipesan.');
      if (!laundry && result.laundries.length) setOrderLaundryId(result.laundries[0].id_laundry);
    } catch (error) {
      setOrderLaundries([]);
      flash(error.message);
    } finally {
      setLoadingOrderLaundries(false);
    }
  };

  const submitOrder = async (order) => {
    setBusy(true);
    try {
      await api('/orders', {
        method: 'POST',
        body: JSON.stringify(order),
      });
      await loadOrders();
      setOrderModalOpen(false);
      setTab('orders');
      setCelebrationId((current) => current + 1);
      flash('Pesanan berhasil dikirim ke mitra.', 'success');
    } catch (error) {
      flash(error.message);
    } finally {
      setBusy(false);
    }
  };

  const updateOrder = async (id, status) => {
    try {
      await api(`/orders/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
      await loadOrders();
      flash('Status pesanan berhasil diperbarui.', 'success');
    } catch (error) {
      flash(error.message);
    }
  };

  const updateVerification = async (id, status) => {
    try {
      await api(`/admin/laundries/${id}/verification`, { method: 'PATCH', body: JSON.stringify({ status }) });
      await loadPending();
      flash(`Mitra ${status === 'disetujui' ? 'disetujui' : 'ditolak'}.`, 'success');
    } catch (error) {
      flash(error.message);
    }
  };

  const updateOperationalStatus = async () => {
    const status = user.status_operasional === 'tutup_sementara' ? 'buka' : 'tutup_sementara';
    setSavingOperationalStatus(true);
    try {
      const result = await api('/laundries/me/operational-status', {
        method: 'PATCH',
        body: JSON.stringify({ status_operasional: status }),
      });
      setUser((current) => ({ ...current, status_operasional: result.status_operasional }));
      flash(`Status toko diperbarui menjadi ${status === 'buka' ? 'Buka' : 'Tutup Sementara'}.`, 'success');
    } catch (error) {
      flash(error.message);
    } finally {
      setSavingOperationalStatus(false);
    }
  };

  const addService = async (event) => {
    event.preventDefault();
    setSavingService(true);
    try {
      const payload = { ...serviceForm, harga: Number(serviceForm.harga) };
      if (editingServiceId) {
        await api(`/services/${editingServiceId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        await api('/services', { method: 'POST', body: JSON.stringify(payload) });
      }
      setServiceForm({ nama_layanan: '', harga: '', satuan: 'pcs' });
      setEditingServiceId(null);
      await loadServices();
      flash(editingServiceId ? 'Layanan berhasil diperbarui.' : 'Layanan berhasil ditambahkan.', 'success');
    } catch (error) {
      flash(error.message);
    } finally {
      setSavingService(false);
    }
  };

  const editService = (service) => {
    setEditingServiceId(service.id_layanan);
    setServiceForm({
      nama_layanan: service.nama_layanan,
      harga: String(service.harga),
      satuan: service.satuan,
    });
  };

  const cancelServiceEdit = () => {
    setEditingServiceId(null);
    setServiceForm({ nama_layanan: '', harga: '', satuan: 'pcs' });
  };

  const toggleService = async (service) => {
    try {
      await api(`/services/${service.id_layanan}`, {
        method: 'PATCH',
        body: JSON.stringify({ aktif: !service.aktif }),
      });
      await loadServices();
    } catch (error) {
      flash(error.message);
    }
  };

  const deleteService = async (service) => {
    if (!window.confirm(`Hapus layanan "${service.nama_layanan}"?`)) return;
    try {
      await api(`/services/${service.id_layanan}`, { method: 'DELETE' });
      if (editingServiceId === service.id_layanan) cancelServiceEdit();
      await loadServices();
      flash('Layanan berhasil dihapus.', 'success');
    } catch (error) {
      flash(error.message);
    }
  };

  const logout = () => {
    clearSession();
    setUser(null);
    setOrders([]);
    setLaundries([]);
    setOrderLaundries([]);
    setOrderModalOpen(false);
  };

  const activeServices = useMemo(() => laundries.flatMap((laundry) =>
    laundry.layanan.map((service) => ({ ...service, id_laundry: laundry.id_laundry, nama_laundry: laundry.nama_laundry })),
  ), [laundries]);
  const filteredPartnershipLaundries = useMemo(() => {
    const query = partnershipSearch.trim().toLocaleLowerCase('id');
    if (!query) return partnerships.laundries;
    return partnerships.laundries.filter((laundry) =>
      laundry.nama_laundry.toLocaleLowerCase('id').includes(query) ||
      laundry.masjid.some((mosque) => mosque.nama_masjid.toLocaleLowerCase('id').includes(query)),
    );
  }, [partnerships.laundries, partnershipSearch]);
  const filteredPartnershipMosques = useMemo(() => {
    const query = partnershipSearch.trim().toLocaleLowerCase('id');
    if (!query) return partnerships.masjid;
    return partnerships.masjid.filter((mosque) =>
      mosque.nama_masjid.toLocaleLowerCase('id').includes(query) ||
      mosque.laundry.some((laundry) => laundry.nama_laundry.toLocaleLowerCase('id').includes(query)),
    );
  }, [partnerships.masjid, partnershipSearch]);
  if (!ready) return <div className="loading-screen"><span className="spinner" />Menyiapkan ruang kerja…</div>;
  if (!user) return <AuthScreen onSession={acceptSession} />;

  const tabs = isTakmir
    ? [['directory', 'Cari mitra', 'search'], ['orders', 'Pesanan saya', 'order']]
    : isOwner
      ? [['orders', 'Pesanan masuk', 'order'], ['services', 'Layanan & harga', 'shop']]
      : [['verification', 'Verifikasi mitra', 'check'], ['partnerships', 'Laundry & masjid', 'shop']];

  return (
    <>
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="#" onClick={(event) => event.preventDefault()}>
          <span className="brand-mark"><Icon name="basket" size={19} /></span>
          <span>Mitra<span className="brand-accent">Laundry</span></span>
        </a>
        <nav className="main-nav" aria-label="Navigasi utama">
          {tabs.map(([id, label, icon]) => <button key={id} className={`nav-link ${tab === id ? 'nav-active' : ''}`}
            onClick={() => setTab(id)}><Icon name={icon} size={17} />{label}
            {id === 'orders' && orders.some((order) => order.status === 'menunggu_konfirmasi') &&
              <span className="nav-count">{orders.filter((order) => order.status === 'menunggu_konfirmasi').length}</span>}
          </button>)}
        </nav>
        <div className="account-menu">
          <div className="avatar">{(user.nama_lengkap || 'U').slice(0, 1).toUpperCase()}</div>
          <div className="account-copy"><strong>{user.nama_lengkap}</strong><span>{roleName[user.peran]}</span></div>
          <button className="icon-button" title="Keluar" onClick={logout}><Icon name="logout" /></button>
        </div>
      </header>

      <main className="workspace">
        <div className="page-heading">
          <div><span className="eyebrow">{isTakmir ? 'DIREKTORI MITRA' : isOwner ? 'PANEL MITRA' : 'PANEL ADMINISTRATOR'}</span>
            <h1>{isTakmir ? 'Jaga perlengkapan ibadah tetap bersih.' : isOwner ? 'Kelola layanan dengan mudah.' : 'Mitra terpercaya, layanan terjaga.'}</h1>
            <p>{isTakmir ? 'Temukan laundry yang memahami kebutuhan masjid Anda.' : isOwner ? 'Kelola pesanan dan harga layanan di satu tempat.' : 'Tinjau dan verifikasi mitra laundry yang bergabung.'}</p>
          </div>
          {isTakmir && <button className="button button-outline location-button" onClick={useLocation}><Icon name="locate" /> Gunakan lokasi saya</button>}
        </div>
        <Notice tone={noticeTone} onClose={() => setNotice('')}>{notice}</Notice>

        {isTakmir && tab === 'directory' && <>
          <section className="search-layout">
            <div className="search-panel panel">
              <div className="section-title"><span className="icon-soft"><Icon name="search" /></span>
                <div><h2>Cari laundry terdekat</h2><p>Hasil hanya menampilkan mitra yang sudah terverifikasi.</p></div>
              </div>
              <div className="search-form">
                <form className="location-search-form" onSubmit={findLocation}>
                  <label className="field"><span>Cari nama lokasi atau wilayah</span>
                    <input value={locationQuery} onChange={(event) => setLocationQuery(event.target.value)}
                      placeholder="Contoh: Pangkalpinang" /></label>
                  <button className="button button-outline" disabled={geocoding}>
                    <Icon name="pin" size={16} /> {geocoding ? 'Mencari lokasi…' : 'Cari lokasi'}
                  </button>
                </form>
                {geocodeError && <p className="geocode-error" role="status">{geocodeError}</p>}
                {placeMatches.length > 1 && <label className="field place-results"><span>Hasil lokasi</span>
                  <select value={selectedPlaceId} onChange={(event) => {
                    const selected = placeMatches.find((place) => String(place.place_id) === event.target.value);
                    if (selected) choosePlace(selected);
                  }}>
                    {placeMatches.map((place) => <option key={place.place_id} value={place.place_id}>{place.display_name}</option>)}
                  </select>
                </label>}
                <form className="search-filter-form" onSubmit={search}>
                  <label className="field"><span>Nama laundry atau area</span>
                    <input value={searchText} onChange={(event) => setSearchText(event.target.value)} placeholder="Contoh: laundry karpet" /></label>
                  <label className="field"><span>Jenis layanan</span>
                    <select value={serviceFilter} onChange={(event) => setServiceFilter(event.target.value)}>
                      <option value="">Semua layanan</option>
                      {[...new Set(activeServices.map((service) => service.nama_layanan))]
                        .sort((a, b) => a.localeCompare(b, 'id'))
                        .map((name) => <option key={name} value={name}>{name}</option>)}
                    </select>
                  </label>
                  <label className="field"><span>Radius pencarian</span>
                    <select value={radiusKm} onChange={(event) => setRadiusKm(Number(event.target.value))}>
                      {SEARCH_RADII.map((radius) => <option key={radius} value={radius}>{radius} km</option>)}
                    </select>
                  </label>
                  <button className="button button-primary search-submit" disabled={loading}>
                    <Icon name="search" size={16} /> {loading ? 'Mencari…' : 'Cari mitra'}
                  </button>
                </form>
              </div>
              <div className="coordinate-row"><Icon name="pin" size={15} />
                {center ? `${center.lat.toFixed(5)}, ${center.lng.toFixed(5)}` : 'Pilih lokasi pada peta'}
                <span>Radius {radiusKm} km</span>
              </div>
            </div>
            <div className="map-panel panel"><div className="panel-heading"><div><h2>Peta mitra</h2>
              <p>{laundries.length} mitra sesuai lokasi dan jangkauan</p></div>
              <span className="map-legend"><i /> Laundry terverifikasi</span></div>
              <MapView center={center} laundries={laundries} radiusKm={radiusKm} onChoose={setCenter} />
              <p className="map-attribution">Pencarian lokasi: © OpenStreetMap contributors (Nominatim).</p>
            </div>
          </section>
          <section className="results-section">
            <div className="section-heading"><div><span className="eyebrow">HASIL PENCARIAN</span>
              <h2>Pilihan mitra di sekitar Anda <span className="result-count">{laundries.length}</span></h2></div>
              <span className="sort-label"><Icon name="pin" size={15} /> Diurutkan berdasarkan jarak</span>
            </div>
            {laundries.length ? <div className="laundry-grid">
              {laundries.map((laundry) => <article className="laundry-card panel" key={laundry.id_laundry}>
                <div className="laundry-card-head">
                  <div className="laundry-avatar"><Icon name="shop" size={20} /></div>
                  <div className="laundry-badges">
                    <div className="laundry-distance">{laundry.jarak_km} km</div>
                    <span className={`operational-badge ${laundry.status_operasional === 'tutup_sementara' ? 'operational-closed' : 'operational-open'}`}>
                      <i /> {laundry.status_operasional === 'tutup_sementara' ? 'Tutup Sementara' : 'Buka'}
                    </span>
                  </div>
                </div>
                <h3>{laundry.nama_laundry}</h3>
                <p className="laundry-address"><Icon name="pin" size={14} />{laundry.alamat}</p>
                <div className="verified-label"><Icon name="check" size={14} /> Mitra resmi terverifikasi</div>
                {laundry.status_operasional === 'tutup_sementara' && <p className="closed-store-warning" role="status">
                  Mitra sedang tutup sementara dan belum menerima pesanan baru.
                </p>}
                <div className="service-list">
                  {laundry.layanan.map((service) => <div className="service-row" key={service.id_layanan}>
                    <div><strong>{service.nama_layanan}</strong>
                      <span>{service.harga != null ? `${money(service.harga)} / ${service.satuan || 'satuan'}` : 'Harga dikonfirmasi mitra'}</span>
                    </div>
                  </div>)}
                  {!laundry.layanan.length && <span className="muted">Belum ada layanan aktif.</span>}
                </div>
                <button className="button button-primary partner-order-button"
                  disabled={!laundry.layanan.length || laundry.status_operasional === 'tutup_sementara'}
                  onClick={() => openOrderDialog(laundry)}>
                  {laundry.status_operasional === 'tutup_sementara' ? 'Tutup sementara' : <>Buat pesanan <Icon name="arrow" size={15} /></>}
                </button>
                <ContactLinks phone={laundry.telepon}
                  message={`Halo ${laundry.nama_laundry}, saya ${user.nama_lengkap}. Saya ingin bertanya mengenai layanan: ${laundry.layanan.map((service) => service.nama_layanan).join(', ') || 'laundry perlengkapan ibadah'}.`}
                  instagram={laundry.instagram} />
                <a className="phone-link" href={`tel:${laundry.telepon}`}>Telepon · {laundry.telepon}</a>
              </article>)}
            </div> : <div className="empty-state panel"><span className="empty-icon"><Icon name="pin" size={24} /></span>
              <h3>Belum ada mitra dalam jangkauan</h3><p>Coba lokasi lain di peta atau hapus filter pencarian.</p></div>}
          </section>
        </>}

        {isTakmir && tab === 'orders' && <section className="content-section">
          <div className="section-heading"><div><span className="eyebrow">RIWAYAT & PELACAKAN</span>
            <h2>Pesanan saya</h2></div>
            <div className="order-list-actions">
              <button className="button button-primary" onClick={() => openOrderDialog()}><Icon name="plus" size={16} /> Buat pesanan</button>
              <button className="button button-outline" onClick={() => loadOrders().catch((error) => flash(error.message))}>Muat ulang</button>
            </div>
          </div>
          {orders.length ? <div className="orders-grid">{orders.map((order) => <OrderCard key={order.id_pesanan}
            order={order} role={user.peran} onUpdate={updateOrder} />)}</div>
            : <div className="empty-state panel"><span className="empty-icon"><Icon name="order" size={24} /></span>
              <h3>Belum ada pesanan</h3><p>Pesanan yang Anda buat akan muncul dan dapat dipantau di sini.</p></div>}
        </section>}

        {isOwner && tab === 'orders' && <section className="content-section">
          <div className="section-heading"><div><span className="eyebrow">OPERASIONAL LAUNDRY</span>
            <h2>Pesanan masuk <span className="result-count">{orders.length}</span></h2></div>
            <div className="owner-status-actions">
              <span className={`verification-chip ${user.status_verifikasi === 'disetujui' ? 'approved' : 'waiting'}`}>
                <i /> {user.status_verifikasi === 'disetujui' ? 'Mitra terverifikasi' : 'Menunggu verifikasi'}
              </span>
              <button type="button" className={`operational-toggle ${user.status_operasional === 'tutup_sementara' ? 'operational-toggle-closed' : 'operational-toggle-open'}`}
                onClick={updateOperationalStatus} disabled={savingOperationalStatus || !user.id_laundry}
                aria-pressed={user.status_operasional === 'buka'}>
                <Icon name={user.status_operasional === 'tutup_sementara' ? 'pause' : 'check'} size={15} />
                {savingOperationalStatus ? 'Menyimpan…' : user.status_operasional === 'tutup_sementara' ? 'Buka Toko' : 'Tutup Sementara'}
              </button>
            </div></div>
          {orders.length ? <div className="orders-grid">{orders.map((order) => <OrderCard key={order.id_pesanan}
            order={order} role={user.peran} onUpdate={updateOrder} />)}</div>
            : <div className="empty-state panel"><span className="empty-icon"><Icon name="order" size={24} /></span>
              <h3>Belum ada pesanan masuk</h3><p>Pesanan dari pengurus masjid akan muncul di halaman ini.</p></div>}
        </section>}

        {isOwner && tab === 'services' && <section className="content-section services-layout">
          <div className="service-manager panel">
            <div className="section-heading"><div><span className="eyebrow">KATALOG</span>
              <h2>{editingServiceId ? 'Edit layanan' : 'Tambah layanan'}</h2></div></div>
            <form className="add-service-form" onSubmit={addService}>
              <Field label="Nama layanan" placeholder="Contoh: Cuci karpet" maxLength={255} value={serviceForm.nama_layanan}
                onChange={(event) => setServiceForm((current) => ({ ...current, nama_layanan: event.target.value }))} required />
              <div className="form-grid">
                <Field label="Harga (Rp)" type="number" min="0" step="0.01" placeholder="12000"
                  value={serviceForm.harga} onChange={(event) => setServiceForm((current) => ({ ...current, harga: event.target.value }))} required />
                <Field label="Satuan" placeholder="pcs, kg, m²" maxLength={50} value={serviceForm.satuan}
                  onChange={(event) => setServiceForm((current) => ({ ...current, satuan: event.target.value }))} required />
              </div>
              <div className="service-form-actions">
                <button className="button button-primary" disabled={savingService}>
                  <Icon name={editingServiceId ? 'check' : 'plus'} size={16} />
                  {savingService ? 'Menyimpan…' : editingServiceId ? 'Simpan perubahan' : 'Tambah layanan'}
                </button>
                {editingServiceId && <button type="button" className="button button-outline" onClick={cancelServiceEdit} disabled={savingService}>Batal edit</button>}
              </div>
            </form>
          </div>
          <div className="service-list-panel panel"><div className="panel-heading"><div><h2>Daftar layanan</h2>
            <p>Harga dan satuan yang tampil kepada pengurus masjid.</p></div><span className="result-count">{services.length}</span></div>
            {services.length ? services.map((service) => <div className={`manage-service ${service.aktif ? '' : 'service-disabled'}`} key={service.id_layanan}>
              <div className="managed-service-info"><strong>{service.nama_layanan}</strong>
                <span>{money(service.harga)} / {service.satuan} · {service.aktif ? 'Aktif' : 'Nonaktif'}</span>
              </div>
              <div className="managed-service-actions">
                <button type="button" className="text-button service-edit-button" onClick={() => editService(service)}>Edit</button>
                <button type="button" className={`toggle ${service.aktif ? 'toggle-on' : ''}`} onClick={() => toggleService(service)}
                  aria-label={service.aktif ? 'Nonaktifkan layanan' : 'Aktifkan layanan'} aria-pressed={Boolean(service.aktif)}><i /></button>
                <button type="button" className="text-button service-delete-button" onClick={() => deleteService(service)}>Hapus</button>
              </div>
            </div>) : <div className="empty-mini">Belum ada layanan. Tambahkan layanan pertama Anda.</div>}
          </div>
        </section>}

        {isAdmin && tab === 'verification' && <section className="content-section">
          <div className="section-heading"><div><span className="eyebrow">PENJAMINAN MUTU</span>
            <h2>Menunggu verifikasi <span className="result-count">{pending.length}</span></h2>
            <p className="muted">Mitra hanya tampil di pencarian setelah disetujui admin.</p></div>
            <button className="button button-outline" onClick={() => loadPending().catch((error) => flash(error.message))}>Muat ulang</button></div>
          {pending.length ? <div className="verification-grid">{pending.map((partner) => <article className="verification-card panel" key={partner.id_laundry}>
            <div className="laundry-card-head"><div className="laundry-avatar"><Icon name="shop" size={20} /></div>
              <span className="verification-chip waiting"><i /> Perlu ditinjau</span></div>
            <h3>{partner.nama_laundry}</h3><p>{partner.alamat}</p>
            <div className="partner-detail"><span>Pemilik</span><strong>{partner.nama_lengkap}</strong></div>
            <div className="partner-detail"><span>Telepon</span><strong>{partner.telepon} · {partner.nomor_hp}</strong></div>
            <div className="partner-detail"><span>Area layanan</span><strong>Radius {partner.area_layanan} km</strong></div>
            <div className="partner-detail"><span>Koordinat</span><strong>{Number(partner.lat).toFixed(5)}, {Number(partner.lng).toFixed(5)}</strong></div>
            <div className="verification-services">
              <span>Layanan yang ditawarkan</span>
              {partner.layanan?.length
                ? <ul>{partner.layanan.map((service) => <li key={service.id_layanan}>
                    <span>{service.nama_layanan} <small>{money(service.harga)} / {service.satuan}</small></span>
                    <small className={service.aktif ? 'service-status-active' : 'service-status-inactive'}>
                      {service.aktif ? 'Aktif' : 'Nonaktif'}
                    </small>
                  </li>)}</ul>
                : <p>Belum ada layanan yang ditambahkan.</p>}
            </div>
            <div className="verification-actions">
              <button className="button button-primary" onClick={() => updateVerification(partner.id_laundry, 'disetujui')}>
                <Icon name="check" size={16} /> Setujui mitra</button>
              <button className="button button-outline" onClick={() => updateVerification(partner.id_laundry, 'ditolak')}>Tolak</button>
            </div>
          </article>)}</div> : <div className="empty-state panel"><span className="empty-icon"><Icon name="check" size={24} /></span>
            <h3>Semua pengajuan sudah ditinjau</h3><p>Pengajuan mitra baru akan muncul di sini.</p></div>}
        </section>}

        {isAdmin && tab === 'partnerships' && <section className="content-section">
          <div className="section-heading partnership-heading">
            <div><span className="eyebrow">JARINGAN MITRA</span>
              <h2>Laundry Bermitra &amp; Masjid Terhubung</h2>
              <p className="muted">Relasi masjid dan laundry dihitung dari transaksi pesanan yang tercatat.</p>
            </div>
            <button className="button button-outline" onClick={() => loadPartnerships().catch((error) => flash(error.message))}>
              Muat ulang
            </button>
          </div>
          <label className="field partnership-search">
            <span>Cari nama laundry atau masjid</span>
            <input value={partnershipSearch} onChange={(event) => setPartnershipSearch(event.target.value)}
              placeholder="Ketik nama laundry atau masjid" />
          </label>
          <div className="partnership-section panel">
            <div className="panel-heading"><div><h2>Laundry terverifikasi</h2>
              <p>{filteredPartnershipLaundries.length} laundry ditampilkan</p></div></div>
            {filteredPartnershipLaundries.length ? <div className="partnership-table-wrap">
              <table className="partnership-table">
                <thead><tr><th>Nama laundry</th><th>Status toko</th><th>Masjid terhubung</th></tr></thead>
                <tbody>{filteredPartnershipLaundries.map((laundry) => <tr key={laundry.id_laundry}>
                  <td>{laundry.nama_laundry}</td>
                  <td><span className={`operational-badge ${laundry.status_operasional === 'tutup_sementara' ? 'operational-closed' : 'operational-open'}`}>
                    <i /> {laundry.status_operasional === 'tutup_sementara' ? 'Tutup Sementara' : 'Buka'}
                  </span></td>
                  <td>{laundry.masjid.length
                    ? <div className="partnership-tags">{laundry.masjid.map((mosque) =>
                        <span className="partnership-tag" key={mosque.id_masjid}>{mosque.nama_masjid}</span>)}</div>
                    : <span className="partnership-empty">Belum ada transaksi dengan masjid.</span>}</td>
                </tr>)}</tbody>
              </table>
            </div> : <div className="empty-mini partnership-empty-state">Tidak ada laundry yang cocok dengan pencarian.</div>}
          </div>
          <div className="partnership-section panel">
            <div className="panel-heading"><div><h2>Masjid terdaftar</h2>
              <p>{filteredPartnershipMosques.length} masjid ditampilkan</p></div></div>
            {filteredPartnershipMosques.length ? <div className="partnership-table-wrap">
              <table className="partnership-table">
                <thead><tr><th>Nama masjid</th><th>Alamat</th><th>Laundry mitra</th></tr></thead>
                <tbody>{filteredPartnershipMosques.map((mosque) => <tr key={mosque.id_masjid}>
                  <td>{mosque.nama_masjid}</td>
                  <td>{mosque.alamat}</td>
                  <td>{mosque.laundry.length
                    ? <div className="partnership-tags">{mosque.laundry.map((laundry) =>
                        <span className="partnership-tag" key={laundry.id_laundry}>{laundry.nama_laundry}</span>)}</div>
                    : <span className="partnership-empty">Belum terhubung melalui transaksi.</span>}</td>
                </tr>)}</tbody>
              </table>
            </div> : <div className="empty-mini partnership-empty-state">Tidak ada masjid yang cocok dengan pencarian.</div>}
          </div>
        </section>}

        {orderModalOpen && <OrderDialog
          laundries={orderLaundries}
          initialLaundryId={orderLaundryId}
          loading={loadingOrderLaundries}
          busy={busy}
          onClose={() => setOrderModalOpen(false)}
          onSubmit={submitOrder}
        />}

        <footer className="footer-note"><span>Untuk kebersihan dan kenyamanan jamaah.</span>
          <span>Perkiraan jarak dihitung berdasarkan koordinat, bukan rute jalan.</span></footer>
      </main>
    </div>
    {celebrationId > 0 && <SuccessBubbles key={celebrationId} onDone={() => setCelebrationId(0)} />}
    </>
  );
}
