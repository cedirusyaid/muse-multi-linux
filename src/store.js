'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const THEMES = ['ungu', 'biru', 'hijau', 'oranye', 'merah-muda', 'toska'];
const AVATAR_ICONS = ['initials', 'person', 'headphones', 'work', 'code', 'face', 'bolt'];
const HOME_URL = 'https://muse.ai/';

const DEFAULT_SETTINGS = {
  cardSoundEnabled: true,
  backgroundMonitorEnabled: true,
  desktopNotificationsEnabled: true,
  maxWarmViews: 6,
};

function writeJsonAtomic(filePath, payload) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf8');
  fs.renameSync(tmp, filePath);
}

function readJsonSafe(filePath, fallback) {
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw);
  } catch (_) {
    return fallback;
  }
}

function formatIdDateTime(epochMs) {
  if (!epochMs || !Number.isFinite(epochMs)) return '';
  try {
    return new Date(epochMs).toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch (_) {
    return new Date(epochMs).toISOString().slice(0, 16).replace('T', ' ');
  }
}

function sanitizeQuota(q) {
  if (!q || typeof q !== 'object') return null;
  const weeklyUsedPercent =
    typeof q.weeklyUsedPercent === 'number' && Number.isFinite(q.weeklyUsedPercent)
      ? Math.max(0, Math.min(100, Math.round(q.weeklyUsedPercent)))
      : null;
  const additionalUsedPercent =
    typeof q.additionalUsedPercent === 'number' && Number.isFinite(q.additionalUsedPercent)
      ? Math.max(0, Math.min(100, Math.round(q.additionalUsedPercent)))
      : null;
  const additionalLeftText = typeof q.additionalLeftText === 'string' ? q.additionalLeftText.trim().slice(0, 80) : '';
  if (weeklyUsedPercent === null && additionalUsedPercent === null && !additionalLeftText) {
    return null;
  }
  const syncedAtEpochMs =
    typeof q.syncedAtEpochMs === 'number' && q.syncedAtEpochMs > 0 ? q.syncedAtEpochMs : Date.now();
  return {
    planName: typeof q.planName === 'string' ? q.planName.trim().slice(0, 48) : '',
    weeklyUsedPercent,
    weeklyResetText: typeof q.weeklyResetText === 'string' ? q.weeklyResetText.trim().slice(0, 80) : '',
    additionalUsedPercent,
    additionalLeftText,
    additionalPermanent: Boolean(q.additionalPermanent),
    syncedAtEpochMs,
    syncedAtText:
      typeof q.syncedAtText === 'string' && q.syncedAtText.trim()
        ? q.syncedAtText.trim()
        : formatIdDateTime(syncedAtEpochMs),
  };
}

function normalizeProfile(raw) {
  if (!raw || typeof raw.id !== 'string' || !raw.id.trim()) return null;
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 60) : '';
  if (!name) return null;
  const theme = THEMES.includes(raw.theme) ? raw.theme : THEMES[0];
  const avatarIcon = AVATAR_ICONS.includes(raw.avatarIcon) ? raw.avatarIcon : 'initials';
  const avatarDataUrl =
    typeof raw.avatarDataUrl === 'string' && raw.avatarDataUrl.startsWith('data:image/')
      ? raw.avatarDataUrl
      : null;
  const openCount = Number.isFinite(raw.openCount) ? Math.max(0, Math.floor(raw.openCount)) : 0;
  const totalSessionSeconds = Number.isFinite(raw.totalSessionSeconds)
    ? Math.max(0, Math.floor(raw.totalSessionSeconds))
    : 0;
  const lastOpenedEpochMs = Number.isFinite(raw.lastOpenedEpochMs) ? Math.max(0, raw.lastOpenedEpochMs) : 0;
  const lastOpenedText =
    typeof raw.lastOpenedText === 'string' && raw.lastOpenedText.trim()
      ? raw.lastOpenedText.trim()
      : lastOpenedEpochMs > 0
      ? `Dibuka ${formatIdDateTime(lastOpenedEpochMs)}`
      : 'Belum dibuka';
  const lastMuseUrl =
    typeof raw.lastMuseUrl === 'string' &&
    raw.lastMuseUrl.startsWith('https://') &&
    raw.lastMuseUrl.toLowerCase().includes('muse.ai')
      ? raw.lastMuseUrl.trim()
      : HOME_URL;

  return {
    id: raw.id.trim(),
    name,
    theme,
    avatarIcon,
    avatarDataUrl,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString(),
    openCount,
    totalSessionSeconds,
    lastOpenedEpochMs,
    lastOpenedText,
    lastMuseUrl,
    detectedName: typeof raw.detectedName === 'string' && raw.detectedName.trim() ? raw.detectedName.trim().slice(0, 80) : null,
    vmState: typeof raw.vmState === 'string' && raw.vmState.trim() ? raw.vmState.trim().slice(0, 40) : null,
    vmName: typeof raw.vmName === 'string' && raw.vmName.trim() ? raw.vmName.trim().slice(0, 60) : null,
    sessionExpired: Boolean(raw.sessionExpired),
    unreadCount: Number.isFinite(raw.unreadCount) ? Math.max(0, Math.floor(raw.unreadCount)) : 0,
    lastUnreadPreview:
      typeof raw.lastUnreadPreview === 'string' && raw.lastUnreadPreview.trim()
        ? raw.lastUnreadPreview.trim().slice(0, 160)
        : '',
    pendingApprovalsCount: Number.isFinite(raw.pendingApprovalsCount)
      ? Math.max(0, Math.floor(raw.pendingApprovalsCount))
      : 0,
    scheduledTasks: Array.isArray(raw.scheduledTasks)
      ? raw.scheduledTasks
          .filter((t) => typeof t === 'string' && t.trim())
          .map((t) => t.trim().slice(0, 120))
          .slice(0, 8)
      : [],
    usageQuota: sanitizeQuota(raw.usageQuota),
  };
}

class AppStore {
  constructor(userDataDir) {
    this.userDataDir = userDataDir;
    this.profilesPath = path.join(userDataDir, 'profiles.json');
    this.settingsPath = path.join(userDataDir, 'settings.json');
    this.activityPath = path.join(userDataDir, 'activity.json');
    this.groupSpacePath = path.join(userDataDir, 'group-space.json');
    this._profilesCache = null;
    this._settingsCache = null;
  }

  // ---------- Profiles ----------

  loadProfiles() {
    if (this._profilesCache) return this._profilesCache.map((p) => ({ ...p }));
    const data = readJsonSafe(this.profilesPath, { profiles: [] });
    const list = Array.isArray(data && data.profiles)
      ? data.profiles.map(normalizeProfile).filter(Boolean)
      : [];
    this._profilesCache = list;
    return list.map((p) => ({ ...p }));
  }

  saveProfiles(profiles) {
    const clean = profiles.map(normalizeProfile).filter(Boolean);
    this._profilesCache = clean;
    writeJsonAtomic(this.profilesPath, { profiles: clean });
    return clean.map((p) => ({ ...p }));
  }

  getProfile(id) {
    const list = this.loadProfiles();
    return list.find((p) => p.id === id) || null;
  }

  sanitizeProfileInput(input, existing = null) {
    const rawName = input && input.name != null ? String(input.name) : existing ? existing.name : '';
    const name = rawName.trim().slice(0, 60);
    if (!name) throw new Error('Nama profil tidak boleh kosong.');
    const theme = THEMES.includes(input && input.theme)
      ? input.theme
      : existing
      ? existing.theme
      : THEMES[0];
    const avatarIcon = AVATAR_ICONS.includes(input && input.avatarIcon)
      ? input.avatarIcon
      : existing
      ? existing.avatarIcon
      : 'initials';
    let avatarDataUrl = existing ? existing.avatarDataUrl : null;
    if (input && Object.prototype.hasOwnProperty.call(input, 'avatarDataUrl')) {
      if (!input.avatarDataUrl) {
        avatarDataUrl = null;
      } else if (typeof input.avatarDataUrl === 'string' && input.avatarDataUrl.startsWith('data:image/')) {
        avatarDataUrl = input.avatarDataUrl;
      }
    }
    return { name, theme, avatarIcon, avatarDataUrl };
  }

  nextSuggestedName() {
    const profiles = this.loadProfiles();
    const existing = new Set(profiles.map((p) => p.name.trim().toLowerCase()));
    let idx = 1;
    while (existing.has(`muse ${idx}`)) idx += 1;
    return `Muse ${idx}`;
  }

  createProfile(input) {
    const profiles = this.loadProfiles();
    const { name, theme, avatarIcon, avatarDataUrl } = this.sanitizeProfileInput({
      theme: THEMES[profiles.length % THEMES.length],
      ...input,
    });
    const created = normalizeProfile({
      id: crypto.randomUUID(),
      name,
      theme,
      avatarIcon,
      avatarDataUrl,
      createdAt: new Date().toISOString(),
    });
    profiles.push(created);
    this.saveProfiles(profiles);
    return { ...created };
  }

  updateProfile(id, input) {
    const profiles = this.loadProfiles();
    const idx = profiles.findIndex((p) => p.id === id);
    if (idx === -1) throw new Error('Profil tidak ditemukan.');
    const clean = this.sanitizeProfileInput(input, profiles[idx]);
    profiles[idx] = normalizeProfile({
      ...profiles[idx],
      ...clean,
    });
    this.saveProfiles(profiles);
    return { ...profiles[idx] };
  }

  patchProfile(id, patchFn) {
    const profiles = this.loadProfiles();
    const idx = profiles.findIndex((p) => p.id === id);
    if (idx === -1) return null;
    const updated = normalizeProfile({
      ...profiles[idx],
      ...patchFn(profiles[idx]),
      id: profiles[idx].id,
    });
    if (!updated) return null;
    profiles[idx] = updated;
    this.saveProfiles(profiles);
    return { ...updated };
  }

  deleteProfile(id) {
    const profiles = this.loadProfiles();
    const next = profiles.filter((p) => p.id !== id);
    if (next.length === profiles.length) throw new Error('Profil tidak ditemukan.');
    this.saveProfiles(next);
    return { deleted: id };
  }

  recordAccountOpened(id) {
    const now = Date.now();
    this.recordDailyOpen();
    return this.patchProfile(id, (p) => ({
      openCount: (p.openCount || 0) + 1,
      lastOpenedEpochMs: now,
      lastOpenedText: `Dibuka ${formatIdDateTime(now)}`,
      unreadCount: 0,
      lastUnreadPreview: '',
    }));
  }

  addSessionDuration(id, deltaSeconds) {
    if (!Number.isFinite(deltaSeconds) || deltaSeconds <= 0) return null;
    return this.patchProfile(id, (p) => ({
      totalSessionSeconds: (p.totalSessionSeconds || 0) + Math.round(deltaSeconds),
    }));
  }

  saveLastMuseUrl(id, rawUrl) {
    if (typeof rawUrl !== 'string') return null;
    const url = rawUrl.trim();
    if (!url.startsWith('https://')) return null;
    try {
      const parsed = new URL(url);
      if (parsed.hostname !== 'muse.ai' && !parsed.hostname.endsWith('.muse.ai')) return null;
      const lowerPath = parsed.pathname.toLowerCase();
      if (
        lowerPath.includes('/login') ||
        lowerPath.includes('/signin') ||
        lowerPath.includes('/auth') ||
        lowerPath.includes('/oauth') ||
        lowerPath.includes('/logout')
      ) {
        return null;
      }
      return this.patchProfile(id, () => ({ lastMuseUrl: url }));
    } catch (_) {
      return null;
    }
  }

  resetProfileSessionState(id) {
    return this.patchProfile(id, () => ({
      lastMuseUrl: HOME_URL,
      detectedName: null,
      vmState: null,
      vmName: null,
      sessionExpired: false,
      unreadCount: 0,
      lastUnreadPreview: '',
      pendingApprovalsCount: 0,
      scheduledTasks: [],
      usageQuota: null,
    }));
  }

  // ---------- Settings ----------

  loadSettings() {
    if (this._settingsCache) return { ...this._settingsCache };
    const raw = readJsonSafe(this.settingsPath, {});
    const merged = {
      cardSoundEnabled:
        typeof raw.cardSoundEnabled === 'boolean' ? raw.cardSoundEnabled : DEFAULT_SETTINGS.cardSoundEnabled,
      backgroundMonitorEnabled:
        typeof raw.backgroundMonitorEnabled === 'boolean'
          ? raw.backgroundMonitorEnabled
          : DEFAULT_SETTINGS.backgroundMonitorEnabled,
      desktopNotificationsEnabled:
        typeof raw.desktopNotificationsEnabled === 'boolean'
          ? raw.desktopNotificationsEnabled
          : DEFAULT_SETTINGS.desktopNotificationsEnabled,
      maxWarmViews:
        typeof raw.maxWarmViews === 'number' && Number.isFinite(raw.maxWarmViews)
          ? Math.max(2, Math.min(10, Math.round(raw.maxWarmViews)))
          : DEFAULT_SETTINGS.maxWarmViews,
    };
    this._settingsCache = merged;
    return { ...merged };
  }

  updateSettings(patch) {
    const current = this.loadSettings();
    const next = {
      cardSoundEnabled:
        patch && typeof patch.cardSoundEnabled === 'boolean'
          ? patch.cardSoundEnabled
          : current.cardSoundEnabled,
      backgroundMonitorEnabled:
        patch && typeof patch.backgroundMonitorEnabled === 'boolean'
          ? patch.backgroundMonitorEnabled
          : current.backgroundMonitorEnabled,
      desktopNotificationsEnabled:
        patch && typeof patch.desktopNotificationsEnabled === 'boolean'
          ? patch.desktopNotificationsEnabled
          : current.desktopNotificationsEnabled,
      maxWarmViews:
        patch && typeof patch.maxWarmViews === 'number' && Number.isFinite(patch.maxWarmViews)
          ? Math.max(2, Math.min(10, Math.round(patch.maxWarmViews)))
          : current.maxWarmViews,
    };
    this._settingsCache = next;
    writeJsonAtomic(this.settingsPath, next);
    return { ...next };
  }

  // ---------- Daily Activity (7/14 Days) ----------

  _dayKey(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  recordDailyOpen() {
    const raw = readJsonSafe(this.activityPath, {});
    const todayKey = this._dayKey(new Date());
    raw[todayKey] = (Number(raw[todayKey]) || 0) + 1;

    const validKeys = new Set();
    const cursor = new Date();
    cursor.setDate(cursor.getDate() - 13);
    for (let i = 0; i < 14; i += 1) {
      validKeys.add(this._dayKey(cursor));
      cursor.setDate(cursor.getDate() + 1);
    }

    const trimmed = {};
    for (const [k, v] of Object.entries(raw)) {
      if (validKeys.has(k) && Number.isFinite(Number(v))) {
        trimmed[k] = Number(v);
      }
    }
    writeJsonAtomic(this.activityPath, trimmed);
  }

  loadRecentDailyActivity(days = 7) {
    const raw = readJsonSafe(this.activityPath, {});
    const dayNames = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
    const cursor = new Date();
    cursor.setDate(cursor.getDate() - (days - 1));
    const points = [];
    for (let i = 0; i < days; i += 1) {
      const key = this._dayKey(cursor);
      points.push({
        dateKey: key,
        dayLabel: dayNames[cursor.getDay()],
        count: Number(raw[key]) || 0,
      });
      cursor.setDate(cursor.getDate() + 1);
    }
    return points;
  }

  // ---------- Group Space Persistence ----------

  loadGroupSpaceData() {
    const fallback = {
      config: {
        mode: 'local', // 'local' | 'cloud'
        baseUrl: '',
        roomName: 'main',
        token: '',
        displayName: 'Anda',
      },
      localRooms: {
        main: [],
      },
      nextLocalId: 1,
    };
    const data = readJsonSafe(this.groupSpacePath, fallback);
    if (!data || typeof data !== 'object') return fallback;
    const cfg = data.config && typeof data.config === 'object' ? data.config : {};
    const mode = cfg.mode === 'cloud' ? 'cloud' : 'local';
    const roomName =
      String(cfg.roomName || 'main')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'main';
    const localRooms =
      data.localRooms && typeof data.localRooms === 'object' && !Array.isArray(data.localRooms)
        ? data.localRooms
        : { main: [] };
    if (!Array.isArray(localRooms[roomName])) {
      localRooms[roomName] = [];
    }
    return {
      config: {
        mode,
        baseUrl: String(cfg.baseUrl || '').trim().replace(/\/+$/, ''),
        roomName,
        token: String(cfg.token || '').trim(),
        displayName: String(cfg.displayName || 'Anda').trim().slice(0, 40) || 'Anda',
      },
      localRooms,
      nextLocalId: Number.isFinite(data.nextLocalId) && data.nextLocalId > 0 ? data.nextLocalId : 1,
    };
  }

  saveGroupSpaceData(data) {
    writeJsonAtomic(this.groupSpacePath, data);
  }
}

module.exports = {
  AppStore,
  THEMES,
  AVATAR_ICONS,
  HOME_URL,
  formatIdDateTime,
  sanitizeQuota,
};
