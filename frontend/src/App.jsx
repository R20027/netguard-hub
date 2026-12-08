import { useEffect, useState } from 'react';
import axios from 'axios';
import {
  Ticket,
  MapPin,
  Users,
  Receipt,
  Shield,
  Radio,
  LogOut,
  Globe,
  Copy,
  Check,
  ShieldCheck,
  Activity,
  Cpu,
  Clock,
  ExternalLink,
  X,
  Server,
  TrendingUp,
  UserCheck,
  Eye,
  Type,
  Sun,
  Moon,
  RefreshCw,
  ChevronRight,
  Lock
} from 'lucide-react';
import Tickets from './Tickets';
import NocMap from './NocMap';
import Customers from './Customers';
import Invoices from './Invoices';
import FinanceReport from './FinanceReport';
import UserManagement from './UserManagement';
import FirewallLogs from './FirewallLogs';
import Mikrotik from './Mikrotik';
import Login from './Login';
import { API } from './api';
import HelpTip from './HelpTip';
import { useToast } from './NotificationContext';

function App() {
  const [tab, setTab] = useState('tickets');
  const [stats, setStats] = useState(null);
  const [mtStatus, setMtStatus] = useState(null);
  const [serverInfo, setServerInfo] = useState(null);
  const [showShareModal, setShowShareModal] = useState(false);
  const [openTicketCount, setOpenTicketCount] = useState(0);
  const [mapFocusTarget, setMapFocusTarget] = useState(null);
  const [copiedUrl, setCopiedUrl] = useState(null);

  // Authentication & Role State
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [authChecking, setAuthChecking] = useState(true);
  const [currentUser, setCurrentUser] = useState('admin');
  const [authRole, setAuthRole] = useState(() => localStorage.getItem('guardhub_auth_role') || localStorage.getItem('guardhub_role') || 'admin');
  const [userRole, setUserRole] = useState(() => localStorage.getItem('guardhub_role') || 'admin');
  const [userFullName, setUserFullName] = useState(() => localStorage.getItem('guardhub_fullname') || 'Administrator');

  // Age-Adaptive & Field Accessibility Mode (Ukuran Teks Ramah Mata)
  const [isLargeText, setIsLargeText] = useState(() => {
    return localStorage.getItem('guardhub_large_text') === 'true';
  });

  // Minimalist Theme Engine (Light & Dark Mode)
  const [theme, setTheme] = useState(() => {
    return localStorage.getItem('guardhub_theme') || 'dark';
  });

  useEffect(() => {
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    localStorage.setItem('guardhub_theme', theme);
  }, [theme]);

  const toggleTheme = () => {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    setTheme(nextTheme);
    showToast(nextTheme === 'dark' ? 'Tampilan beralih ke Mode Gelap' : 'Tampilan beralih ke Mode Terang', 'info');
  };

  const { showToast, confirmModal } = useToast();

  const toggleLargeText = () => {
    const nextVal = !isLargeText;
    setIsLargeText(nextVal);
    localStorage.setItem('guardhub_large_text', String(nextVal));
    showToast(
      nextVal
        ? 'Mode Tampilan Ramah Mata & Lapangan aktif (Font diperbesar, tombol lebih lega)'
        : 'Mode Tampilan Normal aktif',
      'info'
    );
  };

  const handleSwitchTab = (newTab, target = null) => {
    if (target) {
      setMapFocusTarget(target);
    }
    setTab(newTab);
  };

  const loadAll = async () => {
    try {
      const [resStats, resMt, resTickets, resSrv] = await Promise.all([
        axios.get(`${API}/stats`).catch(() => null),
        axios.get(`${API}/mikrotik/status`).catch(() => null),
        axios.get(`${API}/tickets?status=open`).catch(() => null),
        axios.get(`${API}/server-info`).catch(() => null),
      ]);
      if (resStats?.data) setStats(resStats.data);
      if (resMt?.data) setMtStatus(resMt.data);
      if (resTickets?.data?.data) setOpenTicketCount(resTickets.data.data.length);
      if (resSrv?.data) setServerInfo(resSrv.data);
    } catch {
      // ignore
    }
  };

  // Verifikasi token login saat aplikasi pertama kali dimuat
  useEffect(() => {
    const checkAuth = async () => {
      const token = localStorage.getItem('guardhub_token');
      if (!token) {
        setAuthChecking(false);
        setIsAuthenticated(false);
        return;
      }
      axios.defaults.headers.common['Authorization'] = `Bearer ${token}`;
      try {
        const res = await axios.get(`${API}/auth/check`);
        if (res.data?.authenticated) {
          setIsAuthenticated(true);
          const u = res.data.username || 'admin';
          const r = res.data.role || 'admin';
          const fn = res.data.full_name || u;
          setCurrentUser(u);
          setAuthRole(r);
          setUserRole(r);
          setUserFullName(fn);
          localStorage.setItem('guardhub_user', u);
          localStorage.setItem('guardhub_auth_role', r);
          localStorage.setItem('guardhub_role', r);
          localStorage.setItem('guardhub_fullname', fn);
          loadAll();
        } else {
          setIsAuthenticated(false);
        }
      } catch {
        setIsAuthenticated(false);
      } finally {
        setAuthChecking(false);
      }
    };
    checkAuth();
  }, []);

  useEffect(() => {
    if (!isAuthenticated) return;
    loadAll();
    const interval = setInterval(loadAll, 6000);
    return () => clearInterval(interval);
  }, [isAuthenticated]);

  const handleLogout = async () => {
    const confirmed = await confirmModal({
      title: 'Konfirmasi Keluar',
      message: `Apakah Anda yakin ingin mengakhiri sesi pengguna (${currentUser} - ${userRole.toUpperCase()})?`,
      confirmText: 'Keluar',
      cancelText: 'Batal',
      isDestructive: true,
    });
    if (!confirmed) return;

    try {
      await axios.post(`${API}/auth/logout`);
    } catch {
      // ignore
    }
    localStorage.removeItem('guardhub_token');
    localStorage.removeItem('guardhub_user');
    localStorage.removeItem('guardhub_auth_role');
    localStorage.removeItem('guardhub_role');
    localStorage.removeItem('guardhub_fullname');
    delete axios.defaults.headers.common['Authorization'];
    setIsAuthenticated(false);
    showToast('Sesi Anda telah berhasil diakhiri.', 'info');
  };

  // DAFTAR TAB SESUAI ROLE PENGGUNA (ERGONOMIS & TANPA CLUTTER)
  let tabs = [];
  if (userRole === 'teknisi') {
    tabs = [
      {
        id: 'map',
        label: 'Peta Topologi & GPS Rumah',
        shortLabel: 'Peta Lapangan',
        Icon: MapPin,
        badge: openTicketCount > 0 ? 'ALERT' : null,
        badgeColor: 'bg-rose-600',
      },
      {
        id: 'customers',
        label: 'Laporan Pasang Baru (PSB)',
        shortLabel: 'Laporan PSB',
        Icon: Users,
      },
      {
        id: 'tickets',
        label: 'Tiket Insiden & Perbaikan',
        shortLabel: 'Tiket Gangguan',
        Icon: Ticket,
        badge: openTicketCount > 0 ? openTicketCount : null,
        badgeColor: 'bg-rose-500',
      },
    ];
  } else if (userRole === 'bendahara') {
    tabs = [
      {
        id: 'finance',
        label: 'Laporan Keuangan & Pajak PPN',
        shortLabel: 'Keuangan & Pajak',
        Icon: TrendingUp,
      },
      {
        id: 'invoices',
        label: 'Tagihan Pelanggan & Isolir',
        shortLabel: 'Tagihan & Isolir',
        Icon: Receipt,
      },
      {
        id: 'customers',
        label: 'Daftar Pelanggan (Billing)',
        shortLabel: 'Pelanggan',
        Icon: Users,
      },
    ];
  } else if (userRole === 'noc') {
    tabs = [
      {
        id: 'map',
        label: 'Peta Topologi GIS (Monitor)',
        shortLabel: 'Peta NOC',
        Icon: MapPin,
        badge: openTicketCount > 0 ? 'ALERT' : null,
        badgeColor: 'bg-rose-600',
      },
      {
        id: 'tickets',
        label: 'Tiket Gangguan (View Only)',
        shortLabel: 'Tiket NOC',
        Icon: Ticket,
        badge: openTicketCount > 0 ? openTicketCount : null,
        badgeColor: 'bg-rose-500',
      },
      {
        id: 'customers',
        label: 'Pelanggan PPPoE (View)',
        shortLabel: 'Pelanggan',
        Icon: Users,
      },
      {
        id: 'firewall',
        label: 'Firewall RouterOS (Logs)',
        shortLabel: 'Firewall',
        Icon: Shield,
      },
      {
        id: 'mikrotik',
        label: 'MikroTik Gateway (Monitor)',
        shortLabel: 'MikroTik',
        Icon: Radio,
      },
    ];
  } else {
    // Role 'admin': Semua menu ada
    tabs = [
      {
        id: 'tickets',
        label: 'Tiket Insiden',
        shortLabel: 'Tiket',
        Icon: Ticket,
        badge: openTicketCount > 0 ? openTicketCount : null,
        badgeColor: 'bg-rose-500',
      },
      {
        id: 'map',
        label: 'Peta Topologi GIS',
        shortLabel: 'Peta',
        Icon: MapPin,
        badge: openTicketCount > 0 ? 'ALERT' : null,
        badgeColor: 'bg-rose-600',
      },
      {
        id: 'customers',
        label: 'Pelanggan PPPoE',
        shortLabel: 'Pelanggan',
        Icon: Users,
        badge: mtStatus?.connected ? `${mtStatus.active_pppoe || 0} Online` : null,
        badgeColor: 'bg-emerald-600',
      },
      {
        id: 'invoices',
        label: 'Tagihan & Isolir',
        shortLabel: 'Tagihan',
        Icon: Receipt,
      },
      {
        id: 'finance',
        label: 'Laporan Keuangan & Pajak',
        shortLabel: 'Keuangan',
        Icon: TrendingUp,
      },
      {
        id: 'firewall',
        label: 'Firewall RouterOS',
        shortLabel: 'Firewall',
        Icon: Shield,
      },
      {
        id: 'mikrotik',
        label: 'MikroTik Gateway',
        shortLabel: 'MikroTik',
        Icon: Radio,
      },
      {
        id: 'users',
        label: 'Kelola Pengguna',
        shortLabel: 'Pengguna',
        Icon: UserCheck,
      },
    ];
  }

  // Pastikan tab aktif valid untuk role yang sedang login
  useEffect(() => {
    if (tabs.length > 0 && !tabs.some((t) => t.id === tab)) {
      setTab(tabs[0].id);
    }
  }, [userRole]);

  const copyUrl = (url) => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(url);
      setCopiedUrl(url);
      showToast(`Tautan alamat disalin ke clipboard:\n${url}`, 'success', 'Tautan Tersalin');
      setTimeout(() => setCopiedUrl(null), 3000);
    }
  };

  const handleRoleChange = (newRole) => {
    if (authRole !== 'admin') {
      showToast(`Akses dikunci! Akun ${authRole.toUpperCase()} tidak diizinkan berpindah ke role lain.`, 'warning');
      return;
    }
    setUserRole(newRole);
    localStorage.setItem('guardhub_role', newRole);
    const roleNames = {
      admin: 'Super Admin (Semua Menu)',
      noc: 'NOC (Monitoring Read-Only)',
      teknisi: 'Teknisi (Mapping & PSB)',
      bendahara: 'Bendahara (Keuangan & Tagihan)',
    };
    showToast(`Peran dialihkan ke: ${roleNames[newRole] || newRole}`, 'info');
  };

  // Tampilan loading saat verifikasi autentikasi awal
  if (authChecking) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center text-slate-400 gap-3 selection:bg-cyan-500 selection:text-black">
        <div className="w-8 h-8 border-2 border-cyan-500/20 border-t-cyan-400 rounded-full animate-spin"></div>
        <div className="text-xs font-mono tracking-wider text-slate-400">MEMVERIFIKASI KEAMANAN NETGUARD...</div>
      </div>
    );
  }

  // Tampilkan Halaman Login jika belum terotentikasi
  if (!isAuthenticated) {
    return (
      <Login
        onLoginSuccess={(u, r, fn) => {
          const finalRole = r || 'admin';
          setIsAuthenticated(true);
          setCurrentUser(u);
          setAuthRole(finalRole);
          setUserRole(finalRole);
          setUserFullName(fn || u);
          localStorage.setItem('guardhub_auth_role', finalRole);
          localStorage.setItem('guardhub_role', finalRole);
          loadAll();
        }}
      />
    );
  }

  const ROLES = [
    { id: 'admin', label: 'Admin', desc: 'Semua Menu', icon: '👑' },
    { id: 'noc', label: 'NOC', desc: 'Monitor & Read-Only', icon: '🖥️' },
    { id: 'teknisi', label: 'Teknisi', desc: 'Peta & PSB', icon: '🛠️' },
    { id: 'bendahara', label: 'Bendahara', desc: 'Keuangan & Tagihan', icon: '💰' },
  ];

  const activeTabObj = tabs.find((t) => t.id === tab) || tabs[0];

  return (
    <div className={`min-h-screen bg-slate-950 text-slate-100 flex flex-col md:flex-row font-sans selection:bg-slate-200 selection:text-slate-950 ${
      isLargeText ? 'text-base font-normal' : 'text-sm font-normal'
    }`}>
      {/* ==================== DESKTOP LEFT SIDEBAR (BETTER STACK / OBSIDIAN STYLE) ==================== */}
      <aside className="hidden md:flex md:w-60 lg:w-64 shrink-0 flex-col border-r border-slate-800 bg-slate-900 sticky top-0 h-screen">
        {/* Workspace Brand */}
        <div className="px-4 py-3.5 border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center text-white shrink-0">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold tracking-tight text-white truncate">NetGuard</div>
              <div className="text-[11px] text-slate-500 truncate">PT Satelit Global Media</div>
            </div>
          </div>
          <span className={`w-2 h-2 rounded-full shrink-0 ${mtStatus?.connected ? 'bg-emerald-500' : 'bg-slate-600'}`} title={mtStatus?.connected ? 'MikroTik Terhubung' : 'MikroTik Standby'} />
        </div>

        {/* Navigation Links */}
        <div className="flex-1 overflow-y-auto px-2.5 py-3 space-y-0.5">
          <div className="px-2.5 pb-1.5 text-[11px] font-medium text-slate-500 tracking-wide">
            Operasional
          </div>
          {tabs.map((t) => {
            const TabIcon = t.Icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`w-full px-2.5 py-2 rounded-lg text-[13px] flex items-center justify-between gap-2 transition-colors border ${
                  active
                    ? 'bg-slate-800 text-white font-semibold border-slate-700'
                    : 'text-slate-400 font-medium hover:text-slate-200 hover:bg-slate-800/40 border-transparent'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <TabIcon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-slate-500'}`} />
                  <span className="truncate">{t.shortLabel || t.label}</span>
                </span>
                {t.badge && (
                  <span className={`text-[10px] px-1.5 py-0.5 rounded-md font-semibold tabular-nums ${
                    t.badgeColor === 'bg-emerald-600'
                      ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/20'
                      : 'bg-rose-500/15 text-rose-400 border border-rose-500/20'
                  }`}>
                    {t.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Role & Controls Footer */}
        <div className="p-3 border-t border-slate-800 space-y-2.5 bg-slate-950/60">
          {/* Role Switcher (Admin only) or Locked Badge */}
          {authRole === 'admin' ? (
            <div className="space-y-1">
              <div className="text-[10px] font-medium text-slate-500 px-1">Simulasi Tampilan Role</div>
              <div className="grid grid-cols-2 gap-1">
                {ROLES.map((r) => {
                  const active = userRole === r.id;
                  return (
                    <button
                      key={r.id}
                      onClick={() => handleRoleChange(r.id)}
                      title={`${r.label}: ${r.desc}`}
                      className={`px-2 py-1 rounded-md text-[11px] font-medium text-left truncate transition-colors border ${
                        active
                          ? 'bg-slate-800 text-white border-slate-700 font-semibold'
                          : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/40 border-transparent'
                      }`}
                    >
                      {r.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-xs text-slate-200">
              <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span className="truncate font-medium">
                {ROLES.find((r) => r.id === userRole)?.label || userRole.toUpperCase()}
              </span>
            </div>
          )}

          {/* Utility Row */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={toggleTheme}
              className="flex-1 px-2 py-1.5 rounded-lg text-[11px] font-medium border border-slate-800 bg-slate-900 hover:bg-slate-800 text-slate-300 flex items-center justify-center gap-1.5 transition-colors"
              title={theme === 'dark' ? 'Ubah ke Mode Terang' : 'Ubah ke Mode Gelap'}
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5 text-slate-300" /> : <Moon className="w-3.5 h-3.5 text-slate-600" />}
              <span>{theme === 'dark' ? 'Terang' : 'Gelap'}</span>
            </button>
            <button
              type="button"
              onClick={toggleLargeText}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium border transition-colors ${
                isLargeText
                  ? 'btn-obsidian-primary border-transparent'
                  : 'border-slate-800 bg-slate-900 hover:bg-slate-800 text-slate-300'
              }`}
              title="Perbesar ukuran teks"
            >
              <Type className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setShowShareModal(true)}
              className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium border border-slate-800 bg-slate-900 hover:bg-slate-800 text-slate-300 transition-colors"
              title="Info Akses LAN"
            >
              <Globe className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Account & Logout */}
          <div className="flex items-center justify-between gap-2 pt-1">
            <div className="min-w-0">
              <div className="text-xs font-medium text-slate-200 truncate">{userFullName}</div>
              <div className="text-[11px] text-slate-500 font-mono truncate">{currentUser} · {userRole}</div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="p-1.5 rounded-lg border border-slate-800 bg-slate-900 hover:bg-rose-950 hover:border-rose-800 text-slate-400 hover:text-rose-300 transition-colors shrink-0"
              title="Keluar"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </aside>

      {/* ==================== RIGHT WORKSPACE SHELL ==================== */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* MOBILE TOP HEADER */}
        <header className="md:hidden bg-slate-900/95 backdrop-blur-md border-b border-slate-800 sticky top-0 z-50 px-3.5 py-2.5 flex justify-between items-center gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center text-white shrink-0">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-white truncate">NetGuard Hub</div>
              <div className="text-[10px] text-slate-400 font-mono truncate">{currentUser} · {userRole.toUpperCase()}</div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              className="p-1.5 rounded-lg border border-slate-800 bg-slate-800 text-slate-300"
              title="Ganti Tema"
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={toggleLargeText}
              className={`p-1.5 rounded-lg border ${isLargeText ? 'btn-obsidian-primary border-transparent' : 'border-slate-800 bg-slate-800 text-slate-300'}`}
              title="Teks Besar"
            >
              <Type className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="p-1.5 rounded-lg border border-slate-800 bg-slate-800 text-rose-400"
              title="Keluar"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </header>

        {/* BETTER STACK STYLE HERO STATUS HEADER */}
        <section className="border-b border-slate-800 bg-slate-950 px-4 sm:px-8 pt-5 pb-4">
          <div className="max-w-6xl mx-auto space-y-4">
            {/* Breadcrumb */}
            <div className="flex items-center gap-1.5 text-xs text-slate-500">
              <span>Monitors</span>
              <ChevronRight className="w-3.5 h-3.5" />
              <span className="text-slate-300 font-medium">{activeTabObj?.shortLabel || activeTabObj?.label}</span>
            </div>

            {/* Primary Status Identity + Action Row */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start sm:items-center gap-3">
                <span className="relative flex h-3 w-3 mt-1 sm:mt-0 shrink-0">
                  {mtStatus?.connected && (
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-60"></span>
                  )}
                  <span className={`relative inline-flex rounded-full h-3 w-3 ${
                    mtStatus?.connected ? 'bg-emerald-500' : 'bg-slate-600'
                  }`}></span>
                </span>
                <div>
                  <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-white">
                    {mtStatus?.connected ? (mtStatus.identity || 'MikroTik RouterOS') : 'NetGuard NOC Hub'}
                  </h1>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {mtStatus?.connected ? (
                      <>
                        <span className="text-emerald-400 font-medium">Up</span>
                        {' · '}Latensi {mtStatus.latency_ms}ms · {mtStatus.host || '192.168.88.1'}
                      </>
                    ) : (
                      <>
                        <span className="text-slate-300 font-medium">Standby</span>
                        {' · '}Router {mtStatus?.host || '192.168.88.1'} belum tersambung
                      </>
                    )}
                  </p>
                </div>
              </div>

              {/* Clean Outline Action Buttons */}
              <div className="flex items-center gap-2 flex-wrap">
                {tabs.some((t) => t.id === 'tickets') && (
                  <button
                    type="button"
                    onClick={() => setTab('tickets')}
                    className="px-3 py-1.5 rounded-lg border border-slate-800 bg-slate-900 hover:bg-slate-800 text-xs font-medium text-slate-200 flex items-center gap-1.5 transition-colors"
                  >
                    <Shield className="w-3.5 h-3.5 text-slate-400" />
                    <span>Insiden ({openTicketCount})</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowShareModal(true)}
                  className="px-3 py-1.5 rounded-lg border border-slate-800 bg-slate-900 hover:bg-slate-800 text-xs font-medium text-slate-200 flex items-center gap-1.5 transition-colors"
                >
                  <Globe className="w-3.5 h-3.5 text-slate-400" />
                  <span>Akses LAN</span>
                </button>
                <button
                  type="button"
                  onClick={loadAll}
                  className="px-3 py-1.5 rounded-lg border border-slate-800 bg-slate-900 hover:bg-slate-800 text-xs font-medium text-slate-200 flex items-center gap-1.5 transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-slate-400" />
                  <span>Refresh</span>
                </button>
              </div>
            </div>

            {/* Metric Cards (Hidden on Map tab to maximize map canvas) */}
            {tab !== 'map' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-xl border border-slate-800 bg-slate-900 px-4 py-3">
                  <div className="text-xs text-slate-400">Status RouterOS</div>
                  <div className="mt-1 text-base sm:text-lg font-semibold tracking-tight text-white tabular-nums">
                    {mtStatus?.connected ? `Online · ${mtStatus.latency_ms}ms` : 'Standby'}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-900 px-4 py-3">
                  <div className="text-xs text-slate-400">Insiden Terbuka</div>
                  <div className="mt-1 text-base sm:text-lg font-semibold tracking-tight text-white tabular-nums">
                    {openTicketCount} {openTicketCount === 0 ? 'Normal' : 'Gangguan'}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-900 px-4 py-3">
                  <div className="text-xs text-slate-400">Pelanggan &amp; Tagihan</div>
                  <div className="mt-1 text-base sm:text-lg font-semibold tracking-tight text-white tabular-nums">
                    {stats ? `${stats.active_customers} Aktif · ${stats.unpaid_invoices} Pending` : '—'}
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* MAIN VIEW CONTENT (HANYA MERENDER TAB YANG SESUAI ROLE PENGGUNA) */}
        <main key={`${tab}-${userRole}`} className="max-w-6xl mx-auto w-full px-4 sm:px-8 py-5 pb-24 md:pb-8 flex-1 animate-fade-in-up">
          {tabs.some((t) => t.id === tab) && (
            <>
              {tab === 'tickets' && <Tickets onSwitchTab={handleSwitchTab} mtStatus={mtStatus} isLargeText={isLargeText} userRole={userRole} />}
              {tab === 'map' && <NocMap focusTarget={mapFocusTarget} onClearFocusTarget={() => setMapFocusTarget(null)} isLargeText={isLargeText} userRole={userRole} mtStatus={mtStatus} />}
              {tab === 'customers' && <Customers onSwitchTab={handleSwitchTab} isLargeText={isLargeText} userRole={userRole} />}
              {tab === 'invoices' && <Invoices isLargeText={isLargeText} userRole={userRole} />}
              {tab === 'finance' && <FinanceReport isLargeText={isLargeText} />}
              {tab === 'firewall' && <FirewallLogs isLargeText={isLargeText} userRole={userRole} />}
              {tab === 'mikrotik' && <Mikrotik onConnectedChange={loadAll} isLargeText={isLargeText} userRole={userRole} />}
              {tab === 'users' && <UserManagement isLargeText={isLargeText} />}
            </>
          )}
        </main>

        {/* FOOTER (Di dalam kolom kanan agar sejajar dengan konten, bukan kolom ketiga) */}
        <footer className="border-t border-slate-800 bg-slate-950 py-3 px-4 sm:px-8 text-center text-[11px] text-slate-500 hidden md:block font-mono">
          NetGuard Hub &bull; {serverInfo?.web_url || 'http://localhost:8080'} &bull; Role: {userRole.toUpperCase()} &bull; Sanggrahan Bangsalsari
        </footer>
      </div>

      {/* MOBILE BOTTOM NAVIGATION BAR */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-50 bg-slate-900/95 backdrop-blur-lg border-t border-slate-800 flex items-center justify-around px-1 py-1.5">
        {tabs.map((t) => {
          const TabIcon = t.Icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex flex-col items-center justify-center flex-1 py-1.5 px-1 rounded-lg transition-colors relative ${
                active ? 'text-white font-semibold' : 'text-slate-500 hover:text-slate-300'
              }`}
            >
              <div className="relative">
                <TabIcon className="w-5 h-5" />
                {t.badge && (
                  <span className="absolute -top-0.5 -right-1 w-2 h-2 rounded-full bg-rose-500"></span>
                )}
              </div>
              <span className="text-[10px] mt-0.5 tracking-tight truncate max-w-[65px]">{t.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* MODAL AKSES SERVER WEB LAN */}
      {showShareModal && (
        <div
          className="fixed inset-0 z-[9999] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150"
          onClick={() => setShowShareModal(false)}
        >
          <div
            className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-cyan-950 border border-cyan-800 text-cyan-400 flex items-center justify-center shrink-0">
                  <Globe className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-white">Akses Web Server Jaringan Lokal</h3>
                  <p className="text-[11px] text-slate-400 font-mono">STANDALONE WEB SERVER (TANPA APK)</p>
                </div>
              </div>
              <button
                onClick={() => setShowShareModal(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="bg-emerald-950/40 border border-emerald-800/60 rounded-xl p-3 text-emerald-200 text-xs flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <p className="text-slate-300">
                  <strong className="text-emerald-300">LAN Firewall Active:</strong> Hanya perangkat dalam segmen Wi-Fi / LAN yang sama yang diizinkan mengakses.
                </p>
              </div>

              <div className="text-slate-300 font-semibold text-xs pt-1">
                Tautan akses browser jaringan lokal Anda:
              </div>
              <div className="space-y-2">
                {(serverInfo?.web_urls || [`http://${window.location.hostname}:8080`, 'http://guardhub.com:8080']).map((u) => (
                  <div key={u} className="flex items-center justify-between gap-2 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 font-mono text-cyan-300 text-xs">
                    <span className="truncate">{u}</span>
                    <button
                      onClick={() => copyUrl(u)}
                      className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-sans font-semibold shrink-0 flex items-center gap-1 transition"
                    >
                      {copiedUrl === u ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedUrl === u ? 'Tersalin' : 'Salin'}</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-800">
              <button
                onClick={() => setShowShareModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-xs border border-slate-700 transition"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

export default App;
