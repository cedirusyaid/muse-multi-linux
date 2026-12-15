# Muse Multi — Linux (Ubuntu)

Container desktop multi-akun [muse.ai](https://muse.ai) untuk Ubuntu,
dengan sesi terisolasi per profil. Port komunitas **tidak resmi** dari
[Muse Multi untuk Android](https://github.com/peraja/muse-multi)
(MIT License, Copyright (c) 2026 peraja). Bukan aplikasi resmi Meta.
Kode port Linux ini ditulis dari nol dengan Electron; ikon dibuat sendiri.

## Download

Unduh langsung paket instalasi terbaru
[muse-multi_0.1.2_amd64.deb](https://github.com/cedirusyaid/muse-multi-linux/releases/download/v0.1.2/muse-multi_0.1.2_amd64.deb)
untuk Ubuntu 22.04/24.04 (amd64) melalui halaman
[GitHub Releases](https://github.com/cedirusyaid/muse-multi-linux/releases/latest).

## Fitur MVP (v0.1.2)

- Layar utama dompet kartu akun + grid mini profil.
- Tambah, edit, hapus profil (nama + tema gradien, avatar inisial).
  Menghapus profil juga menghapus sesi login profil tersebut.
- Buka akun ke `https://muse.ai` dengan *session partition* persisten
  terpisah per profil — cookie dan localStorage terisolasi, tetap login
  setelah aplikasi ditutup.
- Toolbar saat akun terbuka: Beranda, Back, Forward, Reload, dan
  pengalih akun cepat ke profil lain.
- Tautan ke luar muse.ai (dan domain login Meta/Google/Apple/Microsoft,
  termasuk `meta.ai`) dibuka di browser sistem.
- Keamanan: `contextIsolation` aktif, `nodeIntegration` mati, view akun
  tanpa preload; preload hanya untuk shell aplikasi.

Perbaikan login di v0.1.1: domain `meta.ai` (mis. `agent.meta.ai`, dipakai
alur koneksi/autentikasi Muse) kini diizinkan dimuat di dalam aplikasi,
dan popup login dibuka sebagai jendela anak sungguhan dengan sesi partisi
profil yang sama — bukan lagi dimuat menimpa view akun — sehingga alur
OAuth popup (`window.opener`/`postMessage`) bekerja dan sesi login
tersimpan di profil yang benar. Popup ikut tertutup saat profil diganti
atau dihapus.

Perbaikan packaging Ubuntu 24.04 di v0.1.2: direktori instalasi dipindahkan
ke `/opt/MuseMulti` (tanpa spasi), skrip `postinst` (`build/after-install.tpl`)
mengunci bit SUID `4755` pada `chrome-sandbox` agar tidak salah terdeteksi
saat instalasi `root` di Ubuntu 24.04 (`apparmor_restrict_unprivileged_userns`),
serta izin berkas dinormalisasi `0755`/`0644` (`umask 0022`) di dalam arsip `.deb`.

Belum termasuk (tahap berikutnya): popup sisa token, badge pesan belum
dibaca, dan grup multi-akun.

## Install (.deb, Ubuntu 22.04/24.04 amd64)

```bash
sudo apt install ./muse-multi_0.1.2_amd64.deb
```

Lalu jalankan **Muse Multi** dari menu aplikasi, atau `muse-multi` di terminal.

## Uninstall

```bash
sudo apt remove muse-multi
```

Data profil dan sesi login tersimpan di `~/.config/muse-multi/`
(`profiles.json` plus partisi sesi per profil). Uninstall tidak menghapus
folder itu; hapus manual jika ingin bersih total:

```bash
rm -rf ~/.config/muse-multi
```

## Build dari source

Prasyarat: Node.js 20+ dan npm.

```bash
npm install
npm run check      # cek sintaks JS
npm start          # jalankan mode dev
npm run dist:deb   # hasilkan dist/muse-multi_0.1.2_amd64.deb
```

## Lisensi

MIT. Atribusi proyek asal: Muse Multi untuk Android oleh peraja
(https://github.com/peraja/muse-multi), MIT License.
