# 🗺️ Peta Proyek: Muse Multi — Linux (`muse-multi-linux`)

## 1. Info Cepat Proyek
- **Stack / Framework**: Electron `^33.2.0` + `electron-builder` `^25.1.8` (Modular CommonJS Node + Vanilla JS/HTML/CSS, tanpa bundler frontend).
- **Versi Aktif**: `1.0.0`
- **Path Lokal (`cedev`)**: `/apps/muse-multi-linux` *(symlink ke `/data/www/apps/muse-multi-linux`, owner `cedi:cedi`)*.
- **Repository Git**: `git@github.com:cedirusyaid/muse-multi-linux.git` (`branch: main`).
- **Arsitektur Khusus**:
  - **Shell Window (`BrowserWindow`)**: Menampilkan 4 tab utama (**Akun**, **Grup / Muse Space**, **Monitor**, **Pengaturan**) serta toolbar workspace `54px` (`src/renderer/index.html`) menggunakan `src/preload.js`.
  - **Multi-View Session Pool (`src/view-pool.js`)**: Mengelola `Map<profileId, WebContentsView>` dengan partisi `persist:muse-multi-<id>`. Saat akun berada di latar belakang, view dipindahkan ke `bgHostWindow` (`show: false`, `1100x760`, `backgroundThrottling: false`) agar streaming SSE, sinkronisasi kuota, deteksi pesan baru, dan interaksi DOM Muse Space tetap berjalan mulus.
  - **Sandboxed Account Telemetry Bridge (`src/account-preload.js`)**: Preload minimal satu arah (`window.MuseContainerBridge`) khusus view `muse.ai`, divalidasi di `ViewPool.findProfileIdByWebContents()` berdasarkan ID `webContents` terdaftar dan hostname `muse.ai`.

## 2. Aturan Teknis Khusus Proyek
- **Keamanan Electron**: Wajib mempertahankan `contextIsolation: true`, `nodeIntegration: false`, dan `sandbox: true` di setiap `BrowserWindow` dan `WebContentsView`. Seluruh handler `ipcMain.handle` shell wajib melewati guard `isShellSender(event)`.
- **CSP Shell UI**: `src/renderer/index.html` memakai CSP ketat (`default-src 'self'; style-src 'self'; script-src 'self'; img-src 'self' data:; connect-src 'none';`) — dilarang memakai inline `style="..."` pada HTML atau `innerHTML`; gunakan DOM API (`document.createElement`) dan CSSOM (`el.style.<prop> = ...`).
- **Overlay Toolbar di Atas `WebContentsView`**: Karena `WebContentsView` adalah native child view yang dirender di atas HTML, setiap kali membuka dropdown/popover toolbar di bawah `54px`, panggil `account:set-overlay` (`setToolbarOverlayOpen`) agar view akun disembunyikan sementara dan dikembalikan saat popover ditutup.
- **Lint / Syntax Check**: Wajib jalankan `npm run check` (memeriksa seluruh 9 file JS di `src/`) sebelum melakukan commit.
- **Standar Packaging `.deb` (Ubuntu 22.04 / 24.04+)**:
  - Wajib build dengan `umask 0022` dan normalisasi permission `755`/`644`.
  - `productName` dikunci `"MuseMulti"` (`/opt/MuseMulti` tanpa spasi) dengan `linux.desktop.Name: "Muse Multi"`.
  - Wajib memakai `build/after-install.tpl` (`deb.afterInstall`) yang menyetel `chmod 4755 '/opt/MuseMulti/chrome-sandbox'`.

## 3. Peta Halaman, Tab, Modal & IPC Lengkap

### A. Area Shell Utama (4 Tab & Modal)
| Layar / Tab / Modal | IPC Channel (`window.museMulti`) | Handler Utama (`src/`) | File View / Modul | Fungsi Utama |
| :--- | :--- | :--- | :--- | :--- |
| Bootstrap & Sinkronisasi Shell | `app:bootstrap`, event `shell:state-changed`, `shell:toast` | `buildShellStatePayload()` (`src/main.js`) | `src/renderer/renderer.js` | Memuat versi, daftar profil, status RAM/cookie, pengaturan, dan broadcast reaktif |
| Tab **Akun** (Dompet Kartu, Filter, Panel Detail, Grid Mini) | `profiles:list`, `account:open`, `account:sync-usage` | `AppStore.loadProfiles()`, `ViewPool.openForegroundAccount()` | `src/renderer/index.html`, `src/renderer/renderer.js` | Navigasi tumpukan kartu (klik/wheel + efek suara), ringkasan kuota, filter akun, & pintasan masuk |
| Modal **Tambah / Edit Profil & Avatar** | `profiles:create`, `profiles:update`, `profiles:pick-avatar` | `AppStore.createProfile()` / `updateProfile()`, `cropAndResizeAvatar()` | `src/main.js`, `src/store.js`, `src/renderer/renderer.js` | Kelola nama profil, foto avatar lokal `192x192`, 7 ikon preset, dan 6 warna tema kartu |
| Modal **Popup Sisa Token & Menu Akun** | `account:sync-usage`, `account:close-warm`, `profiles:reset-session`, `profiles:delete` | `ViewPool.syncAccountUsage()`, `closeWarmAccount()`, `resetAccountSession()`, `deleteAccountCompletely()` | `src/view-pool.js`, `src/renderer/renderer.js` | Menampilkan progress bar sisa token Weekly & Additional, status VM, jadwal tugas, serta aksi kelola profil |
| Tab **Grup (Muse Space)** | `group:state`, `group:send`, `group:resend`, `group:delete-message`, `group:clear-history`, `group:cancel-dispatch`, `group:pick-attachments`, event `group:updated` | `GroupSpaceManager` (`src/group-space.js`) | `src/group-space.js`, `src/observer-scripts.js`, `src/renderer/renderer.js` | Ruang diskusi multi-akun paralel dengan `@handle` / `@semua`, lampiran maks. 3 file (`<= 6 MB`), & estafet antar-agen |
| Modal **Konfigurasi Space & Prompt `curl`** | `group:update-config`, `group:switch-local-room`, `group:delete-local-room`, `group:agent-curl-prompt`, `group:set-polling` | `GroupSpaceManager.updateConfig()`, `switchLocalRoom()`, `buildAgentCurlPrompt()` | `src/group-space.js`, `src/renderer/renderer.js` | Beralih antara Mode Lokal multi-room dan sinkronisasi server Cloudflare Space |
| Tab **Monitor & Manajemen Sesi** | `telemetry:get`, `account:close-warm`, `account:close-all-warm`, `account:sync-usage` | `TelemetryAndUpdater.collectSnapshot()` (`src/telemetry-updater.js`) | `src/telemetry-updater.js`, `src/renderer/renderer.js` | Uji latensi `muse.ai`, dot-matrix RAM/disk/heap, grafik aktivitas 7 hari, & pembebasan RAM per akun/global |
| Tab **Pengaturan & Auto-Updater** | `settings:update`, `updater:check`, `updater:download`, `app:open-userdata`, `app:open-external`, `app:show-item`, event `updater:progress` | `AppStore.updateSettings()`, `TelemetryAndUpdater.checkForUpdate()`, `downloadLatestDeb()` | `src/telemetry-updater.js`, `src/renderer/renderer.js` | Toggle suara kartu/pantauan latar/notifikasi desktop, batas tab RAM, serta unduh `.deb` terbaru dari GitHub Releases |

### B. Area Workspace Akun (`WebContentsView` + Toolbar `54px`)
| Komponen / Bridge | IPC Channel | Handler Utama (`src/`) | File Modul | Fungsi Utama |
| :--- | :--- | :--- | :--- | :--- |
| Toolbar Navigasi & Switcher Akun | `account:close`, `account:nav`, `account:set-overlay`, `account:web-action`, event `account:nav-state` | `ViewPool.leaveForegroundToShell()`, `navigateActive()`, `setToolbarOverlayOpen()`, `triggerWebAction()` | `src/view-pool.js`, `src/renderer/renderer.js` | Kembali ke beranda, Back/Forward/Reload, ganti akun cepat, pintasan `Chats`/`Search`/`Settings` `muse.ai` |
| Inbound Telemetry Bridge (`muse.ai`) | `muse-bridge:url`, `muse-bridge:usage`, `muse-bridge:sync-failed`, `muse-bridge:identity`, `muse-bridge:session-status`, `muse-bridge:approvals`, `muse-bridge:scheduled-tasks`, `muse-bridge:incoming-message` | `ViewPool.handleBridge*()` (`src/view-pool.js`) | `src/account-preload.js`, `src/observer-scripts.js`, `src/view-pool.js` | Menerima kuota RSC/DOM, status VM/401, daftar tugas, serta memicu badge *unread* & notifikasi desktop |

## 4. Peta Singkat Penyimpanan Data (`~/.config/muse-multi/`) & Modul Kode
- **`profiles.json`**: Daftar profil akun beserta kuota terakhir, avatar data URL, penghitung sesi, dan status *unread* (kompatibel mundur dengan `v0.1.x`).
- **`settings.json`**: Preferensi aplikasi (`cardSoundEnabled`, `backgroundMonitorEnabled`, `desktopNotificationsEnabled`, `maxWarmViews`).
- **`activity.json`**: Riwayat jumlah pembukaan sesi harian (14 hari terakhir) untuk grafik aktivitas 7 hari.
- **`group-space.json`**: Konfigurasi Muse Space (`local` / `cloud`) serta seluruh riwayat pesan multi-room lokal.
- **`Partitions/muse-multi-<uuid>/`**: Penyimpanan Chromium terisolasi per profil (Cookies, Local Storage, IndexedDB, Cache).
