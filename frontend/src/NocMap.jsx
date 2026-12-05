import { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Crosshair,
  Radio,
  Building2,
  MapPin,
  Server,
  Compass,
  RefreshCw,
  Search,
  Plus,
  Trash2,
  Edit3,
  X,
  Eye,
  Navigation,
  CheckCircle2,
  AlertTriangle,
  Layers,
  LocateFixed
} from 'lucide-react';
import { API } from './api';
import HelpTip from './HelpTip';

// Hitung jarak Haversine dalam meter antara 2 titik koordinat
function haversineMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// Escape HTML untuk mencegah XSS pada popup Leaflet
function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Konfigurasi Lapisan Peta (Tile Layer) — API key dipindahkan ke proxy backend (/api/v1/map/tiles)
const isStaticOnlyHost = typeof window !== 'undefined' && (window.location.hostname.endsWith('.github.io') || window.location.hostname.endsWith('.netlify.app'));
const MAP_STYLES = {
  voyager: {
    id: 'voyager',
    name: '🗺️ Voyager',
    shortName: 'Voyager',
    url: isStaticOnlyHost
      ? 'https://basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png'
      : `${API}/map/tiles/voyager/{z}/{x}/{y}.png`,
    attribution: '&copy; OpenStreetMap &copy; CARTO',
    maxNativeZoom: 18,
    maxZoom: 19,
    bg: '#e2e8f0',
  },
  osm: {
    id: 'osm',
    name: '🛣️ OSM Detail',
    shortName: 'Jalan OSM',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors',
    maxNativeZoom: 18,
    maxZoom: 19,
    bg: '#e5e7eb',
  },
  satellite: {
    id: 'satellite',
    name: '🛰️ Satelit Asli',
    shortName: 'Satelit',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri World Imagery',
    maxNativeZoom: 17,
    maxZoom: 19,
    bg: '#0f172a',
  },
  light: {
    id: 'light',
    name: '☀️ Terang',
    shortName: 'Terang',
    url: isStaticOnlyHost
      ? 'https://basemaps.cartocdn.com/rastertiles/light_all/{z}/{x}/{y}.png'
      : `${API}/map/tiles/light/{z}/{x}/{y}.png`,
    attribution: '&copy; OpenStreetMap &copy; CARTO',
    maxNativeZoom: 18,
    maxZoom: 19,
    bg: '#f1f5f9',
  },
  dark: {
    id: 'dark',
    name: '🌙 Dark NOC',
    shortName: 'Dark',
    url: isStaticOnlyHost
      ? 'https://basemaps.cartocdn.com/rastertiles/dark_all/{z}/{x}/{y}.png'
      : `${API}/map/tiles/dark/{z}/{x}/{y}.png`,
    attribution: '&copy; OpenStreetMap &copy; CARTO',
    maxNativeZoom: 18,
    maxZoom: 19,
    bg: '#1e293b',
  },
};

export default function NocMap({ focusTarget, onClearFocusTarget, isLargeText, userRole, mtStatus }) {
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markersLayerRef = useRef(null);
  const linksLayerRef = useRef(null);
  const tileLayerRef = useRef(null);
  const markersMapRef = useRef({});
  const hasCenteredInitiallyRef = useRef(false);
  const watchIdRef = useRef(null);

  // Live User GPS Location (Google Maps Style Blue Dot)
  const [userLocation, setUserLocation] = useState(null); // { lat, lng, accuracy, addressName, village, subdistrict, city, source, updatedAt }
  const [locatingUser, setLocatingUser] = useState(false);
  const [gpsError, setGpsError] = useState(null);
  const [backendOffline, setBackendOffline] = useState(false);
  const [mapMtConnected, setMapMtConnected] = useState(null);
  const [locationNotice, setLocationNotice] = useState(null);
  const userMarkerRef = useRef(null);
  const userCircleRef = useRef(null);
  const bestLocationRef = useRef(null);
  const lastGeocodedRef = useRef({ lat: 0, lng: 0, accuracy: Infinity, at: 0 });
  const prevMtConnectedRef = useRef(null);

  const [points, setPoints] = useState([]);
  const [devices, setDevices] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [tickets, setTickets] = useState([]);
  const [unpinnedCustomers, setUnpinnedCustomers] = useState(0);

  const [loading, setLoading] = useState(true);
  const [pinging, setPinging] = useState(false);
  const [filterType, setFilterType] = useState('all'); // 'all' | 'problem' | 'device' | 'customer'
  const [mapStyle, setMapStyle] = useState('voyager'); // Default Voyager agar jalan/gang terlihat jelas dan tidak gelap
  const [showTopology, setShowTopology] = useState(true);
  const [nocCenter, setNocCenter] = useState({ lat: -8.130588, lng: 113.540639, name: 'PT Satelit Global Media (Sanggrahan Curahkalong)' });

  // Search Lokasi (Nominatim OSM Geocoding)
  const [searchQuery, setSearchQuery] = useState('');
  const [searchingLoc, setSearchingLoc] = useState(false);

  // Mode Kalibrasi / Klik Peta untuk set koordinat akurat
  const [pinMode, setPinMode] = useState(null); // null | { targetType: 'noc' | 'device' | 'customer' | 'ticket', targetId: string, label: string }
  const pinModeRef = useRef(null);
  pinModeRef.current = pinMode;

  const [showPinModal, setShowPinModal] = useState(false);
  const [pinCategory, setPinCategory] = useState('noc'); // 'noc' | 'customer' | 'device' | 'ticket'
  const [pinTargetId, setPinTargetId] = useState('');

  // Modal Kelola / Tambah / Edit Node Infrastruktur
  const [showDeviceModal, setShowDeviceModal] = useState(false);
  const [deviceSearch, setDeviceSearch] = useState('');
  const [editingDevice, setEditingDevice] = useState(null);
  const [newDevice, setNewDevice] = useState({ id: '', name: '', ip: '', lat: '', lng: '' });

  // Custom HTML Marker Generator
  const createMarkerIcon = (point) => {
    let html = '';
    const isProblem = point.status === 'problem' || point.priority === 'P0' || point.priority === 'P1';

    if (point.type === 'router') {
      const color = point.status === 'up' ? '#06b6d4' : '#f43f5e';
      html = `
        <div class="relative flex items-center justify-center">
          <div class="w-10 h-10 rounded-full flex items-center justify-center bg-slate-900 border-2" style="border-color: ${color}; box-shadow: 0 0 15px ${color}">
            <span class="text-base">📡</span>
          </div>
          <span class="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full ${point.status === 'up' ? 'bg-emerald-400' : 'bg-rose-500'} border-2 border-slate-900 animate-ping"></span>
        </div>
      `;
    } else if (isProblem) {
      const isP0 = point.priority === 'P0';
      const bgColor = isP0 ? 'bg-rose-600' : 'bg-amber-500';
      const ringColor = isP0 ? 'border-rose-300' : 'border-amber-200';
      html = `
        <div class="relative flex items-center justify-center">
          <span class="absolute w-10 h-10 rounded-full ${bgColor} opacity-60 animate-ping"></span>
          <div class="relative w-8 h-8 rounded-full ${bgColor} border-2 ${ringColor} flex items-center justify-center text-white font-bold text-xs shadow-lg">
            <span>🚨</span>
          </div>
          ${point.priority ? `<span class="absolute -bottom-2 px-1 rounded text-[9px] font-black bg-slate-950 text-rose-300 border border-rose-700">${point.priority}</span>` : ''}
        </div>
      `;
    } else if (point.status === 'isolated') {
      html = `
        <div class="relative flex items-center justify-center">
          <div class="w-7 h-7 rounded-full bg-slate-900 border-2 border-rose-500 flex items-center justify-center text-xs shadow-md">
            <span>🔒</span>
          </div>
        </div>
      `;
    } else if (point.type === 'customer') {
      const isOnline = point.is_online;
      html = `
        <div class="relative flex items-center justify-center">
          <div class="w-7 h-7 rounded-full bg-slate-900 border-2 ${isOnline ? 'border-emerald-400' : 'border-slate-500'} flex items-center justify-center text-[11px] shadow-md">
            <span>${isOnline ? '🏠' : '⚪'}</span>
          </div>
        </div>
      `;
    } else {
      html = `
        <div class="relative flex items-center justify-center">
          <div class="w-8 h-8 rounded-full bg-slate-900 border-2 border-cyan-400 flex items-center justify-center text-xs shadow-md">
            <span>🖥️</span>
          </div>
        </div>
      `;
    }

    return L.divIcon({
      html,
      className: 'noc-custom-marker',
      iconSize: [36, 36],
      iconAnchor: [18, 18],
      popupAnchor: [0, -18],
    });
  };

  // Google Maps Style Live Pulsing Blue Dot Marker Generator
  const createUserLocationIcon = () => {
    const html = `
      <div class="relative flex items-center justify-center" style="width: 32px; height: 32px;">
        <span class="absolute w-7 h-7 rounded-full bg-blue-500 opacity-40 animate-ping"></span>
        <span class="absolute w-5 h-5 rounded-full bg-cyan-400 opacity-60 animate-pulse"></span>
        <div class="relative w-4 h-4 rounded-full bg-blue-600 border-2 border-white shadow-xl flex items-center justify-center">
          <span class="w-1.5 h-1.5 rounded-full bg-white"></span>
        </div>
      </div>
    `;
    return L.divIcon({
      html,
      className: 'noc-user-location-marker',
      iconSize: [32, 32],
      iconAnchor: [16, 16],
      popupAnchor: [0, -16],
    });
  };

  // Reverse Geocode koordinat ke nama Desa, Kecamatan, dan Kota
  const reverseGeocode = async (lat, lng) => {
    try {
      const res = await axios.get(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`,
        { timeout: 5000 }
      );
      const a = res.data?.address || {};
      const desa = a.village || a.suburb || a.neighbourhood || a.hamlet || a.quarter || '';
      const kec = a.subdistrict || a.district || a.city_district || '';
      const kota = a.city || a.town || a.county || a.regency || '';
      const prov = a.state || '';
      const parts = [
        desa ? `Desa/Kel. ${desa}` : '',
        kec ? `Kec. ${kec}` : '',
        kota,
        prov,
      ].filter(Boolean);
      return {
        addressName: parts.length > 0 ? parts.join(', ') : `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
        village: desa,
        subdistrict: kec,
        city: kota,
      };
    } catch {
      return {
        addressName: `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
        village: '',
        subdistrict: '',
        city: '',
      };
    }
  };

  // Pasang / Update Marker Posisi Saya di Peta Leaflet
  const updateUserMarkerOnMap = (lat, lng, accuracy, addrInfo) => {
    const map = mapInstanceRef.current;
    if (!map) return;

    const isManual = addrInfo?.source === 'manual';
    const isDesktop = !/Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    const accuBadge = isManual
      ? '📌 Terkalibrasi Manual di Perangkat Ini (±5m)'
      : accuracy <= 10
        ? '🛰️ Satelit Presisi ±' + Math.round(accuracy) + 'm'
        : accuracy <= 25
          ? '🟢 GPS Akurat ±' + Math.round(accuracy) + 'm'
          : accuracy <= 100
            ? '🟡 GPS Cukup ±' + Math.round(accuracy) + 'm'
            : isDesktop
              ? '💻 Estimasi Wi-Fi Laptop ±' + Math.round(accuracy) + 'm (Bisa dikoreksi)'
              : '🔴 Wi-Fi/Seluler Estimasi ±' + Math.round(accuracy) + 'm (Tunggu GPS lock)';
    const accuColor = isManual || accuracy <= 25 ? '#10b981' : accuracy <= 100 ? '#f59e0b' : '#f43f5e';

    const popupHtml = `
      <div style="font-family: sans-serif; min-width: 230px; color: #0f172a; padding: 2px;">
        <div style="display: flex; align-items: center; gap: 6px; margin-bottom: 4px; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px;">
          <strong style="color: #0284c7; font-size: 13px;">📍 Posisi Perangkat Anda</strong>
        </div>
        <div style="font-size: 11px; font-weight: bold; color: #1e293b; margin: 4px 0;">${escapeHtml(addrInfo.addressName || `${lat.toFixed(5)}, ${lng.toFixed(5)}`)}</div>
        <div style="font-size: 10px; color: ${accuColor}; font-weight: bold; margin-top: 2px; padding: 3px 6px; background: #f8fafc; border-radius: 6px; border: 1px solid #e2e8f0;">
          ${escapeHtml(accuBadge)}
        </div>
        <div style="font-size: 10px; color: #64748b; margin-top: 4px; font-family: monospace;">
          ${lat.toFixed(6)}, ${lng.toFixed(6)}
        </div>
        <div style="margin-top: 8px; display: flex; gap: 6px; flex-wrap: wrap;">
          <button id="btn-pin-self-pos" style="background: #0284c7; color: white; border: none; padding: 5px 8px; border-radius: 6px; font-size: 10px; font-weight: 600; cursor: pointer;">
            📌 Koreksi Posisi Saya
          </button>
          ${isManual ? `
          <button id="btn-reset-self-gps" style="background: #0f172a; color: #38bdf8; border: 1px solid #334155; padding: 5px 8px; border-radius: 6px; font-size: 10px; font-weight: 600; cursor: pointer;">
            🛰️ Reset ke GPS Live
          </button>` : ''}
          <a href="https://www.google.com/maps?q=${lat},${lng}" target="_blank" rel="noreferrer" style="font-size: 10px; color: #0284c7; text-decoration: underline; align-self: center;">
            🧭 Google Maps
          </a>
        </div>
      </div>
    `;

    // Update / Buat Accuracy Halo Circle — warna berubah sesuai presisi GPS
    const effectiveAcc = isManual ? 5 : accuracy;
    const isSatelitAccurate = effectiveAcc <= 15;
    const isGoodAccuracy = effectiveAcc <= 50;
    const circleColor = isSatelitAccurate ? '#10b981' : isGoodAccuracy ? '#0284c7' : '#f59e0b';
    const circleFill = isSatelitAccurate ? '#34d399' : isGoodAccuracy ? '#38bdf8' : '#fbbf24';
    if (userCircleRef.current) {
      userCircleRef.current.setLatLng([lat, lng]);
      userCircleRef.current.setRadius(Math.max(effectiveAcc, 8));
      userCircleRef.current.setStyle({ color: circleColor, fillColor: circleFill });
    } else {
      userCircleRef.current = L.circle([lat, lng], {
        radius: Math.max(effectiveAcc, 8),
        color: circleColor,
        fillColor: circleFill,
        fillOpacity: 0.15,
        weight: 1.5,
      }).addTo(map);
    }

    // Update / Buat Blue Dot Marker
    if (userMarkerRef.current) {
      userMarkerRef.current.setLatLng([lat, lng]);
      userMarkerRef.current.setPopupContent(popupHtml);
    } else {
      const marker = L.marker([lat, lng], {
        icon: createUserLocationIcon(),
        zIndexOffset: 2000,
      }).addTo(map);
      marker.bindPopup(popupHtml);
      marker.on('popupopen', () => {
        const pinBtn = document.getElementById('btn-pin-self-pos');
        if (pinBtn) {
          pinBtn.onclick = () => {
            marker.closePopup();
            setPinMode({ targetType: 'self', targetId: 'self', label: 'Posisi Perangkat Saya (HP/Laptop)' });
          };
        }
        const resetBtn = document.getElementById('btn-reset-self-gps');
        if (resetBtn) {
          resetBtn.onclick = () => {
            localStorage.removeItem('netguard_manual_self_pos');
            bestLocationRef.current = null;
            marker.closePopup();
            detectUserLocation(true, true);
          };
        }
      });
      userMarkerRef.current = marker;
    }
  };

  // Deteksi Live GPS Pengguna (Browser / HP Geolocation Real-time Satelit + Quality Gate)
  const detectUserLocation = (autoFly = false, ignoreSavedManual = false) => {
    // 0. Cek kalibrasi manual tersimpan di perangkat ini (sangat membantu untuk laptop / HTTP LAN)
    if (!ignoreSavedManual) {
      try {
        const savedRaw = localStorage.getItem('netguard_manual_self_pos');
        if (savedRaw) {
          const saved = JSON.parse(savedRaw);
          if (saved && typeof saved.lat === 'number' && typeof saved.lng === 'number') {
            const locData = {
              lat: saved.lat,
              lng: saved.lng,
              accuracy: 5,
              addressName: saved.addressName || `${saved.lat.toFixed(5)}, ${saved.lng.toFixed(5)}`,
              source: 'manual',
              updatedAt: Date.now(),
            };
            setUserLocation(locData);
            setGpsError(null);
            updateUserMarkerOnMap(saved.lat, saved.lng, 5, locData);
            if (autoFly && mapInstanceRef.current) {
              mapInstanceRef.current.flyTo([saved.lat, saved.lng], 17, { duration: 1.0 });
            }
            return;
          }
        }
      } catch {
        // abaikan error parse localStorage
      }
    }

    if (!navigator.geolocation) {
      setGpsError('Browser atau perangkat ini tidak mendukung fitur Geolocation GPS.');
      return;
    }
    setLocatingUser(true);

    const processCoordinate = async (pos, shouldFly) => {
      // Jika user sudah menyimpan posisi manual perangkat ini, jangan timpa otomatis
      if (!ignoreSavedManual && localStorage.getItem('netguard_manual_self_pos')) {
        setLocatingUser(false);
        return;
      }

      const { latitude, longitude, accuracy } = pos.coords;
      const now = Date.now();
      const prev = bestLocationRef.current;

      // Quality Gate: cegah sinyal Wi-Fi/Cell-tower buram menimpa sinyal satelit GPS yang sudah akurat
      if (prev) {
        const ageMs = now - prev.updatedAt;
        const movedMeters = haversineMeters(prev.lat, prev.lng, latitude, longitude);
        const muchWorseAccuracy = accuracy > Math.max(60, prev.accuracy * 2.5);
        if (muchWorseAccuracy && ageMs < 90000 && movedMeters < accuracy) {
          setLocatingUser(false);
          return;
        }
      }

      // Cek apakah perlu reverseGeocode ulang (pertama kali, pindah > 40m, atau akurasi membaik drastis)
      const lastGeo = lastGeocodedRef.current;
      const movedSinceGeo = lastGeo.at ? haversineMeters(lastGeo.lat, lastGeo.lng, latitude, longitude) : Infinity;
      const needGeocode =
        !lastGeo.at ||
        (movedSinceGeo > 40 && now - lastGeo.at > 8000) ||
        (accuracy < lastGeo.accuracy * 0.5 && now - lastGeo.at > 5000);

      let geo = {
        addressName: prev?.addressName || `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`,
        village: prev?.village || '',
        subdistrict: prev?.subdistrict || '',
        city: prev?.city || '',
      };

      if (needGeocode) {
        lastGeocodedRef.current = { lat: latitude, lng: longitude, accuracy, at: now };
        geo = await reverseGeocode(latitude, longitude);
      }

      const locData = {
        lat: latitude,
        lng: longitude,
        accuracy,
        addressName: geo.addressName,
        village: geo.village,
        subdistrict: geo.subdistrict,
        city: geo.city,
        source: 'gps',
        updatedAt: now,
      };
      bestLocationRef.current = locData;
      setUserLocation(locData);
      setGpsError(null);
      updateUserMarkerOnMap(latitude, longitude, accuracy, locData);

      if (shouldFly && mapInstanceRef.current) {
        const zoomTarget = accuracy <= 30 ? 17 : accuracy <= 150 ? 16 : 15;
        mapInstanceRef.current.flyTo([latitude, longitude], zoomTarget, { duration: 1.0 });
      }

      if (Math.abs(nocCenter.lat - (-6.1754)) < 0.05 && Math.abs(nocCenter.lng - 106.8272) < 0.05) {
        setLocationNotice({
          lat: latitude,
          lng: longitude,
          addressName: geo.addressName,
        });
      }
      setLocatingUser(false);
    };

    // 1. Kunci posisi satelit presisi (maximumAge: 0 untuk mencegah cache lama yang tidak akurat)
    navigator.geolocation.getCurrentPosition(
      (pos) => processCoordinate(pos, autoFly),
      (err) => {
        setLocatingUser(false);
        const isInsecureHttp = window.isSecureContext === false;
        const msg = isInsecureHttp
          ? 'Browser memblokir GPS otomatis karena akses lewat HTTP LAN (non-HTTPS). Gunakan tombol "Pin Posisi Saya" untuk menentukan titik perangkat Anda.'
          : `GPS belum aktif atau ditolak (${err.message}). Aktifkan Lokasi Presisi di HP atau klik "Pin Posisi Saya".`;
        setGpsError(msg);
        if (autoFly) {
          alert(msg);
        }
      },
      { enableHighAccuracy: true, timeout: 25000, maximumAge: 0 }
    );

    // 2. Aktifkan pelacakan satelit kontinyu (watchPosition) agar titik terus mengunci semakin akurat saat HP digerakkan
    if (!watchIdRef.current) {
      watchIdRef.current = navigator.geolocation.watchPosition(
        (pos) => processCoordinate(pos, false),
        null,
        { enableHighAccuracy: true, timeout: 30000, maximumAge: 0 }
      );
    }
  };

  // Kalibrasikan koordinat titik trouble / pelanggan / perangkat langsung ke GPS HP saat ini
  const handleCalibratePointToUserGPS = async (point) => {
    let loc = userLocation;
    if (!loc) {
      alert('Sedang mengunci sinyal GPS HP Anda... Silakan tunggu sebentar.');
      detectUserLocation(true);
      return;
    }

    const isAccurate = loc.accuracy <= 25;
    const confirmMsg = `Kalibrasikan posisi "${point.title}" ke koordinat GPS HP Anda saat ini?\n\nKoordinat: ${loc.lat.toFixed(6)}, ${loc.lng.toFixed(6)}\nAkurasi: ±${Math.round(loc.accuracy)} meter (${isAccurate ? '🟢 Satelit HP Akurat' : '🟡 Perkiraan Jaringan'})\n\nTitik di peta akan langsung digeser tepat ke tempat Anda berdiri!`;
    if (!confirm(confirmMsg)) return;

    try {
      const tID = point.ticket_id || point.ticketID;
      if (tID) {
        await axios.patch(`${API}/tickets/${tID}/location`, { lat: loc.lat, lng: loc.lng });
      } else if (point.customer_id) {
        await axios.patch(`${API}/customers/${point.customer_id}/location`, { lat: loc.lat, lng: loc.lng });
      } else if (point.device_id) {
        await axios.patch(`${API}/devices/${encodeURIComponent(point.device_id)}`, { lat: loc.lat, lng: loc.lng });
      } else if (point.type === 'router') {
        await axios.put(`${API}/map/noc-location`, { lat: loc.lat, lng: loc.lng });
      }
      alert(`✅ Titik "${point.title}" berhasil digeser presisi ke koordinat GPS Anda!`);
      await loadMapPoints();
      if (mapInstanceRef.current) {
        mapInstanceRef.current.flyTo([loc.lat, loc.lng], 18, { duration: 1.0 });
      }
    } catch (err) {
      alert('Gagal mengalibrasi koordinat: ' + (err.response?.data?.error || err.message));
    }
  };

  // Pindahkan Router Pusat NOC ke Koordinat GPS Saat Ini
  const handleSetNocToCurrentGPS = async () => {
    if (!userLocation) {
      detectUserLocation(true);
      return;
    }
    if (
      !confirm(
        `Pindahkan Router Pusat NOC ke posisi Anda saat ini di:\n${userLocation.addressName}?\nLat: ${userLocation.lat.toFixed(6)}, Lng: ${userLocation.lng.toFixed(6)}`
      )
    ) {
      return;
    }
    try {
      await axios.put(`${API}/map/noc-location`, { lat: userLocation.lat, lng: userLocation.lng });
      setNocCenter({ lat: userLocation.lat, lng: userLocation.lng, name: 'MikroTik Core Router' });
      setLocationNotice(null);
      if (mapInstanceRef.current) {
        mapInstanceRef.current.setView([userLocation.lat, userLocation.lng], 16, { animate: true });
      }
      alert('✅ Lokasi Router Pusat NOC berhasil dipindahkan ke posisi Anda!');
      loadMapPoints();
    } catch (err) {
      alert('Gagal memindahkan NOC: ' + (err.response?.data?.error || err.message));
    }
  };

  // Lompat Cepat ke Kota/Area Tertentu (misal Jember)
  const jumpToLocation = (lat, lng, zoom = 15, name = '') => {
    if (mapInstanceRef.current) {
      mapInstanceRef.current.flyTo([lat, lng], zoom, { duration: 1.0 });
    }
  };

  // Sinkronkan Router NOC langsung ke PT Satelit Global Media (Sanggrahan, Curahkalong, Bangsalsari, Jember)
  const handleSyncToPTSatellite = async () => {
    try {
      await axios.put(`${API}/map/noc-location`, {
        lat: -8.130588,
        lng: 113.540639,
        name: 'PT Satelit Global Media (Sanggrahan Curahkalong)',
      });
    } catch (e) {
      console.warn('Backend update notice:', e.message);
    }
    setNocCenter({ lat: -8.130588, lng: 113.540639, name: 'PT Satelit Global Media (Sanggrahan Curahkalong)' });
    setLocationNotice(null);
    if (mapInstanceRef.current) {
      mapInstanceRef.current.setView([-8.130588, 113.540639], 17, { animate: true });
    }
    await loadMapPoints();
    alert('✅ Peta berhasil disinkronkan presisi ke PT Satelit Global Media (Sanggrahan, Curahkalong, Bangsalsari)!');
  };

  // Muat seluruh data peta + device + pelanggan + tiket langsung dari backend (tanpa data demo palsu)
  const loadMapPoints = async () => {
    try {
      const [resMap, resDev, resCust, resTick] = await Promise.all([
        axios.get(`${API}/map/points`),
        axios.get(`${API}/devices`).catch(() => ({ data: { data: [] } })),
        axios.get(`${API}/customers`).catch(() => ({ data: { data: [] } })),
        axios.get(`${API}/tickets?status=open`).catch(() => ({ data: { data: [] } })),
      ]);

      setBackendOffline(false);
      const pts = resMap.data?.data || [];
      setPoints(pts);
      setUnpinnedCustomers(resMap.data?.unpinned_customers || 0);
      if (typeof resMap.data?.mikrotik_connected === 'boolean') {
        setMapMtConnected(resMap.data.mikrotik_connected);
      }
      setDevices(resDev.data?.data || []);
      setCustomers(resCust.data?.data || []);
      setTickets(resTick.data?.data || []);

      const center = resMap.data?.noc_center || { lat: -8.130588, lng: 113.540639, name: 'PT Satelit Global Media (Sanggrahan Curahkalong)' };
      setNocCenter(center);
      if (!hasCenteredInitiallyRef.current && mapInstanceRef.current && center.lat) {
        hasCenteredInitiallyRef.current = true;
        mapInstanceRef.current.setView([center.lat, center.lng], 16);
      }
    } catch (err) {
      console.warn('Backend map belum terjangkau:', err?.message);
      setBackendOffline(true);
      setMapMtConnected(false);
      setPoints([]);
    } finally {
      setLoading(false);
    }
  };

  // Selesaikan tiket langsung dari popup
  const handleResolveTicket = async (ticketId) => {
    if (!confirm(`Selesaikan tiket #${ticketId} dari peta?`)) return;
    try {
      await axios.patch(`${API}/tickets/${ticketId}/status`, { status: 'resolved' });
      alert('✅ Tiket gangguan berhasil diselesaikan!');
      loadMapPoints();
    } catch (err) {
      alert('Gagal: ' + (err.response?.data?.error || err.message));
    }
  };

  // Ping seluruh node infrastruktur dari server
  const handlePingAll = async () => {
    setPinging(true);
    try {
      const res = await axios.post(`${API}/devices/ping-all`);
      const list = res.data.data || [];
      const downCount = list.filter((d) => d.status === 'down').length;
      alert(`📡 Ping selesai pada ${list.length} node!\n🟢 Online: ${list.length - downCount} | 🔴 Down: ${downCount}`);
      loadMapPoints();
    } catch (err) {
      alert('Gagal ping node: ' + (err.response?.data?.error || err.message));
    } finally {
      setPinging(false);
    }
  };

  // Cari lokasi via OpenStreetMap Nominatim
  const handleSearchLocation = async (e) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setSearchingLoc(true);
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(searchQuery)}`;
      const res = await axios.get(url);
      if (res.data && res.data.length > 0) {
        const hit = res.data[0];
        const lat = parseFloat(hit.lat);
        const lng = parseFloat(hit.lon);
        if (mapInstanceRef.current) {
          mapInstanceRef.current.setView([lat, lng], 16, { animate: true });
        }
      } else {
        alert(`Lokasi "${searchQuery}" tidak ditemukan. Coba nama kecamatan/kota lain atau masukkan koordinat (contoh: -6.9175, 107.6191).`);
      }
    } catch {
      alert('Gagal mencari alamat (periksa koneksi internet).');
    } finally {
      setSearchingLoc(false);
    }
  };

  // Deteksi GPS Browser/HP dan jadikan Pusat NOC Router
  const handleUseMyGPSForNoc = () => {
    if (!navigator.geolocation) {
      alert('Browser tidak mendukung Geolocation GPS.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude, longitude } = pos.coords;
        if (!confirm(`Pasang lokasi Router Pusat (NOC) ke koordinat GPS Anda saat ini?\nLat: ${latitude.toFixed(6)}\nLng: ${longitude.toFixed(6)}`)) {
          return;
        }
        try {
          await axios.put(`${API}/map/noc-location`, { lat: latitude, lng: longitude });
          if (mapInstanceRef.current) {
            mapInstanceRef.current.setView([latitude, longitude], 16, { animate: true });
          }
          alert('✅ Koordinat Pusat Router NOC berhasil diperbarui sesuai GPS Anda!');
          loadMapPoints();
        } catch (err) {
          alert('Gagal menyimpan koordinat: ' + (err.response?.data?.error || err.message));
        }
      },
      (err) => {
        alert(`Gagal membaca GPS (${err.message}).\nTips: Pada akses HTTP LAN non-HTTPS, sebagian browser HP memblokir GPS otomatis. Gunakan fitur "Pin Lokasi di Peta" atau cari nama daerah Anda lalu klik langsung di peta!`);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  // Simpan koordinat hasil klik peta sesuai target yang dipilih
  const savePickedCoordinate = async (lat, lng) => {
    const mode = pinModeRef.current;
    if (!mode) return;

    try {
      if (mode.targetType === 'self') {
        const geo = await reverseGeocode(lat, lng);
        const manualLoc = {
          lat,
          lng,
          accuracy: 5,
          addressName: geo.addressName,
          source: 'manual',
          updatedAt: Date.now(),
        };
        localStorage.setItem('netguard_manual_self_pos', JSON.stringify(manualLoc));
        setUserLocation(manualLoc);
        setGpsError(null);
        updateUserMarkerOnMap(lat, lng, 5, manualLoc);
        setPinMode(null);
        alert(`✅ Posisi perangkat Anda berhasil dikalibrasi akurat ke (${lat.toFixed(6)}, ${lng.toFixed(6)})!`);
        return;
      } else if (mode.targetType === 'noc') {
        await axios.put(`${API}/map/noc-location`, { lat, lng });
      } else if (mode.targetType === 'device') {
        await axios.patch(`${API}/devices/${encodeURIComponent(mode.targetId)}`, { lat, lng });
      } else if (mode.targetType === 'customer') {
        await axios.patch(`${API}/customers/${mode.targetId}/location`, { lat, lng });
      } else if (mode.targetType === 'ticket') {
        await axios.patch(`${API}/tickets/${mode.targetId}/location`, { lat, lng });
      }
      setPinMode(null);
      await loadMapPoints();
      alert(`✅ Lokasi akurat "${mode.label}" berhasil disimpan ke (${lat.toFixed(6)}, ${lng.toFixed(6)})!`);
    } catch (err) {
      alert('Gagal menyimpan lokasi: ' + (err.response?.data?.error || err.message));
    }
  };

  // Tambah Node Infrastruktur baru
  const handleCreateDevice = async (e) => {
    e.preventDefault();
    try {
      const payload = {
        id: newDevice.id.trim(),
        name: newDevice.name.trim(),
        ip: newDevice.ip.trim(),
      };
      if (newDevice.lat && newDevice.lng) {
        payload.lat = parseFloat(newDevice.lat);
        payload.lng = parseFloat(newDevice.lng);
      } else if (mapInstanceRef.current) {
        const c = mapInstanceRef.current.getCenter();
        payload.lat = c.lat;
        payload.lng = c.lng;
      }
      await axios.post(`${API}/devices`, payload);
      setNewDevice({ id: '', name: '', ip: '', lat: '', lng: '' });
      setShowDeviceModal(false);
      alert('✅ Node infrastruktur ditambahkan & dipetakan!');
      loadMapPoints();
    } catch (err) {
      alert('Gagal menambah node: ' + (err.response?.data?.error || err.message));
    }
  };

  const handleDeleteDevice = async (id) => {
    if (!confirm(`Hapus node infrastruktur "${id}" dari daftar monitoring & peta?`)) return;
    try {
      await axios.delete(`${API}/devices/${encodeURIComponent(id)}`);
      loadMapPoints();
    } catch (err) {
      alert('Gagal menghapus node: ' + (err.response?.data?.error || err.message));
    }
  };

  // Simpan hasil edit koordinat/nama/ip device
  const handleSaveEditDevice = async (e) => {
    e.preventDefault();
    if (!editingDevice) return;
    try {
      const payload = {
        name: editingDevice.name.trim(),
        ip: editingDevice.ip.trim(),
      };
      if (editingDevice.lat !== '' && editingDevice.lng !== '' && !isNaN(editingDevice.lat) && !isNaN(editingDevice.lng)) {
        payload.lat = parseFloat(editingDevice.lat);
        payload.lng = parseFloat(editingDevice.lng);
      }
      await axios.patch(`${API}/devices/${encodeURIComponent(editingDevice.id)}`, payload);
      alert(`✅ Titik koordinat dan info node "${editingDevice.id}" berhasil diperbarui!`);
      setEditingDevice(null);
      await loadMapPoints();
    } catch (err) {
      alert('Gagal update node: ' + (err.response?.data?.error || err.message));
    }
  };

  // Fokuskan peta ke koordinat titik device / pelanggan / tiket tertentu
  const focusOnPoint = (target) => {
    if (!mapInstanceRef.current || !target) return;
    let lat = target.lat != null ? Number(target.lat) : null;
    let lng = target.lng != null ? Number(target.lng) : null;

    if ((lat == null || lng == null || isNaN(lat) || isNaN(lng) || (lat === 0 && lng === 0)) && target.id) {
      const d = devices.find((x) => x.id === target.id || x.name === target.id);
      if (d && d.lat && d.lng) {
        lat = Number(d.lat);
        lng = Number(d.lng);
      } else {
        const pt = points.find(
          (p) => p.device_id === target.id || p.id === target.id || p.id === `dev-${target.id}`
        );
        if (pt && pt.lat && pt.lng) {
          lat = Number(pt.lat);
          lng = Number(pt.lng);
        }
      }
    }

    if (lat && lng && !isNaN(lat) && !isNaN(lng)) {
      mapInstanceRef.current.flyTo([lat, lng], 17, { duration: 1.0 });
      setTimeout(() => {
        const keys = [
          target.id,
          `dev-${target.id}`,
          `ticket-${target.id}`,
          `cust-${target.id}`,
        ];
        for (const k of keys) {
          if (markersMapRef.current[k]) {
            markersMapRef.current[k].openPopup();
            break;
          }
        }
      }, 1100);
    }
  };

  // Reaksi ketika focusTarget dipicu dari tab lain (Tickets / Customers)
  useEffect(() => {
    if (focusTarget) {
      focusOnPoint(focusTarget);
      if (onClearFocusTarget) {
        onClearFocusTarget();
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusTarget, points]);

  // Inisialisasi Map Leaflet
  useEffect(() => {
    if (!mapContainerRef.current) return;

    if (!mapInstanceRef.current) {
      const worldBounds = L.latLngBounds([-85, -180], [85, 180]);
      const map = L.map(mapContainerRef.current, {
        center: [nocCenter.lat || -8.130588, nocCenter.lng || 113.540639],
        zoom: 15,
        minZoom: 3,
        maxZoom: 19,
        maxBounds: worldBounds,
        maxBoundsViscosity: 1.0,
        zoomControl: false,
      });

      const styleConf = MAP_STYLES[mapStyle] || MAP_STYLES.voyager;
      const initialLayer = L.tileLayer(styleConf.url, {
        attribution: styleConf.attribution,
        maxNativeZoom: styleConf.maxNativeZoom || 18,
        maxZoom: 19,
        noWrap: true,
        detectRetina: false,
        keepBuffer: 8,
        updateWhenIdle: false,
      }).addTo(map);
      tileLayerRef.current = initialLayer;

      L.control.zoom({ position: 'bottomright' }).addTo(map);

      const linksGroup = L.layerGroup().addTo(map);
      const markersGroup = L.layerGroup().addTo(map);
      linksLayerRef.current = linksGroup;
      markersLayerRef.current = markersGroup;
      mapInstanceRef.current = map;

      map.on('click', (ev) => {
        if (pinModeRef.current) {
          savePickedCoordinate(ev.latlng.lat, ev.latlng.lng);
        }
      });
    }

    loadMapPoints();
    detectUserLocation(false);
    const interval = setInterval(loadMapPoints, 8000); // Poll lebih cepat: 8s untuk trouble MikroTik terdeteksi segera
    return () => {
      clearInterval(interval);
      if (watchIdRef.current && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Otomatis sinkronkan peta begitu status koneksi MikroTik berubah (Standby <-> Terhubung)
  useEffect(() => {
    const curr = mtStatus?.connected;
    if (typeof curr === 'boolean' && prevMtConnectedRef.current !== null && prevMtConnectedRef.current !== curr) {
      loadMapPoints();
    }
    if (typeof curr === 'boolean') {
      prevMtConnectedRef.current = curr;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mtStatus?.connected]);

  // Update Layer Tile ketika tema map diganti (tetap tajam & anti-hilang saat zoom)
  useEffect(() => {
    if (!mapInstanceRef.current) return;
    if (tileLayerRef.current) {
      mapInstanceRef.current.removeLayer(tileLayerRef.current);
    }
    const styleConf = MAP_STYLES[mapStyle] || MAP_STYLES.voyager;
    if (mapContainerRef.current) {
      mapContainerRef.current.style.backgroundColor = styleConf.bg;
    }
    const newLayer = L.tileLayer(styleConf.url, {
      attribution: styleConf.attribution,
      maxNativeZoom: styleConf.maxNativeZoom || 18,
      maxZoom: 19,
      noWrap: true,
      detectRetina: false,
      keepBuffer: 8,
      updateWhenIdle: false,
    }).addTo(mapInstanceRef.current);
    tileLayerRef.current = newLayer;
  }, [mapStyle]);

  // Update Markers & Garis Topologi saat points/filter/topology berubah
  useEffect(() => {
    if (!mapInstanceRef.current || !markersLayerRef.current || !linksLayerRef.current) return;

    const map = mapInstanceRef.current;
    const group = markersLayerRef.current;
    const linkGroup = linksLayerRef.current;
    group.clearLayers();
    linkGroup.clearLayers();
    markersMapRef.current = {};

    const filtered = points.filter((p) => {
      if (filterType === 'problem') {
        return p.status === 'problem' || p.priority === 'P0' || p.priority === 'P1';
      }
      if (filterType === 'device') {
        return p.type === 'device' || p.type === 'router';
      }
      if (filterType === 'customer') {
        return p.type === 'customer';
      }
      return true;
    });

    const routerPoint = points.find((p) => p.type === 'router');
    const latLngs = [];

    // Gambar garis topologi jika aktif
    if (showTopology && routerPoint) {
      filtered.forEach((p) => {
        if (p.type === 'router' || !p.lat || !p.lng) return;
        const isProb = p.status === 'problem' || p.status === 'isolated';
        const lineColor = isProb ? '#f43f5e' : p.type === 'device' ? '#06b6d4' : '#10b981';
        L.polyline(
          [
            [routerPoint.lat, routerPoint.lng],
            [p.lat, p.lng],
          ],
          {
            color: lineColor,
            weight: isProb ? 2.5 : 1.5,
            opacity: isProb ? 0.85 : 0.45,
            dashArray: isProb ? '6, 6' : undefined,
          }
        ).addTo(linkGroup);
      });
    }

    filtered.forEach((p) => {
      if (!p.lat || !p.lng) return;

      const canEdit = userRole === 'admin' || userRole === 'teknisi';
      const marker = L.marker([p.lat, p.lng], {
        icon: createMarkerIcon(p),
        draggable: canEdit, // Admin/Teknisi bisa drag marker langsung
      });

      markersMapRef.current[p.id] = marker;
      if (p.device_id) {
        markersMapRef.current[`dev-${p.device_id}`] = marker;
        markersMapRef.current[p.device_id] = marker;
      }
      const tID = p.ticket_id || p.ticketID;
      if (tID) {
        markersMapRef.current[`ticket-${tID}`] = marker;
        markersMapRef.current[String(tID)] = marker;
      }
      if (p.customer_id) {
        markersMapRef.current[`cust-${p.customer_id}`] = marker;
        markersMapRef.current[String(p.customer_id)] = marker;
      }

      latLngs.push([p.lat, p.lng]);

      const locBadge =
        p.location_source === 'noc_router'
          ? '📍 Lokasi Router NOC'
          : p.location_source === 'device'
            ? '📍 Lokasi Switch/Node'
            : p.location_source === 'customer'
              ? '📍 Lokasi Rumah Pelanggan'
              : '📍 Koordinat GPS Akurat';

      const popupDiv = document.createElement('div');
      popupDiv.className = 'p-1 font-sans';
      const safeTitle = escapeHtml(p.title);
      const safePriority = escapeHtml(p.priority);
      const safeDetail = escapeHtml(p.detail || '-');
      const safeIP = escapeHtml(p.ip);
      const safeStatus = escapeHtml(p.status);
      const safeLocBadge = escapeHtml(locBadge);
      const safeId = escapeHtml(p.id);
      const safeTicketId = escapeHtml(tID);
      popupDiv.innerHTML = `
        <div style="min-width: 240px; color: #0f172a; font-family: sans-serif;">
          <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px;">
            <strong style="font-size: 13px; color: ${p.status === 'problem' ? '#e11d48' : '#0284c7'};">${safeTitle}</strong>
            ${p.priority ? `<span style="background: #e11d48; color: #fff; padding: 2px 6px; border-radius: 9999px; font-weight: bold; font-size: 10px;">${safePriority}</span>` : ''}
          </div>
          <p style="font-size: 11px; color: #334155; margin: 4px 0;">${safeDetail}</p>
          ${p.ip ? `<div style="font-size: 11px; font-family: monospace; color: #0369a1; margin: 2px 0;">IP: ${safeIP}</div>` : ''}
          <div style="font-size: 10px; color: #475569; margin-top: 4px;">${safeLocBadge}</div>
          <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 6px; font-size: 10px; color: #64748b;">
            <span>${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}</span>
            <span style="font-weight: bold; color: ${p.status === 'problem' || p.status === 'isolated' ? '#e11d48' : '#059669'}; text-transform: uppercase;">${safeStatus}</span>
          </div>
          <div style="margin-top: 4px;">
            <a href="https://www.google.com/maps?q=${p.lat},${p.lng}" target="_blank" rel="noreferrer" style="display: inline-block; font-size: 10px; color: #0284c7; text-decoration: underline;">
              🧭 Buka Arah di Google Maps
            </a>
          </div>
          <div style="display: flex; gap: 4px; margin-top: 8px; flex-wrap: wrap;">
            ${tID ? `
              <button id="btn-resolve-${safeTicketId}" style="flex: 1; background: #2563eb; color: white; border: none; padding: 6px 8px; border-radius: 6px; font-size: 11px; font-weight: 600; cursor: pointer;">
                ✓ Selesai #${safeTicketId}
              </button>
            ` : ''}
            <button id="btn-cal-${safeId}" style="flex: 1; background: #059669; color: white; border: none; padding: 6px 8px; border-radius: 6px; font-size: 11px; font-weight: 600; cursor: pointer;" title="Tarik dan kalibrasikan titik ini tepat ke posisi GPS HP/Laptop Anda saat ini">
              🎯 Geser ke GPS HP
            </button>
            <button id="btn-move-${safeId}" style="background: #0f172a; color: #38bdf8; border: 1px solid #334155; padding: 6px 8px; border-radius: 6px; font-size: 11px; font-weight: 600; cursor: pointer;" title="Klik lokasi baru langsung di peta">
              📌 Pin
            </button>
          </div>
        </div>
      `;

      marker.bindPopup(popupDiv);

      // Auto-save koordinat saat marker di-drag (Admin/Teknisi only)
      if (canEdit) {
        marker.on('dragend', async (ev) => {
          const { lat: newLat, lng: newLng } = ev.target.getLatLng();
          const tIDdrag = p.ticket_id || p.ticketID;
          try {
            if (tIDdrag) {
              await axios.patch(`${API}/tickets/${tIDdrag}/location`, { lat: newLat, lng: newLng });
            } else if (p.customer_id) {
              await axios.patch(`${API}/customers/${p.customer_id}/location`, { lat: newLat, lng: newLng });
            } else if (p.device_id) {
              await axios.patch(`${API}/devices/${encodeURIComponent(p.device_id)}`, { lat: newLat, lng: newLng });
            } else if (p.type === 'router') {
              await axios.put(`${API}/map/noc-location`, { lat: newLat, lng: newLng });
            }
            // Refresh peta tanpa animasi paksa
            loadMapPoints();
          } catch (err) {
            console.warn('Gagal simpan drag koordinat:', err.message);
          }
        });
      }

      marker.on('popupopen', () => {
        if (tID) {
          const btn = document.getElementById(`btn-resolve-${tID}`);
          if (btn) btn.onclick = () => handleResolveTicket(tID);
        }
        const calBtn = document.getElementById(`btn-cal-${p.id}`);
        if (calBtn) {
          calBtn.onclick = () => handleCalibratePointToUserGPS(p);
        }
        const moveBtn = document.getElementById(`btn-move-${p.id}`);
        if (moveBtn) {
          moveBtn.onclick = () => {
            marker.closePopup();
            let targetType = 'noc';
            let targetId = '';
            if (p.type === 'device' && p.device_id) {
              targetType = 'device';
              targetId = p.device_id;
            } else if (p.type === 'customer' && p.customer_id) {
              targetType = 'customer';
              targetId = String(p.customer_id);
            } else if (p.type === 'ticket' && tID) {
              targetType = 'ticket';
              targetId = String(tID);
            }
            setPinMode({ targetType, targetId, label: p.title });
          };
        }
      });

      group.addLayer(marker);
    });

    if (latLngs.length > 0 && filterType === 'problem') {
      const bounds = L.latLngBounds(latLngs);
      map.fitBounds(bounds, { padding: [60, 60], maxZoom: 16 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points, filterType, showTopology]);

  const centerToNoc = () => {
    if (mapInstanceRef.current && nocCenter.lat) {
      mapInstanceRef.current.setView([nocCenter.lat, nocCenter.lng], 15, { animate: true });
    }
  };

  const problemPoints = points.filter(
    (p) => p.status === 'problem' || p.priority === 'P0' || p.priority === 'P1'
  );
  const deviceCount = points.filter((p) => p.type === 'device' || p.type === 'router').length;
  const customerCount = points.filter((p) => p.type === 'customer').length;

  const startManualPin = () => {
    let label = 'Router Pusat NOC';
    if (pinCategory === 'customer') {
      const c = customers.find((x) => String(x.id) === String(pinTargetId));
      if (!c) return alert('Pilih pelanggan terlebih dahulu!');
      label = `Pelanggan: ${c.name}`;
    } else if (pinCategory === 'device') {
      const d = devices.find((x) => x.id === pinTargetId);
      if (!d) return alert('Pilih node/device terlebih dahulu!');
      label = `Device: ${d.name}`;
    } else if (pinCategory === 'ticket') {
      const t = tickets.find((x) => String(x.id) === String(pinTargetId));
      if (!t) return alert('Pilih tiket terlebih dahulu!');
      label = `Tiket #${t.id}: ${t.title}`;
    }
    setPinMode({ targetType: pinCategory, targetId: pinTargetId, label });
    setShowPinModal(false);
  };

  return (
    <div className="space-y-3">
      {/* MINIMALIST HEADER & QUICK CONTROLS */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl px-4 py-3 shadow-md flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <h2 className="text-base sm:text-lg font-bold text-white tracking-tight flex items-center gap-2">
            <span>🗺️</span>
            <span>Peta Topologi &amp; GPS</span>
          </h2>
          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-cyan-950 text-cyan-300 border border-cyan-800">
            {problemPoints.length > 0 ? `${problemPoints.length} Gangguan` : 'Jaringan Normal'}
          </span>
          {userLocation && (() => {
            const acc = userLocation.accuracy;
            const isManual = userLocation.source === 'manual';
            const isGreen = isManual || acc <= 25;
            const isYellow = !isManual && acc <= 100;
            const label = isManual ? `📌 Posisi Terkalibrasi` :
                          acc <= 10 ? `🛰️ Satelit ±${Math.round(acc)}m` :
                          acc <= 25 ? `🟢 GPS ±${Math.round(acc)}m` :
                          acc <= 100 ? `🟡 GPS ±${Math.round(acc)}m` :
                          `🔴 Wi-Fi ±${Math.round(acc)}m`;
            const cls = isGreen ? 'text-emerald-300 bg-emerald-950/60 border-emerald-800/60' :
                        isYellow ? 'text-amber-300 bg-amber-950/60 border-amber-800/60' :
                        'text-rose-300 bg-rose-950/60 border-rose-800/60';
            return (
              <span className={`text-[11px] font-mono px-2 py-0.5 rounded-md border ${cls} cursor-pointer`}
                title={`Koordinat: ${userLocation.lat.toFixed(6)}, ${userLocation.lng.toFixed(6)}\nAlamat: ${userLocation.addressName}\nKlik untuk fokus ke posisi Anda`}
                onClick={() => detectUserLocation(true)}>
                {label}
              </span>
            );
          })()}
          {(() => {
            const isConnected = mapMtConnected !== null ? mapMtConnected : Boolean(mtStatus?.connected);
            return (
              <span className={`text-[11px] font-bold px-2 py-0.5 rounded-md border ${isConnected ? 'text-emerald-300 bg-emerald-950/60 border-emerald-800' : 'text-slate-400 bg-slate-900/60 border-slate-800'}`}
                title={isConnected ? `MikroTik ${mtStatus?.identity || ''} terhubung — trouble marker & status pelanggan sinkron otomatis` : 'MikroTik belum terhubung — tidak ada trouble marker palsu'}>
                {isConnected ? `📡 MikroTik ✓` : `📡 MikroTik Standby`}
              </span>
            );
          })()}
        </div>

        {/* Quick Actions */}
        <div className="flex items-center gap-1.5 flex-wrap w-full sm:w-auto">
          <button
            type="button"
            onClick={handleSyncToPTSatellite}
            title="Pusatkan ke kantor PT Satelit Global Media (Sanggrahan Curahkalong Bangsalsari)"
            className="flex-1 sm:flex-initial px-3 py-1.5 rounded-xl text-xs font-bold bg-cyan-950 hover:bg-cyan-900 border border-cyan-700 text-cyan-200 transition flex items-center justify-center gap-1 shadow-sm"
          >
            <span>🏢</span>
            <span>PT SGM</span>
          </button>

          {userRole !== 'noc' && (
            <button
              type="button"
              onClick={() => setShowPinModal(true)}
              title="Koreksi atau pasang titik lokasi pelanggan / node di peta"
              className="flex-1 sm:flex-initial px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 transition flex items-center justify-center gap-1"
            >
              <span>📌</span>
              <span>Pin Titik</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowDeviceModal(true)}
            title="Kelola daftar node switch, ODP, router, dan server"
            className="flex-1 sm:flex-initial px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition flex items-center justify-center gap-1"
          >
            <span>🖥️</span>
            <span>Node ({devices.length})</span>
          </button>

          <button
            type="button"
            onClick={loadMapPoints}
            disabled={loading}
            title="Muat ulang data titik koordinat"
            className="px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition flex items-center justify-center"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* BANNER MIKROTIK & GPS STATUS */}
      {backendOffline && (
        <div className="bg-amber-950/60 border border-amber-700/60 rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs text-amber-200">
          <span>⚠️ <strong>Server Backend Belum Terhubung</strong> — Peta tidak menampilkan data gangguan palsu. Sambungkan ke server lokal LAN agar data live muncul.</span>
        </div>
      )}
      {!backendOffline && (() => {
        const isConnected = mapMtConnected !== null ? mapMtConnected : Boolean(mtStatus?.connected);
        if (!isConnected) {
          return (
            <div className="bg-slate-900/80 border border-slate-700 rounded-xl px-3 py-2 flex items-center gap-2 text-xs text-slate-300">
              <span className="text-slate-400 text-base">📡</span>
              <span><strong>MikroTik Standby</strong> — Belum tersambung ke RouterOS. Tidak ada gangguan palsu; saat MikroTik disambungkan, gangguan interface, Netwatch, dan PPPoE putus otomatis muncul di peta.</span>
            </div>
          );
        }
        return (
          <div className="bg-emerald-950/60 border border-emerald-800/60 rounded-xl px-3 py-2 flex items-center gap-2 text-xs text-emerald-300">
            <span className="text-emerald-400 text-base animate-pulse">📡</span>
            <span><strong>MikroTik Terhubung</strong> — {mtStatus?.identity || 'RouterOS'} aktif, trouble marker (Interface, Netwatch, PPPoE putus) sinkron otomatis setiap 8 detik.</span>
          </div>
        );
      })()}

      {(gpsError || (userLocation && userLocation.source !== 'manual' && userLocation.accuracy > 100)) && (
        <div className="bg-slate-900/90 border border-amber-700/60 rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-200">
          <span>
            {gpsError
              ? `📍 ${gpsError}`
              : `📍 Akurasi perangkat saat ini ±${Math.round(userLocation.accuracy)}m (estimasi Wi-Fi/seluler). Jika posisi di peta meleset, klik tombol di kanan untuk pin titik asli perangkat Anda.`}
          </span>
          <button
            type="button"
            onClick={() => setPinMode({ targetType: 'self', targetId: 'self', label: 'Posisi Perangkat Saya (HP/Laptop)' })}
            className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-bold text-[11px] shrink-0"
          >
            📌 Pin Posisi Saya
          </button>
        </div>
      )}

      {/* BANNER AKTIF SAAT MODE PIN LOKASI */}
      {pinMode && (
        <div className="bg-amber-950/95 border-2 border-amber-500 rounded-xl p-3 flex items-center justify-between gap-2 shadow-lg animate-pulse">
          <div className="text-xs text-amber-100">
            <strong className="text-amber-300 block">📌 Mode Pasang Titik Aktif: {pinMode.label}</strong>
            Klik langsung pada peta untuk menyimpan koordinat GPS yang tepat.
          </div>
          <button
            onClick={() => setPinMode(null)}
            className="px-3 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white border border-amber-600 text-xs font-bold shrink-0"
          >
            Batal
          </button>
        </div>
      )}

      {/* MAP WRAPPER (FULL HEIGHT GOOGLE MAPS STYLE) */}
      <div
        className={`relative border rounded-2xl overflow-hidden shadow-2xl h-[calc(100vh-210px)] min-h-[500px] md:min-h-[620px] ${
          pinMode ? 'border-amber-500 ring-2 ring-amber-500/40 cursor-crosshair' : 'border-slate-800'
        }`}
        style={{ backgroundColor: (MAP_STYLES[mapStyle] || MAP_STYLES.voyager).bg }}
      >
        {/* FLOATING TOP SEARCH & FILTER BAR */}
        <div className="absolute top-3 left-3 right-3 z-[1000] flex flex-col gap-2 max-w-xl animate-fade-in-down">
          {/* Search Box */}
          <form onSubmit={handleSearchLocation} className="flex items-center gap-1.5 bg-slate-950/90 backdrop-blur-md p-1.5 rounded-2xl border border-slate-800 shadow-2xl transition-all focus-within:border-cyan-500 focus-within:ring-1 focus-within:ring-cyan-500/50">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari desa / area (mis: Bangsalsari, Curahkalong, Patrang)..."
              className="flex-1 bg-transparent px-3 py-1.5 text-xs text-white placeholder-slate-400 focus:outline-none"
            />
            <button
              type="submit"
              disabled={searchingLoc}
              className="px-3 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-bold text-xs shadow transition shrink-0 btn-interactive"
            >
              {searchingLoc ? '...' : 'Cari'}
            </button>
          </form>

          {/* Floating Filter Pills */}
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar bg-slate-950/85 backdrop-blur-md p-1 rounded-xl border border-slate-800 shadow-xl text-xs font-semibold whitespace-nowrap">
            <button
              onClick={() => setFilterType('all')}
              className={`px-2.5 py-1 rounded-lg transition btn-interactive ${filterType === 'all' ? 'bg-cyan-600 text-white shadow' : 'text-slate-400 hover:text-white'}`}
            >
              Semua ({points.length})
            </button>
            <button
              onClick={() => setFilterType('problem')}
              className={`px-2.5 py-1 rounded-lg transition btn-interactive flex items-center gap-1 ${filterType === 'problem' ? 'bg-rose-600 text-white shadow' : 'text-rose-400 hover:text-rose-300'}`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-rose-400 animate-ping"></span>
              Gangguan ({problemPoints.length})
            </button>
            <button
              onClick={() => setFilterType('device')}
              className={`px-2.5 py-1 rounded-lg transition btn-interactive ${filterType === 'device' ? 'bg-cyan-600 text-white shadow' : 'text-slate-400 hover:text-white'}`}
            >
              Node ({deviceCount})
            </button>
            <button
              onClick={() => setFilterType('customer')}
              className={`px-2.5 py-1 rounded-lg transition btn-interactive ${filterType === 'customer' ? 'bg-emerald-600 text-white shadow' : 'text-slate-400 hover:text-white'}`}
            >
              Pelanggan ({customerCount})
            </button>

            <span className="text-slate-700 px-0.5">|</span>

            {/* Layer Switch (Jalan vs Satelit vs Dark) */}
            <button
              onClick={() => setMapStyle(mapStyle === 'satellite' ? 'voyager' : 'satellite')}
              className="px-2 py-1 rounded-lg text-amber-300 hover:text-white bg-slate-900 border border-slate-700 text-[11px] btn-interactive hover:scale-105"
              title="Beralih antara peta jalan dan citra satelit"
            >
              {mapStyle === 'satellite' ? '🗺️ Peta Jalan' : '🛰️ Satelit'}
            </button>
          </div>
        </div>

        {/* FLOATING ACTION BUTTONS (BOTTOM RIGHT - GOOGLE MAPS STYLE) */}
        <div className="absolute bottom-4 right-4 z-[1000] flex flex-col items-center gap-2">
          {/* Topologi Toggle FAB */}
          <button
            type="button"
            onClick={() => setShowTopology((v) => !v)}
            title={`Garis Topologi Jalur Jaringan (${showTopology ? 'Aktif' : 'Nonaktif'})`}
            className={`w-10 h-10 rounded-full border shadow-xl flex items-center justify-center text-sm btn-interactive hover:scale-110 active:scale-90 ${
              showTopology ? 'bg-cyan-600 text-white border-cyan-400 shadow-cyan-500/20' : 'bg-slate-900/90 text-slate-400 border-slate-700 hover:text-white'
            }`}
          >
            🔗
          </button>

          {/* Jump to SGM HQ FAB */}
          <button
            type="button"
            onClick={handleSyncToPTSatellite}
            title="Pusatkan ke Kantor PT Satelit Global Media (Sanggrahan Bangsalsari)"
            className="w-10 h-10 rounded-full bg-slate-900/95 hover:bg-slate-800 text-cyan-400 hover:text-cyan-300 border border-cyan-700/80 shadow-xl flex items-center justify-center text-sm btn-interactive hover:scale-110 active:scale-90"
          >
            🏢
          </button>

          {/* Google Maps Style My Location FAB */}
          <button
            type="button"
            onClick={() => detectUserLocation(true)}
            disabled={locatingUser}
            title="Pusatkan ke Posisi GPS Saya (Live Blue Dot)"
            className="w-12 h-12 rounded-full bg-cyan-600 hover:bg-cyan-500 text-white border-2 border-cyan-300 shadow-2xl flex items-center justify-center text-lg btn-interactive hover:scale-110 active:scale-90 shadow-cyan-600/30"
          >
            {locatingUser ? (
              <span className="w-5 h-5 border-2 border-white/40 border-t-white rounded-full animate-spin"></span>
            ) : (
              <span>🎯</span>
            )}
          </button>
        </div>

        {/* FLOATING BOTTOM LEFT STATS CHIP */}
        <div className="absolute bottom-4 left-4 z-[1000] hidden sm:flex items-center gap-2 bg-slate-950/90 backdrop-blur-md px-3 py-1.5 rounded-xl border border-slate-800 shadow-xl text-[11px] text-slate-300 font-mono animate-fade-in-up">
          <span className="text-rose-400 font-bold">{problemPoints.length} Gangguan</span>
          <span>&bull;</span>
          <span className="text-cyan-400 font-bold">{deviceCount} Node</span>
          <span>&bull;</span>
          <span className="text-emerald-400 font-bold">{customerCount} Pelanggan</span>
          <span>&bull;</span>
          {userLocation ? (
            <span className={`font-bold ${userLocation.accuracy <= 25 ? 'text-emerald-400' : userLocation.accuracy <= 100 ? 'text-amber-400' : 'text-rose-400'}`}>
              GPS ±{Math.round(userLocation.accuracy)}m
            </span>
          ) : (
            <span className="text-slate-500">GPS –</span>
          )}
          <span>&bull;</span>
          <span className="text-slate-400">NOC: {Number(nocCenter.lat || 0).toFixed(4)}, {Number(nocCenter.lng || 0).toFixed(4)}</span>
        </div>

        {/* LEAFLET MAP ELEMENT */}
        <div ref={mapContainerRef} className="w-full h-full z-10" />
      </div>

      {/* MODAL PILIH TARGET UNTUK MODE PIN LOKASI AKURAT */}
      {showPinModal && (
        <div className="fixed inset-0 z-[9999] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-white">📌 Pasang / Koreksi Titik di Peta</h3>
              <button onClick={() => setShowPinModal(false)} className="text-slate-400 hover:text-white font-bold">✕</button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-300 font-medium mb-1">1. Jenis Objek yang Dipindah / Dipin:</label>
                <select
                  value={pinCategory}
                  onChange={(e) => {
                    setPinCategory(e.target.value);
                    setPinTargetId('');
                  }}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white font-medium"
                >
                  <option value="noc">📡 Router Pusat NOC (MikroTik Hub)</option>
                  <option value="customer">🏠 Rumah Pelanggan PPPoE</option>
                  <option value="device">🖥️ Node Infrastruktur (Switch / ODP / Server)</option>
                  <option value="ticket">🚨 Titik Lokasi Tiket Gangguan</option>
                </select>
              </div>

              {pinCategory === 'customer' && (
                <div>
                  <label className="block text-slate-300 font-medium mb-1">2. Pilih Pelanggan:</label>
                  <select
                    value={pinTargetId}
                    onChange={(e) => setPinTargetId(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white"
                  >
                    <option value="">-- Pilih Pelanggan --</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.pppoe_user}) {c.lat ? '📍' : '⚠️ Belum dipin'}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {pinCategory === 'device' && (
                <div>
                  <label className="block text-slate-300 font-medium mb-1">2. Pilih Node Infrastruktur:</label>
                  <select
                    value={pinTargetId}
                    onChange={(e) => setPinTargetId(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white"
                  >
                    <option value="">-- Pilih Node --</option>
                    {devices.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name} ({d.ip})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {pinCategory === 'ticket' && (
                <div>
                  <label className="block text-slate-300 font-medium mb-1">2. Pilih Tiket Aktif:</label>
                  <select
                    value={pinTargetId}
                    onChange={(e) => setPinTargetId(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white"
                  >
                    <option value="">-- Pilih Tiket --</option>
                    {tickets.map((t) => (
                      <option key={t.id} value={t.id}>
                        #{t.id} - {t.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="flex gap-2 pt-2">
              <button
                onClick={() => setShowPinModal(false)}
                className="flex-1 bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold text-xs py-2.5 rounded-xl"
              >
                Batal
              </button>
              <button
                onClick={startManualPin}
                className="flex-1 bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs py-2.5 rounded-xl shadow"
              >
                Aktifkan Klik Peta
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL KELOLA NODE INFRASTRUKTUR (TAMBAH / EDIT / HAPUS SWITCH / ODP / SERVER) */}
      {showDeviceModal && (
        <div className="fixed inset-0 z-[9999] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-2xl w-full p-5 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <span>🖥️</span>
                  <span>Kelola &amp; Pemetaan Titik Node Device</span>
                </h3>
                <p className="text-slate-400 text-xs mt-0.5">
                  Atur koordinat GPS masing-masing perangkat Switch, Router, Tower, ODP, dan Server
                </p>
              </div>
              <button onClick={() => setShowDeviceModal(false)} className="text-slate-400 hover:text-white font-bold text-lg">✕</button>
            </div>

            {/* Pencarian Node */}
            <div className="flex items-center gap-2">
              <input
                type="text"
                placeholder="Cari ID, Nama, atau IP Device..."
                value={deviceSearch}
                onChange={(e) => setDeviceSearch(e.target.value)}
                className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500"
              />
              {deviceSearch && (
                <button
                  onClick={() => setDeviceSearch('')}
                  className="px-2.5 py-2 text-xs bg-slate-800 text-slate-300 rounded-xl hover:text-white"
                >
                  Reset
                </button>
              )}
            </div>

            {/* Daftar Node Eksisting */}
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider flex justify-between items-center">
                <span>Daftar Node Terdaftar ({devices.length}):</span>
                <span className="text-[10px] text-cyan-400 font-normal">Klik '🎯 Fokus' untuk melihat titik di peta</span>
              </div>
              {devices.length === 0 ? (
                <div className="text-xs text-slate-500 p-4 bg-slate-950 rounded-xl text-center">Belum ada node infrastruktur terdaftar.</div>
              ) : (
                <div className="divide-y divide-slate-800 bg-slate-950 border border-slate-800 rounded-xl max-h-72 overflow-y-auto">
                  {devices
                    .filter((d) => {
                      if (!deviceSearch.trim()) return true;
                      const q = deviceSearch.toLowerCase();
                      return (
                        d.id.toLowerCase().includes(q) ||
                        d.name.toLowerCase().includes(q) ||
                        d.ip.toLowerCase().includes(q)
                      );
                    })
                    .map((d) => (
                      <div key={d.id} className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs hover:bg-slate-900/50 transition">
                        <div className="min-w-0">
                          <div className="font-bold text-white flex items-center gap-2 flex-wrap">
                            <span className={`w-2.5 h-2.5 rounded-full ${d.status === 'down' ? 'bg-rose-500 animate-ping' : 'bg-emerald-400'}`}></span>
                            <span className="text-sm">{d.name}</span>
                            <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-cyan-400 font-bold">
                              {d.id}
                            </span>
                          </div>
                          <div className="text-[11px] font-mono text-slate-400 mt-1 flex flex-wrap items-center gap-2">
                            <span className="text-cyan-300">IP: {d.ip}</span>
                            <span>&bull;</span>
                            <span className={d.lat && d.lng ? 'text-emerald-400' : 'text-amber-400 font-semibold'}>
                              {d.lat && d.lng ? `📍 ${Number(d.lat).toFixed(5)}, ${Number(d.lng).toFixed(5)}` : '⚠️ Titik belum dipin'}
                            </span>
                            {d.last_ping && <span>&bull; Ping: {d.last_ping}</span>}
                          </div>
                        </div>

                        {/* Aksi Cepat Device */}
                        <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setShowDeviceModal(false);
                              focusOnPoint({ id: d.id, lat: d.lat, lng: d.lng, type: 'device' });
                            }}
                            title="Pusatkan dan zoom peta ke titik device ini"
                            className="px-2.5 py-1.5 rounded-lg bg-blue-950 hover:bg-blue-900 border border-blue-800 text-blue-300 text-[11px] font-bold flex items-center gap-1 shadow-sm transition"
                          >
                            <span>🎯</span>
                            <span>Fokus</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setShowDeviceModal(false);
                              setPinMode({ targetType: 'device', targetId: d.id, label: d.name });
                            }}
                            title="Klik lokasi baru langsung di atas peta untuk device ini"
                            className="px-2.5 py-1.5 rounded-lg bg-amber-950 hover:bg-amber-900 border border-amber-800 text-amber-300 text-[11px] font-semibold flex items-center gap-1 transition"
                          >
                            <span>📌</span>
                            <span>Pin Peta</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setEditingDevice({
                                id: d.id,
                                name: d.name,
                                ip: d.ip,
                                lat: d.lat != null ? String(d.lat) : '',
                                lng: d.lng != null ? String(d.lng) : '',
                              });
                            }}
                            title="Edit nama, IP, atau ketik koordinat Lat/Lng manual"
                            className="px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold flex items-center gap-1 transition"
                          >
                            <span>✏️</span>
                            <span>Edit</span>
                          </button>

                          {d.lat && d.lng && (
                            <a
                              href={`https://www.google.com/maps?q=${d.lat},${d.lng}`}
                              target="_blank"
                              rel="noreferrer"
                              title="Buka navigasi Google Maps di HP / tab baru"
                              className="px-2 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-cyan-300 text-[11px] font-semibold flex items-center gap-1 transition"
                            >
                              <span>🧭</span>
                              <span className="hidden sm:inline">G-Maps</span>
                            </a>
                          )}

                          <button
                            type="button"
                            onClick={() => handleDeleteDevice(d.id)}
                            title="Hapus node dari pemantauan"
                            className="px-2 py-1.5 rounded-lg bg-rose-950 hover:bg-rose-900 border border-rose-850 text-rose-300 text-[11px] font-semibold transition"
                          >
                            🗑️
                          </button>
                        </div>
                      </div>
                    ))}
                </div>
              )}
            </div>

            {/* Form Tambah Node Baru */}
            <form onSubmit={handleCreateDevice} className="border-t border-slate-800 pt-4 space-y-3 text-xs">
              <div className="font-bold text-cyan-400 flex items-center justify-between">
                <span>+ Tambah Node Baru</span>
                <span className="text-[10px] text-slate-400 font-normal">Otomatis dipasang di posisi tengah peta saat ini bila Lat/Lng kosong</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  required
                  placeholder="ID Node (mis: SW-CORE-02, ODP-01)"
                  value={newDevice.id}
                  onChange={(e) => setNewDevice({ ...newDevice, id: e.target.value })}
                  className="bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white font-mono focus:border-cyan-500"
                />
                <input
                  required
                  placeholder="Nama (mis: Switch Core Lantai 2)"
                  value={newDevice.name}
                  onChange={(e) => setNewDevice({ ...newDevice, name: e.target.value })}
                  className="bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white focus:border-cyan-500"
                />
                <input
                  required
                  placeholder="IP Ping (mis: 192.168.10.1)"
                  value={newDevice.ip}
                  onChange={(e) => setNewDevice({ ...newDevice, ip: e.target.value })}
                  className="bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white font-mono focus:border-cyan-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  placeholder="Latitude opsional (mis: -8.1724)"
                  value={newDevice.lat}
                  onChange={(e) => setNewDevice({ ...newDevice, lat: e.target.value })}
                  className="bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white font-mono"
                />
                <input
                  type="text"
                  placeholder="Longitude opsional (mis: 113.6995)"
                  value={newDevice.lng}
                  onChange={(e) => setNewDevice({ ...newDevice, lng: e.target.value })}
                  className="bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white font-mono"
                />
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (userLocation) {
                      setNewDevice({
                        ...newDevice,
                        lat: userLocation.lat.toFixed(6),
                        lng: userLocation.lng.toFixed(6),
                      });
                    } else {
                      detectUserLocation(false);
                    }
                  }}
                  className="flex-1 py-2 rounded-xl bg-blue-950 hover:bg-blue-900 border border-blue-700 text-blue-300 text-xs font-semibold flex items-center justify-center gap-1.5 transition"
                >
                  <span>📍</span>
                  <span>{userLocation ? `Pakai GPS Saya (${userLocation.village || 'Saat Ini'})` : 'Ambil Koordinat GPS Saya'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (mapInstanceRef.current) {
                      const c = mapInstanceRef.current.getCenter();
                      setNewDevice({ ...newDevice, lat: c.lat.toFixed(6), lng: c.lng.toFixed(6) });
                    }
                  }}
                  className="flex-1 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-cyan-300 text-xs font-semibold flex items-center justify-center gap-1.5 transition"
                >
                  <span>🎯</span>
                  <span>Gunakan Tengah Peta</span>
                </button>
              </div>

              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-600 hover:from-blue-500 hover:to-cyan-500 text-white font-bold shadow transition"
              >
                + Simpan Node Infrastruktur ke Peta
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL EDIT KOORDINAT & INFO DEVICE */}
      {editingDevice && (
        <div className="fixed inset-0 z-[10000] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-cyan-800/80 rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <span>📍</span>
                  <span>Edit Titik Lokasi Device</span>
                </h3>
                <span className="text-[11px] font-mono text-cyan-400">{editingDevice.id}</span>
              </div>
              <button
                onClick={() => setEditingDevice(null)}
                className="text-slate-400 hover:text-white font-bold text-lg"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveEditDevice} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Nama Device / Node:</label>
                <input
                  required
                  type="text"
                  value={editingDevice.name}
                  onChange={(e) => setEditingDevice({ ...editingDevice, name: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">IP Address Monitor:</label>
                <input
                  required
                  type="text"
                  value={editingDevice.ip}
                  onChange={(e) => setEditingDevice({ ...editingDevice, ip: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white font-mono focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Latitude (Lintang):</label>
                  <input
                    type="text"
                    placeholder="-6.2088"
                    value={editingDevice.lat}
                    onChange={(e) => setEditingDevice({ ...editingDevice, lat: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white font-mono focus:outline-none focus:border-cyan-500"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Longitude (Bujur):</label>
                  <input
                    type="text"
                    placeholder="106.8456"
                    value={editingDevice.lng}
                    onChange={(e) => setEditingDevice({ ...editingDevice, lng: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-white font-mono focus:outline-none focus:border-cyan-500"
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (userLocation) {
                      setEditingDevice({
                        ...editingDevice,
                        lat: userLocation.lat.toFixed(6),
                        lng: userLocation.lng.toFixed(6),
                      });
                    } else {
                      detectUserLocation(false);
                    }
                  }}
                  className="flex-1 py-2 rounded-xl bg-blue-950 hover:bg-blue-900 border border-blue-700 text-blue-300 text-xs font-semibold flex items-center justify-center gap-1.5 transition"
                >
                  <span>📍</span>
                  <span>{userLocation ? `Pakai GPS Saya (${userLocation.village || 'Saat Ini'})` : 'Ambil GPS Saya'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (mapInstanceRef.current) {
                      const c = mapInstanceRef.current.getCenter();
                      setEditingDevice({
                        ...editingDevice,
                        lat: c.lat.toFixed(6),
                        lng: c.lng.toFixed(6),
                      });
                    }
                  }}
                  className="flex-1 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-cyan-300 text-xs font-semibold flex items-center justify-center gap-1.5 transition"
                >
                  <span>🎯</span>
                  <span>Tengah Peta</span>
                </button>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingDevice(null)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-bold shadow transition"
                >
                  Simpan Titik Peta
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
