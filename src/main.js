'use strict';

/*
 * Muse Multi (Linux) v1.0.0
 * Container desktop multi-akun muse.ai dengan sesi terisolasi per profil,
 * Multi-View Session Pool, sinkronisasi sisa token (Weekly & Additional),
 * badge pesan masuk latar belakang, ruang obrolan grup multi-akun (Muse Space),
 * monitor performa & sesi, avatar kustom, serta pemeriksa update GitHub Releases.
 *
 * Port komunitas dari Muse Multi untuk Android
 * (https://github.com/peraja/muse-multi, MIT License, Copyright (c) 2026 peraja).
 * Bukan aplikasi resmi Meta.
 */

const { app, BrowserWindow, dialog, ipcMain, nativeImage, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { AppStore, THEMES, AVATAR_ICONS } = require('./store');
const { ViewPool } = require('./view-pool');
const { GroupSpaceManager, MAX_GROUP_ATTACHMENTS, MAX_ATTACHMENT_BYTES } = require('./group-space');
const { TelemetryAndUpdater, RELEASES_PAGE_URL } = require('./telemetry-updater');

app.setName('Muse Multi');
app.setPath('userData', path.join(app.getPath('appData'), 'muse-multi'));

let mainWindow = null;
let store = null;
let viewPool = null;
let groupManager = null;
let telemetryUpdater = null;
let stateBroadcastTimer = null;

function sendToShell(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

async function buildShellStatePayload() {
  const profiles = store.loadProfiles();
  const warmAccountIds = viewPool.getWarmAccountIds();
  const cookieAccountIds = await viewPool.getCookieAccountIds(profiles);
  return {
    profiles,
    warmAccountIds,
    cookieAccountIds,
    activeProfileId: viewPool.activeProfileId,
    settings: store.loadSettings(),
    suggestedNextName: store.nextSuggestedName(),
  };
}

function scheduleShellStateBroadcast() {
  if (stateBroadcastTimer) clearTimeout(stateBroadcastTimer);
  stateBroadcastTimer = setTimeout(async () => {
    try {
      const payload = await buildShellStatePayload();
      sendToShell('shell:state-changed', payload);
    } catch (_) {}
  }, 60);
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1260,
    height: 840,
    minWidth: 900,
    minHeight: 600,
    title: 'Muse Multi',
    icon: path.join(__dirname, 'assets', 'icon.png'),
    backgroundColor: '#121018',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.setMenuBarVisibility(false);
  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  mainWindow.on('resize', () => {
    if (viewPool) viewPool.layoutForegroundView();
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
    if (groupManager) {
      groupManager.stopCloudPolling();
      groupManager.cancelDispatch();
    }
    if (viewPool) viewPool.destroyAll();
  });
}

function cropAndResizeAvatar(filePath) {
  const img = nativeImage.createFromPath(filePath);
  if (img.isEmpty()) {
    throw new Error('Gagal membaca file gambar. Pilih PNG, JPG, atau WebP yang valid.');
  }
  const { width, height } = img.getSize();
  const side = Math.min(width, height);
  const cropped =
    width !== height
      ? img.crop({
          x: Math.floor((width - side) / 2),
          y: Math.floor((height - side) / 2),
          width: side,
          height: side,
        })
      : img;
  const resized = side > 192 ? cropped.resize({ width: 192, height: 192, quality: 'better' }) : cropped;
  return resized.toDataURL();
}

function isShellSender(event) {
  return Boolean(
    mainWindow &&
      !mainWindow.isDestroyed() &&
      event.sender &&
      event.sender.id === mainWindow.webContents.id
  );
}

function registerIpc() {
  // Guard: seluruh invoke IPC shell hanya boleh dipanggil oleh mainWindow shell UI
  function handleShell(channel, fn) {
    ipcMain.handle(channel, async (event, ...args) => {
      if (!isShellSender(event)) {
        throw new Error('Akses IPC ditolak.');
      }
      return fn(event, ...args);
    });
  }

  // ---------- Inbound Bridge dari WebContentsView akun muse.ai ----------
  ipcMain.on('muse-bridge:url', (event, url) => viewPool.handleBridgeUrl(event.sender, url));
  ipcMain.on('muse-bridge:usage', (event, jsonPayload, isManual) =>
    viewPool.handleBridgeUsage(event.sender, jsonPayload, isManual)
  );
  ipcMain.on('muse-bridge:sync-failed', (event) => viewPool.handleBridgeSyncFailed(event.sender));
  ipcMain.on('muse-bridge:identity', (event, name) =>
    viewPool.handleBridgeIdentity(event.sender, name)
  );
  ipcMain.on('muse-bridge:session-status', (event, vmState, vmName, expired) =>
    viewPool.handleBridgeSessionStatus(event.sender, vmState, vmName, expired)
  );
  ipcMain.on('muse-bridge:approvals', (event, count) =>
    viewPool.handleBridgeApprovals(event.sender, count)
  );
  ipcMain.on('muse-bridge:scheduled-tasks', (event, tasksJson) =>
    viewPool.handleBridgeScheduledTasks(event.sender, tasksJson)
  );
  ipcMain.on('muse-bridge:incoming-message', (event, preview) =>
    viewPool.handleBridgeIncomingMessage(event.sender, preview)
  );

  // ---------- App Info & Utilities ----------
  handleShell('app:bootstrap', async () => {
    const shellState = await buildShellStatePayload();
    return {
      version: app.getVersion(),
      releasesPageUrl: RELEASES_PAGE_URL,
      userDataDir: store.userDataDir,
      themes: THEMES,
      avatarIcons: AVATAR_ICONS,
      ...shellState,
    };
  });

  handleShell('app:open-external', (_e, url) => {
    if (typeof url === 'string' && /^https:\/\//i.test(url)) {
      shell.openExternal(url);
      return { ok: true };
    }
    return { ok: false };
  });

  handleShell('app:open-userdata', () => {
    fs.mkdirSync(store.userDataDir, { recursive: true });
    shell.openPath(store.userDataDir);
    return { ok: true };
  });

  handleShell('app:show-item', (_e, filePath) => {
    if (typeof filePath === 'string' && fs.existsSync(filePath)) {
      shell.showItemInFolder(filePath);
      return { ok: true };
    }
    return { ok: false };
  });

  // ---------- Profiles & Custom Avatar ----------
  handleShell('profiles:list', async () => buildShellStatePayload());

  handleShell('profiles:create', (_e, input) => {
    const created = store.createProfile(input);
    scheduleShellStateBroadcast();
    return created;
  });

  handleShell('profiles:update', (_e, id, input) => {
    const updated = store.updateProfile(id, input);
    scheduleShellStateBroadcast();
    return updated;
  });

  handleShell('profiles:delete', async (_e, id) => {
    const res = await viewPool.deleteAccountCompletely(id);
    scheduleShellStateBroadcast();
    return res;
  });

  handleShell('profiles:reset-session', async (_e, id) => {
    const res = await viewPool.resetAccountSession(id);
    scheduleShellStateBroadcast();
    return res;
  });

  handleShell('profiles:pick-avatar', async () => {
    if (!mainWindow || mainWindow.isDestroyed()) return { cancelled: true };
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Pilih Foto Avatar Profil',
      properties: ['openFile'],
      filters: [{ name: 'Gambar', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }],
    });
    if (result.canceled || !result.filePaths.length) {
      return { cancelled: true };
    }
    const dataUrl = cropAndResizeAvatar(result.filePaths[0]);
    return { cancelled: false, dataUrl };
  });

  // ---------- Account Workspace & Multi-View Session Pool ----------
  handleShell('account:open', (_e, profileId) => viewPool.openForegroundAccount(profileId));
  handleShell('account:close', () => viewPool.leaveForegroundToShell());
  handleShell('account:nav', (_e, action) => viewPool.navigateActive(action));
  handleShell('account:web-action', (_e, testId) => viewPool.triggerWebAction(null, testId));
  handleShell('account:sync-usage', (_e, profileId) =>
    viewPool.syncAccountUsage(profileId || viewPool.activeProfileId, { allowBackgroundSpinup: true })
  );
  handleShell('account:set-overlay', (_e, isOpen) => viewPool.setToolbarOverlayOpen(isOpen));
  handleShell('account:close-warm', (_e, profileId) => viewPool.closeWarmAccount(profileId));
  handleShell('account:close-all-warm', () => viewPool.closeAllWarmAccounts({ exceptActive: false }));

  // ---------- Telemetry, Settings, & Auto-Updater ----------
  handleShell('telemetry:get', (_e, probeNetwork) =>
    telemetryUpdater.collectSnapshot({ probeNetwork: Boolean(probeNetwork) })
  );

  handleShell('settings:update', (_e, patch) => {
    const next = store.updateSettings(patch);
    scheduleShellStateBroadcast();
    return next;
  });

  handleShell('updater:check', () => telemetryUpdater.checkForUpdate());

  handleShell('updater:download', () =>
    telemetryUpdater.downloadLatestDeb((pct) => {
      sendToShell('updater:progress', { percent: pct });
    })
  );

  // ---------- Group Multi-Account (Muse Space) ----------
  handleShell('group:state', () => groupManager.getSnapshot());
  handleShell('group:update-config', (_e, cfg) => groupManager.updateConfig(cfg));
  handleShell('group:switch-local-room', (_e, roomName) => groupManager.switchLocalRoom(roomName));
  handleShell('group:delete-local-room', (_e, roomName) => groupManager.deleteLocalRoom(roomName));
  handleShell('group:send', (_e, payload) => groupManager.sendUserMessage(payload || {}));
  handleShell('group:resend', (_e, messageId) => groupManager.resendMessage(messageId));
  handleShell('group:delete-message', (_e, messageId) => groupManager.deleteMessage(messageId));
  handleShell('group:clear-history', () => groupManager.clearRoomHistory());
  handleShell('group:cancel-dispatch', () => groupManager.cancelDispatch());
  handleShell('group:agent-curl-prompt', (_e, profileId) =>
    groupManager.buildAgentCurlPrompt(profileId)
  );
  handleShell('group:set-polling', (_e, active) => {
    if (active) groupManager.startCloudPolling();
    else groupManager.stopCloudPolling();
    return { ok: true };
  });

  handleShell('group:pick-attachments', async () => {
    if (!mainWindow || mainWindow.isDestroyed()) return { cancelled: true, files: [] };
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Pilih Lampiran untuk Grup Muse Space (Maks. 3 File, <= 6 MB/file)',
      properties: ['openFile', 'multiSelections'],
    });
    if (result.canceled || !result.filePaths.length) {
      return { cancelled: true, files: [] };
    }
    const files = [];
    const warnings = [];
    for (const fp of result.filePaths) {
      if (files.length >= MAX_GROUP_ATTACHMENTS) {
        warnings.push(`Maksimal ${MAX_GROUP_ATTACHMENTS} lampiran per pesan.`);
        break;
      }
      try {
        const st = fs.statSync(fp);
        if (!st.isFile()) continue;
        if (st.size > MAX_ATTACHMENT_BYTES) {
          warnings.push(`${path.basename(fp)} melebihi batas 6 MB.`);
          continue;
        }
        files.push({
          path: fp,
          fileName: path.basename(fp),
          sizeBytes: st.size,
        });
      } catch (_) {}
    }
    return { cancelled: false, files, warnings };
  });
}

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    store = new AppStore(app.getPath('userData'));

    viewPool = new ViewPool({
      store,
      getMainWindow: () => mainWindow,
      onStateChanged: () => {
        scheduleShellStateBroadcast();
        if (groupManager) groupManager._emitSnapshot();
      },
      onToast: (message, level = 'info') => sendToShell('shell:toast', { message, level }),
      shouldSuppressUnread: (profileId) =>
        groupManager ? groupManager.shouldSuppressUnread(profileId) : false,
    });

    groupManager = new GroupSpaceManager({
      store,
      viewPool,
      onBroadcast: (snap) => sendToShell('group:updated', snap),
    });

    telemetryUpdater = new TelemetryAndUpdater({ store, viewPool });

    registerIpc();
    createWindow();
    viewPool.updateDesktopBadge();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('before-quit', () => {
    if (groupManager) {
      groupManager.stopCloudPolling();
      groupManager.cancelDispatch();
    }
    if (viewPool) viewPool.destroyAll();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
