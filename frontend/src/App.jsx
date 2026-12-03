import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, clearSession, saveSession } from './api.js';
import MapView from './MapView.jsx';

const roleName = {
  takmir: 'Pengurus masjid',
  pemilik_laundry: 'Mitra laundry',
  admin: 'Administrator',
};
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
    arrow: <><path d="M5 12h14m-7-7 7 7-7 7" /></>,
    locate: <><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="3" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2" /></>,
    plus: <><path d="M12 5v14M5 12h14" /></>,
    logout: <><path d="M10 17l5-5-5-5m5 5H3" /><path d="M12 3h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7" /></>,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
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
      onSession(await api(path, { method: 'POST', body: JSON.stringify(payload) }));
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
      <div className="order-total"><span>Total pesanan</span><strong>{money(order.total_harga)}</strong></div>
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

export default function App() {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState('directory');
  const [notice, setNotice] = useState('');
  const [noticeTone, setNoticeTone] = useState('error');
  const [laundries, setLaundries] = useState([]);
  const [orders, setOrders] = useState([]);
  const [pending, setPending] = useState([]);
  const [services, setServices] = useState([]);
  const [center, setCenter] = useState(null);
  const [searchText, setSearchText] = useState('');
  const [serviceFilter, setServiceFilter] = useState('');
  const [cart, setCart] = useState([]);
  const [cartNote, setCartNote] = useState('');
  const [serviceForm, setServiceForm] = useState({ nama_layanan: '', harga: '', satuan: 'pcs' });
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const isOwner = user?.peran === 'pemilik_laundry';
  const isTakmir = user?.peran === 'takmir';
  const isAdmin = user?.peran === 'admin';

  const flash = useCallback((message, tone = 'error') => {
    setNotice(message);
    setNoticeTone(tone);
    window.setTimeout(() => setNotice(''), 5000);
  }, []);

  const acceptSession = useCallback((session) => {
    saveSession(session);
    setUser(session.user);
    setTab(session.user?.peran === 'takmir' ? 'directory' : session.user?.peran === 'admin' ? 'verification' : 'orders');
    const lat = session.user?.lat_masjid;
    const lng = session.user?.lng_masjid;
    if (lat != null && lng != null) setCenter({ lat: Number(lat), lng: Number(lng) });
  }, []);

  useEffect(() => {
    if (!localStorage.getItem('mitralaundry-token')) {
      setReady(true);
      return;
    }
    api('/auth/me').then(({ user: current }) => {
      setUser(current);
      setTab(current.peran === 'takmir' ? 'directory' : current.peran === 'admin' ? 'verification' : 'orders');
      if (current.lat_masjid != null) setCenter({ lat: Number(current.lat_masjid), lng: Number(current.lng_masjid) });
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

  useEffect(() => {
    if (!user) return;
    loadOrders().catch((error) => flash(error.message));
    if (isOwner) loadServices().catch((error) => flash(error.message));
    if (isAdmin) loadPending().catch((error) => flash(error.message));
  }, [user, isOwner, isAdmin, loadOrders, loadServices, loadPending, flash]);

  const search = async (event) => {
    event?.preventDefault();
    if (!center) {
      flash('Pilih lokasi pencarian melalui GPS atau klik titik pada peta.');
      return;
    }
    setLoading(true);
    try {
      const query = new URLSearchParams({
        lat: String(center.lat), lng: String(center.lng), radiusKm: '50',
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
    if (user && isTakmir && center) search();
  }, [user, isTakmir, center?.lat, center?.lng]);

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

  const addToCart = (laundry, service) => {
    if (cart.length && cart[0].id_laundry !== laundry.id_laundry) {
      flash('Satu pesanan hanya dapat berisi layanan dari satu laundry.');
      return;
    }
    setCart((items) => {
      const current = items.find((item) => item.id_layanan === service.id_layanan);
      if (current) return items.map((item) => item.id_layanan === service.id_layanan
        ? { ...item, kuantitas: Number(item.kuantitas) + 1 } : item);
      return [...items, {
        id_laundry: laundry.id_laundry,
        nama_laundry: laundry.nama_laundry,
        id_layanan: service.id_layanan,
        nama_layanan: service.nama_layanan,
        harga: service.harga,
        satuan: service.satuan,
        kuantitas: 1,
      }];
    });
  };

  const submitOrder = async () => {
    if (!cart.length) return;
    setBusy(true);
    try {
      await api('/orders', {
        method: 'POST',
        body: JSON.stringify({
          items: cart.map(({ id_layanan, kuantitas }) => ({ id_layanan, kuantitas })),
          catatan: cartNote,
        }),
      });
      setCart([]);
      setCartNote('');
      await loadOrders();
      setTab('orders');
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

  const addService = async (event) => {
    event.preventDefault();
    try {
      await api('/services', { method: 'POST', body: JSON.stringify({
        ...serviceForm, harga: Number(serviceForm.harga),
      }) });
      setServiceForm({ nama_layanan: '', harga: '', satuan: 'pcs' });
      await loadServices();
      flash('Layanan berhasil ditambahkan.', 'success');
    } catch (error) {
      flash(error.message);
    }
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

  const logout = () => {
    clearSession();
    setUser(null);
    setOrders([]);
    setLaundries([]);
    setCart([]);
  };

  const activeServices = useMemo(() => laundries.flatMap((laundry) =>
    laundry.layanan.map((service) => ({ ...service, id_laundry: laundry.id_laundry, nama_laundry: laundry.nama_laundry })),
  ), [laundries]);
  const cartTotal = cart.reduce((total, item) => total + Number(item.harga) * Number(item.kuantitas), 0);

  if (!ready) return <div className="loading-screen"><span className="spinner" />Menyiapkan ruang kerja…</div>;
  if (!user) return <AuthScreen onSession={acceptSession} />;

  const tabs = isTakmir
    ? [['directory', 'Cari mitra', 'search'], ['orders', 'Pesanan saya', 'order']]
    : isOwner
      ? [['orders', 'Pesanan masuk', 'order'], ['services', 'Layanan & harga', 'shop']]
      : [['verification', 'Verifikasi mitra', 'check']];

  return (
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
              <form className="search-form" onSubmit={search}>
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
                <button className="button button-primary search-submit" disabled={loading}>
                  <Icon name="search" size={16} /> {loading ? 'Mencari…' : 'Cari mitra'}
                </button>
              </form>
              <div className="coordinate-row"><Icon name="pin" size={15} />
                {center ? `${center.lat.toFixed(5)}, ${center.lng.toFixed(5)}` : 'Pilih lokasi pada peta'}
                <span>Jangkauan hingga 50 km</span>
              </div>
            </div>
            <div className="map-panel panel"><div className="panel-heading"><div><h2>Peta mitra</h2>
              <p>{laundries.length} mitra sesuai lokasi dan jangkauan</p></div>
              <span className="map-legend"><i /> Laundry terverifikasi</span></div>
              <MapView center={center} laundries={laundries} onChoose={setCenter} />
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
                  <div className="laundry-distance">{laundry.jarak_km} km</div>
                </div>
                <h3>{laundry.nama_laundry}</h3>
                <p className="laundry-address"><Icon name="pin" size={14} />{laundry.alamat}</p>
                <div className="verified-label"><Icon name="check" size={14} /> Mitra resmi terverifikasi</div>
                <div className="service-list">
                  {laundry.layanan.map((service) => <div className="service-row" key={service.id_layanan}>
                    <div><strong>{service.nama_layanan}</strong><span>{money(service.harga)} / {service.satuan}</span></div>
                    <button className="add-service" title="Tambah ke pesanan" onClick={() => addToCart(laundry, service)}><Icon name="plus" size={17} /></button>
                  </div>)}
                  {!laundry.layanan.length && <span className="muted">Belum ada layanan aktif.</span>}
                </div>
                <a className="phone-link" href={`tel:${laundry.telepon}`}>Hubungi · {laundry.telepon}</a>
              </article>)}
            </div> : <div className="empty-state panel"><span className="empty-icon"><Icon name="pin" size={24} /></span>
              <h3>Belum ada mitra dalam jangkauan</h3><p>Coba lokasi lain di peta atau hapus filter pencarian.</p></div>}
          </section>
          {cart.length > 0 && <aside className="cart-bar">
            <div className="cart-summary"><span className="cart-icon"><Icon name="basket" /></span>
              <div><strong>{cart.length} layanan · {cart[0].nama_laundry}</strong><span>Estimasi {money(cartTotal)}</span></div>
            </div>
            <input aria-label="Catatan pesanan" placeholder="Catatan untuk mitra (opsional)" value={cartNote}
              onChange={(event) => setCartNote(event.target.value)} />
            <button className="button button-primary" onClick={submitOrder} disabled={busy}>Buat pesanan <Icon name="arrow" size={16} /></button>
            <button className="text-button" onClick={() => setCart([])}>Kosongkan</button>
          </aside>}
        </>}

        {isTakmir && tab === 'orders' && <section className="content-section">
          <div className="section-heading"><div><span className="eyebrow">RIWAYAT & PELACAKAN</span>
            <h2>Pesanan saya</h2></div><button className="button button-outline" onClick={() => loadOrders().catch((error) => flash(error.message))}>Muat ulang</button></div>
          {orders.length ? <div className="orders-grid">{orders.map((order) => <OrderCard key={order.id_pesanan}
            order={order} role={user.peran} onUpdate={updateOrder} />)}</div>
            : <div className="empty-state panel"><span className="empty-icon"><Icon name="order" size={24} /></span>
              <h3>Belum ada pesanan</h3><p>Pesanan yang Anda buat akan muncul dan dapat dipantau di sini.</p></div>}
        </section>}

        {isOwner && tab === 'orders' && <section className="content-section">
          <div className="section-heading"><div><span className="eyebrow">OPERASIONAL LAUNDRY</span>
            <h2>Pesanan masuk <span className="result-count">{orders.length}</span></h2></div>
            <span className={`verification-chip ${user.status_verifikasi === 'disetujui' ? 'approved' : 'waiting'}`}>
              <i /> {user.status_verifikasi === 'disetujui' ? 'Mitra terverifikasi' : 'Menunggu verifikasi'}
            </span></div>
          {orders.length ? <div className="orders-grid">{orders.map((order) => <OrderCard key={order.id_pesanan}
            order={order} role={user.peran} onUpdate={updateOrder} />)}</div>
            : <div className="empty-state panel"><span className="empty-icon"><Icon name="order" size={24} /></span>
              <h3>Belum ada pesanan masuk</h3><p>Pesanan dari pengurus masjid akan muncul di halaman ini.</p></div>}
        </section>}

        {isOwner && tab === 'services' && <section className="content-section services-layout">
          <div className="service-manager panel">
            <div className="section-heading"><div><span className="eyebrow">KATALOG</span><h2>Layanan & harga</h2></div></div>
            <form className="add-service-form" onSubmit={addService}>
              <Field label="Nama layanan" placeholder="Contoh: Cuci karpet" value={serviceForm.nama_layanan}
                onChange={(event) => setServiceForm((current) => ({ ...current, nama_layanan: event.target.value }))} required />
              <div className="form-grid">
                <Field label="Harga (Rp)" type="number" min="0" step="1000" placeholder="12000"
                  value={serviceForm.harga} onChange={(event) => setServiceForm((current) => ({ ...current, harga: event.target.value }))} required />
                <label className="field"><span>Satuan</span><select value={serviceForm.satuan}
                  onChange={(event) => setServiceForm((current) => ({ ...current, satuan: event.target.value }))}>
                  <option value="pcs">pcs</option><option value="kg">kg</option><option value="m²">m²</option><option value="meter">meter</option>
                </select></label>
              </div>
              <button className="button button-primary"><Icon name="plus" size={16} /> Tambah layanan</button>
            </form>
          </div>
          <div className="service-list-panel panel"><div className="panel-heading"><div><h2>Daftar layanan</h2>
            <p>Harga dan satuan yang tampil kepada pengurus masjid.</p></div><span className="result-count">{services.length}</span></div>
            {services.length ? services.map((service) => <div className={`manage-service ${service.aktif ? '' : 'service-disabled'}`} key={service.id_layanan}>
              <div><strong>{service.nama_layanan}</strong><span>{money(service.harga)} / {service.satuan}</span></div>
              <button className={`toggle ${service.aktif ? 'toggle-on' : ''}`} onClick={() => toggleService(service)}
                aria-label={service.aktif ? 'Nonaktifkan layanan' : 'Aktifkan layanan'}><i /></button>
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
            <div className="verification-actions">
              <button className="button button-primary" onClick={() => updateVerification(partner.id_laundry, 'disetujui')}>
                <Icon name="check" size={16} /> Setujui mitra</button>
              <button className="button button-outline" onClick={() => updateVerification(partner.id_laundry, 'ditolak')}>Tolak</button>
            </div>
          </article>)}</div> : <div className="empty-state panel"><span className="empty-icon"><Icon name="check" size={24} /></span>
            <h3>Semua pengajuan sudah ditinjau</h3><p>Pengajuan mitra baru akan muncul di sini.</p></div>}
        </section>}

        <footer className="footer-note"><span>Untuk kebersihan dan kenyamanan jamaah.</span>
          <span>Perkiraan jarak dihitung berdasarkan koordinat, bukan rute jalan.</span></footer>
      </main>
    </div>
  );
}
