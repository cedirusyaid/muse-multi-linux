'use strict';

/*
 * Muse Multi (Linux) — MVP
 * Container desktop multi-akun muse.ai dengan sesi terisolasi per profil.
 *
 * Port komunitas/tidak resmi, terinspirasi Muse Multi untuk Android
 * (https://github.com/peraja/muse-multi, MIT License, Copyright (c) 2026 peraja).
 * Bukan aplikasi resmi Meta. Kode port ini ditulis dari nol untuk Electron.
 */

const { app, BrowserWindow, WebContentsView, ipcMain, session, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const HOME_URL = 'https://muse.ai/';
const TOOLBAR_HEIGHT = 52;

// Domain yang boleh dimuat di dalam view akun: muse.ai sendiri plus
// domain autentikasi yang lazim dipakai alur login (Meta/Google/Apple/Microsoft).
// Di luar itu, tautan dibuka di browser sistem.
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

const THEMES = ['ungu', 'biru', 'hijau', 'oranye', 'merah-muda', 'toska'];

app.setName('Muse Multi');
// Data pengguna di ~/.config/muse-multi (bukan "Muse Multi").
app.setPath('userData', path.join(app.getPath('appData'), 'muse-multi'));

let mainWindow = null;
let accountView = null;
let activeProfileId = null;
// Jendela anak (popup login) milik view akun yang sedang aktif. Dilacak agar
// bisa ditutup saat view dihancurkan / profil diganti / profil dihapus,
// supaya tidak ada jendela yatim yang masih memakai sesi profil lama.
const childWindows = new Set();

// ---------------------------------------------------------------------------
// Penyimpanan profil
// ---------------------------------------------------------------------------

function profilesFile() {
  return path.join(app.getPath('userData'), 'profiles.json');
}

function loadProfiles() {
  try {
    const raw = fs.readFileSync(profilesFile(), 'utf8');
    const data = JSON.parse(raw);
    if (Array.isArray(data.profiles)) {
      return data.profiles.filter(
        (p) => p && typeof p.id === 'string' && typeof p.name === 'string'
      );
    }
  } catch (_) {
    // Berkas belum ada / rusak: mulai dari kosong.
  }
  return [];
}

function saveProfiles(profiles) {
  fs.mkdirSync(app.getPath('userData'), { recursive: true });
  const tmp = profilesFile() + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify({ profiles }, null, 2), 'utf8');
  fs.renameSync(tmp, profilesFile());
}

function sanitizeProfileInput(input) {
  const name = String((input && input.name) || '').trim().slice(0, 60);
  if (!name) throw new Error('Nama profil tidak boleh kosong.');
  const theme = THEMES.includes(input && input.theme) ? input.theme : THEMES[0];
  return { name, theme };
}

// ---------------------------------------------------------------------------
// Sesi per profil
// ---------------------------------------------------------------------------

function partitionFor(profileId) {
  return `persist:muse-multi-${profileId}`;
}

function configureSession(ses) {
  if (ses.__museMultiConfigured) return;
  ses.__museMultiConfigured = true;

  // Samarkan token Electron pada User-Agent agar situs memperlakukan
  // view ini seperti Chromium biasa (mengurangi penolakan login).
  const ua = ses
    .getUserAgent()
    .replace(/\sElectron\/[\d.]+/i, '')
    .replace(/\smuse-multi\/[\d.]+/i, '')
    .replace(/\sMuse Multi\/[\d.]+/i, '');
  ses.setUserAgent(ua);

  // Izin: hanya media (mikrofon/kamera untuk voice) dan notifikasi,
  // dan hanya dari muse.ai. Sisanya ditolak.
  ses.setPermissionRequestHandler((webContents, permission, callback, details) => {
    const url = (details && details.requestingUrl) || webContents.getURL() || '';
    let host = '';
    try {
      host = new URL(url).hostname;
    } catch (_) {}
    const fromMuse = host === 'muse.ai' || host.endsWith('.muse.ai');
    callback(fromMuse && (permission === 'media' || permission === 'notifications'));
  });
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

// ---------------------------------------------------------------------------
// Guard navigasi & popup (dipakai view akun dan jendela anaknya, rekursif)
// ---------------------------------------------------------------------------

function closeChildWindows() {
  for (const childWindow of [...childWindows]) {
    if (!childWindow.isDestroyed()) childWindow.close();
  }
}

// Pasang guard pada sebuah webContents yang memakai sesi partisi profil `ses`:
// - window.open ke URL yang diizinkan dibuka sebagai jendela anak sungguhan
//   dengan sesi profil yang sama, agar alur OAuth popup (window.opener /
//   postMessage) tetap bekerja dan cookie login tersimpan di partisi profil.
// - window.open / navigasi ke URL lain dibuka di browser sistem.
function attachGuards(wc, ses) {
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
            // Tanpa preload: popup login tidak mendapat akses API aplikasi.
          },
        },
      };
    }
    if (/^https?:\/\//i.test(url) || /^mailto:/i.test(url)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  // Jendela anak yang baru dibuat: lacak untuk dibersihkan bersama view akun,
  // dan pasang guard yang sama agar popup bersarang pun terkendali.
  wc.on('did-create-window', (childWindow) => {
    childWindows.add(childWindow);
    attachGuards(childWindow.webContents, ses);
    childWindow.on('closed', () => {
      childWindows.delete(childWindow);
    });
  });

  wc.on('will-navigate', (event, url) => {
    if (!isAllowedUrl(url)) {
      event.preventDefault();
      if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    }
  });
}

// ---------------------------------------------------------------------------
// View akun
// ---------------------------------------------------------------------------

function layoutAccountView() {
  if (!mainWindow || !accountView) return;
  const [width, height] = mainWindow.getContentSize();
  accountView.setBounds({
    x: 0,
    y: TOOLBAR_HEIGHT,
    width,
    height: Math.max(0, height - TOOLBAR_HEIGHT),
  });
}

function sendNavState() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const wc = accountView && accountView.webContents;
  mainWindow.webContents.send('account:nav-state', {
    profileId: activeProfileId,
    canGoBack: wc ? wc.canGoBack() : false,
    canGoForward: wc ? wc.canGoForward() : false,
    loading: wc ? wc.isLoading() : false,
    url: wc ? wc.getURL() : '',
  });
}

function destroyAccountView() {
  // Tutup popup login profil ini dulu agar tidak ada jendela yatim
  // yang masih memakai sesi profil lama setelah ganti/hapus profil.
  closeChildWindows();
  if (accountView) {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.contentView.removeChildView(accountView);
    }
    if (!accountView.webContents.isDestroyed()) {
      accountView.webContents.close();
    }
    accountView = null;
  }
  activeProfileId = null;
}

function openAccount(profileId) {
  const profiles = loadProfiles();
  const profile = profiles.find((p) => p.id === profileId);
  if (!profile) throw new Error('Profil tidak ditemukan.');

  destroyAccountView();

  const ses = session.fromPartition(partitionFor(profile.id));
  configureSession(ses);

  accountView = new WebContentsView({
    webPreferences: {
      session: ses,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // Tanpa preload: halaman muse.ai tidak mendapat akses API aplikasi.
    },
  });
  activeProfileId = profile.id;

  const wc = accountView.webContents;

  attachGuards(wc, ses);

  wc.on('did-start-loading', sendNavState);
  wc.on('did-stop-loading', sendNavState);
  wc.on('did-navigate', sendNavState);
  wc.on('did-navigate-in-page', sendNavState);
  wc.on('page-title-updated', sendNavState);

  mainWindow.contentView.addChildView(accountView);
  layoutAccountView();
  wc.loadURL(HOME_URL);
  sendNavState();
  return { profileId: profile.id };
}

// ---------------------------------------------------------------------------
// Jendela utama (shell)
// ---------------------------------------------------------------------------

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1240,
    height: 820,
    minWidth: 860,
    minHeight: 560,
    title: 'Muse Multi',
    // Ikon di src/assets agar ikut terkemas (files: src/**/*);
    // build/icon.png hanya dipakai electron-builder untuk paket Linux.
    icon: path.join(__dirname, 'assets', 'icon.png'),
    backgroundColor: '#17141f',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.setMenuBarVisibility(false);
  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  mainWindow.on('resize', layoutAccountView);
  mainWindow.on('closed', () => {
    destroyAccountView();
    mainWindow = null;
  });
}

// ---------------------------------------------------------------------------
// IPC (hanya shell aplikasi yang bisa memanggil ini lewat preload)
// ---------------------------------------------------------------------------

function registerIpc() {
  ipcMain.handle('profiles:list', () => loadProfiles());

  ipcMain.handle('profiles:create', (_event, input) => {
    const { name, theme } = sanitizeProfileInput(input);
    const profiles = loadProfiles();
    const profile = {
      id: crypto.randomUUID(),
      name,
      theme,
      createdAt: new Date().toISOString(),
    };
    profiles.push(profile);
    saveProfiles(profiles);
    return profile;
  });

  ipcMain.handle('profiles:update', (_event, id, input) => {
    const { name, theme } = sanitizeProfileInput(input);
    const profiles = loadProfiles();
    const profile = profiles.find((p) => p.id === id);
    if (!profile) throw new Error('Profil tidak ditemukan.');
    profile.name = name;
    profile.theme = theme;
    saveProfiles(profiles);
    return profile;
  });

  ipcMain.handle('profiles:delete', async (_event, id) => {
    const profiles = loadProfiles();
    const next = profiles.filter((p) => p.id !== id);
    if (next.length === profiles.length) throw new Error('Profil tidak ditemukan.');
    if (activeProfileId === id) destroyAccountView();
    saveProfiles(next);
    // Hapus juga sesi login profil tersebut.
    const ses = session.fromPartition(partitionFor(id));
    await ses.clearStorageData();
    await ses.clearCache();
    return { deleted: id };
  });

  ipcMain.handle('account:open', (_event, profileId) => openAccount(profileId));

  ipcMain.handle('account:close', () => {
    destroyAccountView();
    sendNavState();
    return { closed: true };
  });

  ipcMain.handle('account:nav', (_event, action) => {
    const wc = accountView && accountView.webContents;
    if (!wc) return { ok: false };
    if (action === 'back' && wc.canGoBack()) wc.goBack();
    else if (action === 'forward' && wc.canGoForward()) wc.goForward();
    else if (action === 'reload') wc.reload();
    else if (action === 'home-page') wc.loadURL(HOME_URL);
    sendNavState();
    return { ok: true };
  });
}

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
    registerIpc();
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
