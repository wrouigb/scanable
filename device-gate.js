/**
 * Device approval gate — talks to InfinityFree PHP API.
 * Exposes window.DeviceGate.
 */
(function (global) {
  'use strict';

  const STORAGE_DEVICE_ID = 'myvicroads-device-id';
  const STORAGE_ADMIN_TOKEN = 'myvicroads-admin-token';
  const POLL_MS = 3500;

  let pollTimer = null;
  let cachedStatus = null;

  function apiBase() {
    const cfg = global.DEVICE_GATE_CONFIG || {};
    return String(cfg.API_BASE || '').replace(/\/$/, '');
  }

  function isNative() {
    try {
      return !!(global.Capacitor && typeof global.Capacitor.isNativePlatform === 'function'
        ? global.Capacitor.isNativePlatform()
        : global.Capacitor && global.Capacitor.isNative);
    } catch (_) {
      return false;
    }
  }

  function capacitorPlugin(name) {
    try {
      if (global.Capacitor && global.Capacitor.Plugins && global.Capacitor.Plugins[name]) {
        return global.Capacitor.Plugins[name];
      }
    } catch (_) { /* ignore */ }
    return null;
  }

  async function storageGet(key) {
    const Prefs = capacitorPlugin('Preferences');
    if (Prefs && typeof Prefs.get === 'function') {
      try {
        const res = await Prefs.get({ key });
        if (res && res.value != null) return res.value;
      } catch (_) { /* fall through */ }
    }
    try {
      return localStorage.getItem(key);
    } catch (_) {
      return null;
    }
  }

  async function storageSet(key, value) {
    const Prefs = capacitorPlugin('Preferences');
    if (Prefs && typeof Prefs.set === 'function') {
      try {
        await Prefs.set({ key, value: String(value) });
      } catch (_) { /* fall through */ }
    }
    try {
      localStorage.setItem(key, String(value));
    } catch (_) { /* private mode */ }
  }

  function uuidv4() {
    if (global.crypto && typeof global.crypto.randomUUID === 'function') {
      return global.crypto.randomUUID().replace(/-/g, '');
    }
    const bytes = new Uint8Array(16);
    if (global.crypto && global.crypto.getRandomValues) {
      global.crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
    }
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }

  async function ensureDeviceId() {
    let id = await storageGet(STORAGE_DEVICE_ID);
    if (id && /^[a-zA-Z0-9_-]+$/.test(id) && id.length <= 64) {
      return id;
    }
    id = uuidv4();
    await storageSet(STORAGE_DEVICE_ID, id);
    return id;
  }

  async function getAdminToken() {
    return (await storageGet(STORAGE_ADMIN_TOKEN)) || '';
  }

  async function setAdminToken(token) {
    if (!token) return;
    await storageSet(STORAGE_ADMIN_TOKEN, token);
  }

  async function collectDeviceInfo() {
    let platform = 'web';
    let model = 'Browser';
    let displayName = 'Web browser';

    try {
      if (global.Capacitor && typeof global.Capacitor.getPlatform === 'function') {
        platform = global.Capacitor.getPlatform() || platform;
      }
    } catch (_) { /* ignore */ }

    const Device = capacitorPlugin('Device');
    if (Device && typeof Device.getInfo === 'function') {
      try {
        const info = await Device.getInfo();
        platform = info.platform || platform;
        model = info.model || info.name || model;
        displayName = [info.name, info.model].filter(Boolean).join(' · ') || model;
      } catch (_) { /* ignore */ }
    } else {
      const ua = (global.navigator && global.navigator.userAgent) || '';
      model = ua.slice(0, 120) || model;
      displayName = platform === 'web' ? 'Web browser' : platform;
    }

    return { platform, model, displayName };
  }

  async function apiFetch(path, options) {
    const base = apiBase();
    if (!base || base.includes('YOUR_INFINITYFREE_HOST')) {
      const err = new Error('API_BASE not configured');
      err.code = 'CONFIG';
      throw err;
    }
    const opts = options || {};
    const headers = Object.assign({ Accept: 'application/json' }, opts.headers || {});
    const res = await fetch(base + path, Object.assign({}, opts, { headers }));
    let data = null;
    try {
      data = await res.json();
    } catch (_) {
      data = null;
    }
    if (!res.ok) {
      const err = new Error((data && data.error) || ('HTTP ' + res.status));
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data || {};
  }

  async function ensureRegistered() {
    const deviceId = await ensureDeviceId();
    const info = await collectDeviceInfo();
    const data = await apiFetch('/register.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deviceId,
        displayName: info.displayName,
        platform: info.platform,
        model: info.model,
      }),
    });

    if (data.adminToken) {
      await setAdminToken(data.adminToken);
    }

    cachedStatus = {
      deviceId,
      status: data.status || 'unknown',
      isAdmin: !!data.isAdmin,
    };
    return cachedStatus;
  }

  async function fetchStatus() {
    const deviceId = await ensureDeviceId();
    const data = await apiFetch('/status.php?deviceId=' + encodeURIComponent(deviceId));
    cachedStatus = {
      deviceId,
      status: data.status || 'unknown',
      isAdmin: !!data.isAdmin,
    };
    return cachedStatus;
  }

  function stopWatching() {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  function watchStatus(callback, intervalMs) {
    stopWatching();
    const ms = intervalMs || POLL_MS;
    const tick = async () => {
      try {
        const st = await fetchStatus();
        callback(null, st);
        if (st.status === 'approved' || st.status === 'denied') {
          stopWatching();
        }
      } catch (err) {
        callback(err, cachedStatus);
      }
    };
    tick();
    pollTimer = setInterval(tick, ms);
    return stopWatching;
  }

  async function listPending() {
    const token = await getAdminToken();
    if (!token) {
      const err = new Error('Not admin');
      err.code = 'UNAUTHORIZED';
      throw err;
    }
    return apiFetch('/pending.php', {
      method: 'GET',
      headers: { 'X-Admin-Token': token },
    });
  }

  async function decide(deviceId, decision) {
    const token = await getAdminToken();
    if (!token) {
      const err = new Error('Not admin');
      err.code = 'UNAUTHORIZED';
      throw err;
    }
    return apiFetch('/decide.php', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Admin-Token': token,
      },
      body: JSON.stringify({ deviceId, decision }),
    });
  }

  function getCachedStatus() {
    return cachedStatus;
  }

  async function isAdminDevice() {
    const token = await getAdminToken();
    if (!token) return false;
    if (cachedStatus) return !!cachedStatus.isAdmin;
    return true;
  }

  global.DeviceGate = {
    ensureDeviceId,
    ensureRegistered,
    fetchStatus,
    watchStatus,
    stopWatching,
    listPending,
    decide,
    getCachedStatus,
    getAdminToken,
    isAdminDevice,
    apiBase,
  };
})(window);
