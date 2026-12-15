'use strict';

const {
  app,
  BrowserWindow,
  WebContentsView,
  Notification,
  session,
  shell,
} = require('electron');
const fs = require('fs');
const path = require('path');
const { HOME_URL, sanitizeQuota } = require('./store');
const { USAGE_OBSERVER_SCRIPT } = require('./observer-scripts');

const TOOLBAR_HEIGHT = 54;
const BG_VIEW_WIDTH = 1100;
const BG_VIEW_HEIGHT = 760;

const ALLOWED_HOST_SUFFIXES = [
  'muse.ai',
  'meta.ai',
  'meta.com',
  'facebook.com',
  'instagram.com',
  'accounts.google.com',
  'appleid.apple.com',
  'login.microsoftonline.com',
  'login.live.com',
];

function partitionFor(profileId) {
  return `persist:muse-multi-${profileId}`;
}

function isAllowedUrl(urlString) {
  try {
    const url = new URL(urlString);
    if (url.protocol === 'about:') return true;
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
    return ALLOWED_HOST_SUFFIXES.some(
      (suffix) => url.hostname === suffix || url.hostname.endsWith('.' + suffix)
    );
  } catch (_) {
    return false;
  }
}

function isMuseHost(urlString) {
  try {
    const url = new URL(urlString);
    return url.hostname === 'muse.ai' || url.hostname.endsWith('.muse.ai');
  } catch (_) {
    return false;
  }
}

class ViewPool {
  constructor({ store, getMainWindow, onStateChanged, onToast, shouldSuppressUnread }) {
    this.store = store;
    this.getMainWindow = getMainWindow;
    this.onStateChanged = onStateChanged || (() => {});
    this.onToast = onToast || (() => {});
    this.shouldSuppressUnread = shouldSuppressUnread || (() => false);

    // Map<profileId, { view: WebContentsView, childWindows: Set<BrowserWindow>, startedAtMs: number, lastActiveMs: number, inBackground: boolean }>
    this.entries = new Map();
    this.activeProfileId = null;
    this.overlayTemporarilyHidden = false;
    this.protectedIds = new Set();
    this.bgHostWindow = null;
    this._configuredSessions = new WeakSet();
  }

  _ensureBgHost() {
    if (this.bgHostWindow && !this.bgHostWindow.isDestroyed()) {
      return this.bgHostWindow;
    }
    this.bgHostWindow = new BrowserWindow({
      show: false,
      width: BG_VIEW_WIDTH,
      height: BG_VIEW_HEIGHT,
      skipTaskbar: true,
      title: 'Muse Multi Background Host',
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        backgroundThrottling: false,
      },
    });
    this.bgHostWindow.loadURL('about:blank').catch(() => {});
    return this.bgHostWindow;
  }

  getWarmAccountIds() {
    const ids = [];
    for (const [id, entry] of this.entries.entries()) {
      if (entry.view && !entry.view.webContents.isDestroyed()) {
        ids.push(id);
      }
    }
    return ids;
  }

  async getCookieAccountIds(profiles = null) {
    const list = profiles || this.store.loadProfiles();
    const withCookies = [];
    for (const p of list) {
      try {
        const ses = session.fromPartition(partitionFor(p.id));
        const cookies = await ses.cookies.get({});
        const hasLoginCookie = cookies.some(
          (c) =>
            c &&
            c.domain &&
            (c.domain.includes('muse.ai') || c.domain.includes('meta.ai') || c.domain.includes('meta.com'))
        );
        if (hasLoginCookie) withCookies.push(p.id);
      } catch (_) {}
    }
    return withCookies;
  }

  setProtected(profileId, isProtected) {
    if (isProtected) this.protectedIds.add(profileId);
    else this.protectedIds.delete(profileId);
  }

  findProfileIdByWebContents(wc) {
    if (!wc || wc.isDestroyed()) return null;
    if (!isMuseHost(wc.getURL() || '')) return null;
    const targetId = wc.id;
    for (const [profileId, entry] of this.entries.entries()) {
      if (entry.view && !entry.view.webContents.isDestroyed() && entry.view.webContents.id === targetId) {
        return profileId;
      }
    }
    return null;
  }

  _configureSession(ses, profileId) {
    if (this._configuredSessions.has(ses)) return;
    this._configuredSessions.add(ses);

    const ua = ses
      .getUserAgent()
      .replace(/\sElectron\/[\d.]+/i, '')
      .replace(/\smuse-multi\/[\d.]+/i, '')
      .replace(/\sMuseMulti\/[\d.]+/i, '')
      .replace(/\sMuse Multi\/[\d.]+/i, '');
    ses.setUserAgent(ua);

    ses.setPermissionRequestHandler((webContents, permission, callback, details) => {
      const url = (details && details.requestingUrl) || (webContents && webContents.getURL()) || '';
      callback(isMuseHost(url) && (permission === 'media' || permission === 'notifications'));
    });

    ses.on('will-download', (_event, item) => {
      try {
        const downloadsDir = app.getPath('downloads');
        const rawName = path.basename(item.getFilename() || `muse_file_${Date.now()}`);
        const safeName = rawName.replace(/[\\/:*?"<>|]+/g, '_');
        let targetPath = path.join(downloadsDir, safeName);
        let suffix = 1;
        while (fs.existsSync(targetPath)) {
          const ext = path.extname(safeName);
          const stem = ext ? safeName.slice(0, -ext.length) : safeName;
          targetPath = path.join(downloadsDir, `${stem}_${suffix}${ext}`);
          suffix += 1;
        }
        item.setSavePath(targetPath);
        item.once('done', (_e, state) => {
          const profile = this.store.getProfile(profileId);
          const label = profile ? profile.name : 'Muse';
          if (state === 'completed') {
            this.onToast(`Unduhan ${label} tersimpan: ${path.basename(targetPath)}`, 'success');
          } else if (state !== 'cancelled') {
            this.onToast(`Gagal mengunduh file dari ${label}`, 'error');
          }
        });
      } catch (_) {}
    });
  }

  _attachGuards(wc, ses, entry) {
    wc.setWindowOpenHandler(({ url }) => {
      if (isAllowedUrl(url)) {
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            width: 520,
            height: 720,
            autoHideMenuBar: true,
            webPreferences: {
              session: ses,
              contextIsolation: true,
              nodeIntegration: false,
              sandbox: true,
            },
          },
        };
      }
      if (/^https?:\/\//i.test(url) || /^mailto:/i.test(url)) {
        shell.openExternal(url);
      }
      return { action: 'deny' };
    });

    wc.on('did-create-window', (childWindow) => {
      entry.childWindows.add(childWindow);
      this._attachGuards(childWindow.webContents, ses, entry);
      childWindow.on('closed', () => {
        entry.childWindows.delete(childWindow);
      });
    });

    wc.on('will-navigate', (event, url) => {
      if (!isAllowedUrl(url)) {
        event.preventDefault();
        if (/^https?:\/\//i.test(url)) shell.openExternal(url);
      }
    });
  }

  _closeChildWindows(entry) {
    if (!entry || !entry.childWindows) return;
    for (const win of [...entry.childWindows]) {
      if (!win.isDestroyed()) win.close();
    }
    entry.childWindows.clear();
  }

  _evictOldestIfNeeded(exceptId) {
    const { maxWarmViews } = this.store.loadSettings();
    while (this.entries.size >= maxWarmViews) {
      let oldestId = null;
      let oldestTime = Infinity;
      for (const [id, entry] of this.entries.entries()) {
        if (id === exceptId || id === this.activeProfileId || this.protectedIds.has(id)) continue;
        if (entry.lastActiveMs < oldestTime) {
          oldestTime = entry.lastActiveMs;
          oldestId = id;
        }
      }
      if (!oldestId) break;
      this.closeWarmAccount(oldestId, { silent: true });
    }
  }

  _injectObserverIfMuse(wc) {
    if (!wc || wc.isDestroyed()) return;
    const url = wc.getURL() || '';
    if (!isMuseHost(url)) return;
    wc.executeJavaScript(USAGE_OBSERVER_SCRIPT, true).catch(() => {});
  }

  _setBackgroundFlag(entry, inBackground) {
    if (!entry || !entry.view || entry.view.webContents.isDestroyed()) return;
    entry.inBackground = inBackground;
    entry.view.webContents
      .executeJavaScript(
        `window.__museSetBackground && window.__museSetBackground(${Boolean(inBackground)});`,
        true
      )
      .catch(() => {});
  }

  _moveToBackgroundHost(profileId) {
    const entry = this.entries.get(profileId);
    if (!entry || !entry.view || entry.view.webContents.isDestroyed()) return;
    this._closeChildWindows(entry);
    const mainWin = this.getMainWindow();
    if (mainWin && !mainWin.isDestroyed()) {
      try {
        mainWin.contentView.removeChildView(entry.view);
      } catch (_) {}
    }
    const bgHost = this._ensureBgHost();
    try {
      bgHost.contentView.addChildView(entry.view);
      entry.view.setBounds({ x: 0, y: 0, width: BG_VIEW_WIDTH, height: BG_VIEW_HEIGHT });
      entry.view.setVisible(true);
    } catch (_) {}
    this._setBackgroundFlag(entry, true);
  }

  ensureAccountView(profileId, { forBackground = false } = {}) {
    const profile = this.store.getProfile(profileId);
    if (!profile) throw new Error('Profil tidak ditemukan.');

    let entry = this.entries.get(profileId);
    if (entry && entry.view && !entry.view.webContents.isDestroyed()) {
      entry.lastActiveMs = Date.now();
      const wc = entry.view.webContents;
      const curUrl = wc.getURL();
      if (!curUrl || curUrl === 'about:blank') {
        wc.loadURL(profile.lastMuseUrl || HOME_URL).catch(() => {});
      }
      return entry;
    }

    this._evictOldestIfNeeded(profileId);

    const ses = session.fromPartition(partitionFor(profile.id));
    this._configureSession(ses, profile.id);

    const view = new WebContentsView({
      webPreferences: {
        session: ses,
        preload: path.join(__dirname, 'account-preload.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        backgroundThrottling: false,
      },
    });

    entry = {
      view,
      childWindows: new Set(),
      startedAtMs: Date.now(),
      lastActiveMs: Date.now(),
      inBackground: Boolean(forBackground),
    };
    this.entries.set(profile.id, entry);

    const wc = view.webContents;
    this._attachGuards(wc, ses, entry);

    const notifyNav = () => {
      if (this.activeProfileId === profile.id) this.sendNavState();
    };

    wc.on('did-start-loading', notifyNav);
    wc.on('did-stop-loading', () => {
      this._injectObserverIfMuse(wc);
      if (entry.inBackground) {
        this._setBackgroundFlag(entry, true);
      }
      notifyNav();
    });
    wc.on('did-navigate', (_e, url) => {
      this.store.saveLastMuseUrl(profile.id, url);
      this._injectObserverIfMuse(wc);
      notifyNav();
    });
    wc.on('did-navigate-in-page', (_e, url) => {
      this.store.saveLastMuseUrl(profile.id, url);
      notifyNav();
    });
    wc.on('page-title-updated', notifyNav);
    wc.on('render-process-gone', () => {
      this.closeWarmAccount(profile.id, { silent: true });
      this.onStateChanged();
    });

    if (forBackground) {
      const bgHost = this._ensureBgHost();
      bgHost.contentView.addChildView(view);
      view.setBounds({ x: 0, y: 0, width: BG_VIEW_WIDTH, height: BG_VIEW_HEIGHT });
    }

    wc.loadURL(profile.lastMuseUrl || HOME_URL).catch(() => {});
    this.onStateChanged();
    return entry;
  }

  openForegroundAccount(profileId) {
    const mainWin = this.getMainWindow();
    if (!mainWin || mainWin.isDestroyed()) throw new Error('Jendela utama belum siap.');

    if (this.activeProfileId === profileId) {
      this.setToolbarOverlayOpen(false);
      this.layoutForegroundView();
      return { profileId };
    }

    if (this.activeProfileId && this.activeProfileId !== profileId) {
      this._recordElapsedFor(this.activeProfileId);
      this._moveToBackgroundHost(this.activeProfileId);
    }

    const entry = this.ensureAccountView(profileId, { forBackground: false });
    entry.startedAtMs = Date.now();
    entry.lastActiveMs = Date.now();
    this.overlayTemporarilyHidden = false;

    if (this.bgHostWindow && !this.bgHostWindow.isDestroyed()) {
      try {
        this.bgHostWindow.contentView.removeChildView(entry.view);
      } catch (_) {}
    }

    mainWin.contentView.addChildView(entry.view);
    this.activeProfileId = profileId;
    entry.view.setVisible(true);
    this.layoutForegroundView();
    this._setBackgroundFlag(entry, false);

    entry.view.webContents
      .executeJavaScript(
        'window.__museResetUnreadBaseline && window.__museResetUnreadBaseline(); window.__museSyncUsageNow && window.__museSyncUsageNow(false);',
        true
      )
      .catch(() => {});

    this.store.recordAccountOpened(profileId);
    this.updateDesktopBadge();
    this.sendNavState();
    this.onStateChanged();
    return { profileId };
  }

  leaveForegroundToShell() {
    if (this.activeProfileId) {
      const prevId = this.activeProfileId;
      this._recordElapsedFor(prevId);
      this.activeProfileId = null;
      this.overlayTemporarilyHidden = false;
      this._moveToBackgroundHost(prevId);
      this.sendNavState();
      this.onStateChanged();
    }
    return { closed: true };
  }

  setToolbarOverlayOpen(isOpen) {
    this.overlayTemporarilyHidden = Boolean(isOpen);
    if (!this.activeProfileId) return { ok: true };
    const entry = this.entries.get(this.activeProfileId);
    if (entry && entry.view && !entry.view.webContents.isDestroyed()) {
      entry.view.setVisible(!this.overlayTemporarilyHidden);
    }
    return { ok: true };
  }

  layoutForegroundView() {
    const mainWin = this.getMainWindow();
    if (!mainWin || mainWin.isDestroyed() || !this.activeProfileId) return;
    const entry = this.entries.get(this.activeProfileId);
    if (!entry || !entry.view || entry.view.webContents.isDestroyed()) return;
    const [width, height] = mainWin.getContentSize();
    entry.view.setBounds({
      x: 0,
      y: TOOLBAR_HEIGHT,
      width,
      height: Math.max(0, height - TOOLBAR_HEIGHT),
    });
  }

  sendNavState() {
    const mainWin = this.getMainWindow();
    if (!mainWin || mainWin.isDestroyed()) return;
    const entry = this.activeProfileId ? this.entries.get(this.activeProfileId) : null;
    const wc = entry && entry.view && !entry.view.webContents.isDestroyed() ? entry.view.webContents : null;
    mainWin.webContents.send('account:nav-state', {
      profileId: this.activeProfileId,
      canGoBack: wc ? wc.canGoBack() : false,
      canGoForward: wc ? wc.canGoForward() : false,
      loading: wc ? wc.isLoading() : false,
      url: wc ? wc.getURL() : '',
    });
  }

  navigateActive(action) {
    const entry = this.activeProfileId ? this.entries.get(this.activeProfileId) : null;
    const wc = entry && entry.view && !entry.view.webContents.isDestroyed() ? entry.view.webContents : null;
    if (!wc) return { ok: false };
    if (action === 'back' && wc.canGoBack()) wc.goBack();
    else if (action === 'forward' && wc.canGoForward()) wc.goForward();
    else if (action === 'reload') wc.reload();
    else if (action === 'home-page') wc.loadURL(HOME_URL);
    this.sendNavState();
    return { ok: true };
  }

  triggerWebAction(profileId, testId) {
    const targetId = profileId || this.activeProfileId;
    if (!targetId || !testId) return { ok: false };
    const entry = this.entries.get(targetId);
    if (!entry || !entry.view || entry.view.webContents.isDestroyed()) return { ok: false };
    const safeTestId = JSON.stringify(String(testId));
    entry.view.webContents
      .executeJavaScript(
        `(function(){var el=document.querySelector('[data-testid='+${safeTestId}+']');if(el){el.click();return true;}return false;})();`,
        true
      )
      .catch(() => {});
    return { ok: true };
  }

  async syncAccountUsage(profileId, { allowBackgroundSpinup = true } = {}) {
    let entry = this.entries.get(profileId);
    if ((!entry || !entry.view || entry.view.webContents.isDestroyed()) && allowBackgroundSpinup) {
      entry = this.ensureAccountView(profileId, {
        forBackground: this.activeProfileId !== profileId,
      });
      await new Promise((r) => setTimeout(r, 2200));
    }
    if (!entry || !entry.view || entry.view.webContents.isDestroyed()) {
      return { ok: false, reason: 'not_warm' };
    }
    const wc = entry.view.webContents;
    try {
      await wc.executeJavaScript(USAGE_OBSERVER_SCRIPT, true);
      const ok = await wc.executeJavaScript(
        'window.__museSyncUsageNow ? window.__museSyncUsageNow(true) : false',
        true
      );
      return { ok: Boolean(ok) };
    } catch (_) {
      return { ok: false };
    }
  }

  _recordElapsedFor(profileId) {
    const entry = this.entries.get(profileId);
    if (!entry || !entry.startedAtMs) return;
    const elapsedSec = Math.max(0, Math.round((Date.now() - entry.startedAtMs) / 1000));
    entry.startedAtMs = Date.now();
    if (elapsedSec > 0) {
      this.store.addSessionDuration(profileId, elapsedSec);
    }
  }

  closeWarmAccount(profileId, { silent = false } = {}) {
    const entry = this.entries.get(profileId);
    if (!entry) return { closed: false };

    if (this.activeProfileId === profileId) {
      this._recordElapsedFor(profileId);
      this.activeProfileId = null;
      this.overlayTemporarilyHidden = false;
    }

    this._closeChildWindows(entry);
    this.entries.delete(profileId);

    const mainWin = this.getMainWindow();
    if (mainWin && !mainWin.isDestroyed()) {
      try {
        mainWin.contentView.removeChildView(entry.view);
      } catch (_) {}
    }
    if (this.bgHostWindow && !this.bgHostWindow.isDestroyed()) {
      try {
        this.bgHostWindow.contentView.removeChildView(entry.view);
      } catch (_) {}
    }
    if (entry.view && !entry.view.webContents.isDestroyed()) {
      try {
        entry.view.webContents.close();
      } catch (_) {}
    }

    if (!silent) {
      this.sendNavState();
      this.onStateChanged();
    }
    return { closed: true };
  }

  closeAllWarmAccounts({ exceptActive = false } = {}) {
    let count = 0;
    for (const id of [...this.entries.keys()]) {
      if (exceptActive && id === this.activeProfileId) continue;
      if (this.protectedIds.has(id)) continue;
      this.closeWarmAccount(id, { silent: true });
      count += 1;
    }
    this.sendNavState();
    this.onStateChanged();
    return { closedCount: count };
  }

  async resetAccountSession(profileId) {
    this.closeWarmAccount(profileId, { silent: true });
    const ses = session.fromPartition(partitionFor(profileId));
    await ses.clearStorageData();
    await ses.clearCache();
    this.store.resetProfileSessionState(profileId);
    this.updateDesktopBadge();
    this.sendNavState();
    this.onStateChanged();
    return { reset: profileId };
  }

  async deleteAccountCompletely(profileId) {
    this.closeWarmAccount(profileId, { silent: true });
    const ses = session.fromPartition(partitionFor(profileId));
    await ses.clearStorageData();
    await ses.clearCache();
    this.store.deleteProfile(profileId);
    this.updateDesktopBadge();
    this.sendNavState();
    this.onStateChanged();
    return { deleted: profileId };
  }

  updateDesktopBadge() {
    try {
      const totalUnread = this.store
        .loadProfiles()
        .reduce((acc, p) => acc + (Number(p.unreadCount) || 0), 0);
      if (typeof app.setBadgeCount === 'function') {
        app.setBadgeCount(totalUnread);
      }
    } catch (_) {}
  }

  // ---------- Inbound Bridge Event Handlers ----------

  handleBridgeUrl(wc, url) {
    const profileId = this.findProfileIdByWebContents(wc);
    if (!profileId) return;
    this.store.saveLastMuseUrl(profileId, url);
  }

  handleBridgeUsage(wc, jsonPayload, isManual) {
    const profileId = this.findProfileIdByWebContents(wc);
    if (!profileId) return;
    try {
      const parsed = JSON.parse(jsonPayload);
      const quota = sanitizeQuota({
        ...parsed,
        syncedAtEpochMs: Date.now(),
      });
      if (!quota) return;
      const updated = this.store.patchProfile(profileId, () => ({
        usageQuota: quota,
        sessionExpired: false,
      }));
      if (updated) {
        if (isManual) {
          this.onToast(`Kuota ${updated.name} berhasil disinkronkan`, 'success');
        }
        this.onStateChanged();
      }
    } catch (_) {}
  }

  handleBridgeSyncFailed(wc) {
    const profileId = this.findProfileIdByWebContents(wc);
    if (!profileId) return;
    const profile = this.store.getProfile(profileId);
    this.onToast(
      `Kuota ${profile ? profile.name : 'akun'} belum terbaca. Pastikan sudah login di muse.ai.`,
      'warn'
    );
  }

  handleBridgeIdentity(wc, name) {
    const profileId = this.findProfileIdByWebContents(wc);
    if (!profileId || !name || !name.trim()) return;
    this.store.patchProfile(profileId, () => ({ detectedName: name.trim() }));
    this.onStateChanged();
  }

  handleBridgeSessionStatus(wc, vmState, vmName, expired) {
    const profileId = this.findProfileIdByWebContents(wc);
    if (!profileId) return;
    this.store.patchProfile(profileId, (prev) => ({
      vmState: vmState ? vmState.trim() : prev.vmState,
      vmName: vmName ? vmName.trim() : prev.vmName,
      sessionExpired: Boolean(expired),
    }));
    this.onStateChanged();
  }

  handleBridgeApprovals(wc, count) {
    const profileId = this.findProfileIdByWebContents(wc);
    if (!profileId) return;
    this.store.patchProfile(profileId, () => ({
      pendingApprovalsCount: Math.max(0, Number(count) || 0),
    }));
    this.onStateChanged();
  }

  handleBridgeScheduledTasks(wc, tasksJson) {
    const profileId = this.findProfileIdByWebContents(wc);
    if (!profileId) return;
    try {
      const list = JSON.parse(tasksJson);
      if (!Array.isArray(list)) return;
      this.store.patchProfile(profileId, () => ({ scheduledTasks: list }));
      this.onStateChanged();
    } catch (_) {}
  }

  handleBridgeIncomingMessage(wc, preview) {
    const profileId = this.findProfileIdByWebContents(wc);
    if (!profileId) return;
    if (this.activeProfileId === profileId) return;
    if (this.shouldSuppressUnread(profileId)) return;

    const settings = this.store.loadSettings();
    if (!settings.backgroundMonitorEnabled) return;

    const cleanPreview = String(preview || 'Pesan baru dari Muse').trim().slice(0, 160);
    const updated = this.store.patchProfile(profileId, (prev) => ({
      unreadCount: (prev.unreadCount || 0) + 1,
      lastUnreadPreview: cleanPreview,
    }));
    if (!updated) return;

    this.updateDesktopBadge();
    this.onStateChanged();

    if (settings.desktopNotificationsEnabled && Notification.isSupported()) {
      try {
        const notif = new Notification({
          title: `Muse Multi • ${updated.name}`,
          body: cleanPreview || 'Balasan baru telah selesai di latar belakang.',
          silent: false,
        });
        notif.on('click', () => {
          const mainWin = this.getMainWindow();
          if (mainWin && !mainWin.isDestroyed()) {
            if (mainWin.isMinimized()) mainWin.restore();
            mainWin.focus();
            this.openForegroundAccount(profileId);
            mainWin.webContents.send('shell:account-activated', { profileId });
          }
        });
        notif.show();
      } catch (_) {}
    }
  }

  destroyAll() {
    for (const id of [...this.entries.keys()]) {
      this.closeWarmAccount(id, { silent: true });
    }
    if (this.bgHostWindow && !this.bgHostWindow.isDestroyed()) {
      try {
        this.bgHostWindow.destroy();
      } catch (_) {}
    }
    this.bgHostWindow = null;
  }
}

module.exports = {
  ViewPool,
  TOOLBAR_HEIGHT,
  partitionFor,
  isAllowedUrl,
};
