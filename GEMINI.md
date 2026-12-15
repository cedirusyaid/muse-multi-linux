# 🗺️ Peta Proyek: Muse Multi — Linux (`muse-multi-linux`)

## 1. Info Cepat Proyek
- **Stack / Framework**: Electron `^33.2.0` + `electron-builder` `^25.1.8` (Vanilla JS, HTML, CSS — tanpa bundler frontend).
- **Path Lokal (`cedev`)**: `/apps/muse-multi-linux` *(symlink ke `/data/www/apps/muse-multi-linux`, owner `cedi:cedi`)*.
- **Repository Git**: `git@github.com:cedirusyaid/muse-multi-linux.git` (`branch: main`).
- **Arsitektur Khusus**:
  - **Shell Window (`BrowserWindow`)**: Menampilkan antarmuka kartu profil & toolbar setinggi `52px` (`src/renderer/index.html`) dengan `src/preload.js`.
  - **Isolated Account View (`WebContentsView`)**: Memuat `https://muse.ai/` di bawah toolbar dengan partisi sesi terpisah per profil (`persist:muse-multi-<uuid>`), **tanpa preload** demi isolasi keamanan.
  - **OAuth Child Popup Tracking**: `window.open` ke domain autentikasi resmi (`muse.ai`, `meta.ai`, `meta.com`, `facebook.com`, `instagram.com`, Google, Apple, Microsoft) dibuka sebagai *child window* pada sesi partisi yang sama dan otomatis ditutup saat ganti/hapus profil.

## 2. Aturan Teknis Khusus Proyek
- **Keamanan Electron**: Wajib mempertahankan `contextIsolation: true`, `nodeIntegration: false`, dan `sandbox: true` pada `BrowserWindow`, `WebContentsView`, maupun *child popup* OAuth. Jangan pernah memasang `preload.js` pada `WebContentsView` akun eksternal.
- **CSP Shell UI**: `src/renderer/index.html` memakai CSP ketat (`default-src 'self'; style-src 'self'; script-src 'self'; img-src 'self' data:;`) — hindari inline script/style.
- **Lint / Syntax Check**: Jalankan `npm run check` (`node --check` pada `main.js`, `preload.js`, `renderer.js`) sebelum commit.
- **Standar Packaging `.deb` (Ubuntu 22.04 / 24.04+)**:
  - Wajib build dengan `umask 0022` dan permission aset `755`/`644` (jangan pernah membiarkan `umask 0007` / mode `770` masuk ke arsip `.deb`).
  - Direktori instalasi di `/opt` **tidak boleh mengandung spasi** (`/opt/MuseMulti`, bukan `/opt/Muse Multi`) karena SUID `chrome-sandbox` Chromium pada Ubuntu 24.04 (`apparmor_restrict_unprivileged_userns = 1`) gagal `execvp` pada path berspasi.
  - Wajib memakai `build/after-install.tpl` (`deb.afterInstall`) yang mengunci `chmod 4755` pada `chrome-sandbox`, sebab template bawaan `electron-builder` menjalankan `unshare --user` sebagai `root` saat `dpkg -i` (selalu lolos bagi `root` di Ubuntu 24.04 sehingga salah menyetel `0755`).

## 3. Peta Layar, Komponen & IPC

### Area Shell Desktop (User / Operasional)
| Layar / Komponen UI | IPC Channel (`window.museMulti`) | Handler Main (`src/main.js`) | File View / Script | Fungsi Utama |
| :--- | :--- | :--- | :--- | :--- |
| Beranda (Dompet Kartu & Grid Mini) | `profiles:list` (`listProfiles`) | `loadProfiles()` | `src/renderer/index.html`, `src/renderer/renderer.js` | Menampilkan tumpukan kartu akun bergaya dompet & grid pintasan seluruh profil |
| Modal Tambah Profil | `profiles:create` (`createProfile`) | `sanitizeProfileInput()` → `saveProfiles()` | `src/renderer/index.html`, `src/renderer/renderer.js` | Menambah profil baru (nama maks. 60 karakter + 6 pilihan tema warna kartu) |
| Modal Edit Profil | `profiles:update` (`updateProfile`) | `sanitizeProfileInput()` → `saveProfiles()` | `src/renderer/index.html`, `src/renderer/renderer.js` | Mengubah nama dan warna tema kartu profil |
| Aksi Hapus Profil | `profiles:delete` (`deleteProfile`) | `destroyAccountView()` + `ses.clearStorageData()` + `ses.clearCache()` | `src/renderer/renderer.js` | Menghapus profil beserta seluruh cookie, localStorage, dan cache sesi loginnya |
| View Akun `muse.ai` | `account:open` (`openAccount`) | `openAccount(profileId)` (`WebContentsView`) | `src/main.js` | Membuka sesi `https://muse.ai/` terisolasi pada partisi `persist:muse-multi-<id>` |
| Toolbar Navigasi Akun | `account:nav` (`navigate`), `account:close` (`closeAccount`), event `account:nav-state` | `destroyAccountView()`, `wc.goBack()` / `goForward()` / `reload()`, `sendNavState()` | `src/renderer/index.html`, `src/renderer/renderer.js` | Navigasi Beranda/Back/Forward/Reload, indikator loading, dan *dropdown* ganti akun cepat |

## 4. Peta Singkat Penyimpanan Data & File Utama
- **`~/.config/muse-multi/profiles.json`**: Penyimpanan JSON daftar profil (`{ profiles: [{ id, name, theme, createdAt }] }`), ditulis atomik via `.tmp` + `renameSync`.
- **`~/.config/muse-multi/Partitions/muse-multi-<uuid>/`**: Direktori penyimpanan Chromium terisolasi per profil (Cookies, Local Storage, IndexedDB, Cache).
- **`package.json`**: Konfigurasi aplikasi, skrip npm (`start`, `check`, `pack`, `dist:deb`), dan konfigurasi `electron-builder`.
- **`src/main.js`**: Proses utama Electron (manajemen window, `WebContentsView`, sesi, guard OAuth, IPC).
- **`src/preload.js`**: Bridge `contextBridge` terbatas (`window.museMulti`) khusus untuk shell UI.
- **`src/renderer/`**: Antarmuka shell (`index.html`, `styles.css`, `renderer.js`).
