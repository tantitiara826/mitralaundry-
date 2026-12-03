const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000/api';

export async function api(path, options = {}) {
  const token = localStorage.getItem('mitralaundry-token');
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || 'Permintaan gagal. Coba lagi.');
  return payload;
}

export function saveSession(session) {
  localStorage.setItem('mitralaundry-token', session.token);
}

export function clearSession() {
  localStorage.removeItem('mitralaundry-token');
}
