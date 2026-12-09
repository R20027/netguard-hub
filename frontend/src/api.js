import axios from 'axios';

export const isGitHubPages = typeof window !== 'undefined' && (window.location.hostname.endsWith('github.io') || window.location.hostname.endsWith('netlify.app'));

// Helper URL API Dinamis NetGuard Hub
const getApiBaseUrl = () => {
  if (import.meta.env.VITE_API_URL) {
    return import.meta.env.VITE_API_URL;
  }
  if (typeof window !== 'undefined' && window.location) {
    const { protocol, hostname, port } = window.location;
    if (hostname.endsWith('github.io')) {
      const custom = localStorage.getItem('guardhub_backend_url');
      if (custom) return `${custom.replace(/\/+$/, '')}/api/v1`;
      return '/api/v1';
    }
    if (port === '8080' || port === '' || port === '80' || port === '443') {
      return '/api/v1';
    }
    return `${protocol}//${hostname}:8080/api/v1`;
  }
  return 'http://localhost:8080/api/v1';
};

export const API = getApiBaseUrl();

// Pasang token autentikasi jika tersedia di localStorage
if (typeof window !== 'undefined') {
  const savedToken = localStorage.getItem('guardhub_token');
  if (savedToken) {
    axios.defaults.headers.common['Authorization'] = `Bearer ${savedToken}`;
  }
}

// ==================== DEMO USERS STORE (STATIC HOST / OFFLINE FALLBACK) ====================
const DEMO_USERS_KEY = 'guardhub_demo_users';
const DEFAULT_DEMO_PASSWORDS = {
  admin: 'rois_admin',
  noc: 'noc_admin',
  teknisi: 'teknisi_admin',
  bendahara: 'bendahara_admin',
};

const DEFAULT_DEMO_USERS = [
  { id: 1, username: 'admin', role: 'admin', full_name: 'Super Administrator (Rois)', phone: '081234567890', created_at: '2026-11-20 08:00:00' },
  { id: 2, username: 'noc', role: 'noc', full_name: 'NOC Monitoring Specialist', phone: '081234567891', created_at: '2026-11-20 08:00:00' },
  { id: 3, username: 'teknisi', role: 'teknisi', full_name: 'Teknisi Lapangan & PSB', phone: '081234567892', created_at: '2026-11-20 08:00:00' },
  { id: 4, username: 'bendahara', role: 'bendahara', full_name: 'Bendahara & Billing Specialist', phone: '081234567893', created_at: '2026-11-20 08:00:00' },
];

export const isStaticFallbackError = (err) => {
  if (!err) return false;
  const status = err.response?.status;
  return (
    isGitHubPages ||
    !err.response ||
    status === 404 ||
    status === 405 ||
    err.code === 'ERR_NETWORK' ||
    err.code === 'ERR_STATIC_HTML'
  );
};

async function hashDemoSecret(secret) {
  const text = String(secret || '');
  if (typeof window !== 'undefined' && window.crypto?.subtle && typeof TextEncoder !== 'undefined') {
    const buf = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(`netguard:${text}`));
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  return `plain:${text}`;
}

function readRawDemoUsers() {
  try {
    const raw = localStorage.getItem(DEMO_USERS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore corrupt storage
  }
  return DEFAULT_DEMO_USERS.map((u) => ({ ...u }));
}

function writeRawDemoUsers(list) {
  localStorage.setItem(DEMO_USERS_KEY, JSON.stringify(list));
}

export function getDemoUsersList() {
  return readRawDemoUsers().map(({ pass_hash: _passHash, ...rest }) => rest);
}

export async function addDemoUser({ username, password, role, full_name, phone }) {
  const cleanUser = String(username || '').trim().toLowerCase();
  const cleanRole = String(role || '').trim().toLowerCase();
  const cleanName = String(full_name || '').trim();
  const cleanPhone = String(phone || '').trim();
  const cleanPass = String(password || '').trim();

  if (!cleanUser || !cleanPass || !cleanName) {
    return { ok: false, error: 'Semua bidang wajib diisi: username, kata sandi, dan nama lengkap.' };
  }
  if (cleanPass.length < 6) {
    return { ok: false, error: 'Kata sandi minimal 6 karakter.' };
  }
  if (!['admin', 'noc', 'teknisi', 'bendahara'].includes(cleanRole)) {
    return { ok: false, error: 'Role tidak valid.' };
  }

  const users = readRawDemoUsers();
  if (users.some((u) => u.username === cleanUser)) {
    return { ok: false, error: `Username "${cleanUser}" sudah terdaftar.` };
  }

  const nextId = users.reduce((max, u) => Math.max(max, Number(u.id) || 0), 0) + 1;
  const pass_hash = await hashDemoSecret(cleanPass);
  const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
  const newUser = {
    id: nextId,
    username: cleanUser,
    role: cleanRole,
    full_name: cleanName,
    phone: cleanPhone,
    created_at: now,
    pass_hash,
  };
  users.push(newUser);
  writeRawDemoUsers(users);
  const { pass_hash: _ph, ...safeUser } = newUser;
  return { ok: true, user: safeUser };
}

export async function updateDemoUser(id, { full_name, role, phone, password }) {
  const users = readRawDemoUsers();
  const idx = users.findIndex((u) => Number(u.id) === Number(id));
  if (idx === -1) {
    return { ok: false, error: 'Pengguna tidak ditemukan.' };
  }

  const target = { ...users[idx] };
  if (full_name && String(full_name).trim()) {
    target.full_name = String(full_name).trim();
  }
  if (phone !== undefined) {
    target.phone = String(phone).trim();
  }
  if (role) {
    const cleanRole = String(role).trim().toLowerCase();
    if (target.username === 'admin' && cleanRole !== 'admin') {
      return { ok: false, error: 'Akun admin utama tidak boleh diubah rolenya.' };
    }
    if (['admin', 'noc', 'teknisi', 'bendahara'].includes(cleanRole)) {
      target.role = cleanRole;
    }
  }
  if (password && String(password).trim()) {
    const cleanPass = String(password).trim();
    if (cleanPass.length < 6) {
      return { ok: false, error: 'Kata sandi baru minimal 6 karakter.' };
    }
    target.pass_hash = await hashDemoSecret(cleanPass);
  }

  users[idx] = target;
  writeRawDemoUsers(users);
  return { ok: true };
}

export function deleteDemoUser(id) {
  const users = readRawDemoUsers();
  const target = users.find((u) => Number(u.id) === Number(id));
  if (!target) {
    return { ok: false, error: 'Pengguna tidak ditemukan.' };
  }
  if (target.username === 'admin') {
    return { ok: false, error: 'Akun admin utama tidak dapat dihapus!' };
  }
  writeRawDemoUsers(users.filter((u) => Number(u.id) !== Number(id)));
  return { ok: true, username: target.username };
}

export async function verifyDemoLogin(username, password) {
  const cleanUser = String(username || '').trim().toLowerCase();
  const cleanPass = String(password || '').trim();
  const users = readRawDemoUsers();
  const found = users.find((u) => u.username === cleanUser);
  if (!found) return null;

  if (found.pass_hash) {
    const inputHash = await hashDemoSecret(cleanPass);
    if (inputHash === found.pass_hash) {
      return { username: found.username, role: found.role, full_name: found.full_name };
    }
    return null;
  }

  if (DEFAULT_DEMO_PASSWORDS[found.username] && DEFAULT_DEMO_PASSWORDS[found.username] === cleanPass) {
    return { username: found.username, role: found.role, full_name: found.full_name };
  }
  return null;
}

export default API;
