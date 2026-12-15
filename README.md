# Muse Multi — Linux (Ubuntu) `v1.0.0`

Container desktop multi-akun [muse.ai](https://muse.ai) untuk Ubuntu dengan isolasi sesi penuh per profil, pantauan kuota token langsung, badge pesan masuk latar belakang, ruang obrolan grup multi-akun (**Muse Space**), serta monitor sesi & RAM.

Port komunitas **tidak resmi** dari [Muse Multi untuk Android](https://github.com/peraja/muse-multi) (MIT License, Copyright (c) 2026 peraja). Bukan aplikasi resmi Meta. Kode port Linux ini dibangun khusus untuk Electron desktop.

---

## Download

Unduh paket instalasi terbaru
**[muse-multi_1.0.0_amd64.deb](https://github.com/cedirusyaid/muse-multi-linux/releases/download/v1.0.0/muse-multi_1.0.0_amd64.deb)**
untuk Ubuntu 22.04 / 24.04+ (`amd64`) melalui halaman
[GitHub Releases](https://github.com/cedirusyaid/muse-multi-linux/releases/latest).

---

## Fitur Utama (`v1.0.0`)

- **Dompet Kartu Akun & Grid Mini**: Profil akun tersusun bertumpuk seperti dompet kartu (gulir roda mouse atau klik kartu belakang untuk menukar kartu depan lengkap dengan efek suara *card-flick* taktil), dilengkapi filter profil (`Semua`, `Aktif`, `Di RAM`, `Pesan Baru`) dan grid pintasan cepat.
- **Multi-View Session Pool & Sesi Terisolasi**: Setiap profil berjalan di partisi sesi persisten tersendiri (`persist:muse-multi-<id>`) dan tetap hidup di latar belakang tanpa *throttling* agar streaming balasan tidak terputus saat berpindah akun.
- **Popup Sisa Token (`Weekly` & `Additional`) + Sync Instan**: Klik kartu akun untuk memeriksa sisa kuota Weekly, jadwal reset, kuota Additional Tokens, status VM, dan tugas terjadwal tanpa harus membuka menu pengaturan `muse.ai`.
- **Badge Pesan Masuk & Notifikasi Desktop Ubuntu**: Akun yang aktif di RAM latar belakang memantau balasan baru secara otomatis, menyalakan badge jumlah pesan belum dibaca pada kartu, grid, toolbar, ikon Dock Ubuntu, serta menampilkan notifikasi sistem (klik notifikasi untuk langsung membuka akun terkait).
- **Obrolan Grup Multi-Akun (*Muse Space*)**:
  - **Mode Lokal Otomatis (Tanpa Server)**: Buat satu atau banyak ruang diskusi lokal (`#main`, `#riset`, dll.) langsung di komputer tanpa setup server eksternal.
  - **Sinkronisasi Cloudflare Space Opsional**: Kompatibel penuh dengan protokol REST API Muse Multi Android untuk sinkronisasi ruang grup lintas perangkat, dilengkapi generator prompt `curl` agen.
  - **Eksekusi Paralel & Estafet Antar-Agen**: Panggil `@handle` tertentu atau `@semua`, lampirkan hingga 3 file (`<= 6 MB/file`), kutip balasan (`↩`), dan biarkan agen mengoper tugas secara otomatis ke agen lain hingga 4 tingkat estafet saat menyebut `@handle` rekan grupnya.
- **Avatar Foto Kustom & 7 Ikon Preset**: Pilih foto dari komputer (dipotong persegi & dioptimalkan otomatis), gunakan 7 preset ikon bawaan, serta 6 tema gradien kartu.
- **Tab Monitor & Manajemen Sesi**: Pantau latensi `muse.ai` (`ms`), pemakaian RAM sistem & aplikasi, ukuran penyimpanan profil, grafik aktivitas 7 hari terakhir, serta tombol **Bebaskan RAM** per akun maupun global tanpa menghapus sesi login.
- **Toolbar Workspace Lengkap**: Tombol Beranda, Back, Forward, Reload, *pill dropdown* ganti akun cepat (menampilkan avatar, sisa kuota Weekly, badge pesan akun lain, & pintasan Sesi Grup), tombol **Sync Kuota**, serta menu pintasan langsung ke **Daftar Chats**, **Search**, dan **Settings** `muse.ai`.
- **Pemeriksa & Pengunduh Update GitHub Releases**: Memeriksa rilis `.deb` terbaru dari `cedirusyaid/muse-multi-linux` dan mengunduhnya langsung ke folder `Downloads` lengkap dengan *progress bar*.
- **Keamanan Ketat**: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true` di seluruh window/view, CSP ketat tanpa *inline script/style*, preload manajemen terbatas hanya pada shell aplikasi, dan popup OAuth terisolasi pada partisi sesi profil yang sama.

---

## Install (`.deb`, Ubuntu 22.04 / 24.04+ `amd64`)

```bash
sudo apt install ./muse-multi_1.0.0_amd64.deb
```

Jalankan **Muse Multi** dari menu Aplikasi Ubuntu, atau ketik `muse-multi` di terminal.

## Uninstall

```bash
sudo apt remove muse-multi
```

Data profil, avatar, ruang grup lokal, dan sesi login tersimpan di `~/.config/muse-multi/`. Uninstall paket tidak menghapus data pengguna tersebut; hapus manual bila ingin bersih total:

```bash
rm -rf ~/.config/muse-multi
```

---

## Build dari Source

Prasyarat: Node.js 20+ dan npm.

```bash
npm install
npm run check      # verifikasi sintaks seluruh modul JS
npm start          # jalankan mode pengembangan
npm run dist:deb   # hasilkan dist/muse-multi_1.0.0_amd64.deb
```

Catatan pengembangan di Ubuntu 24.04+: bila menjalankan `npm start` dari `node_modules`, pastikan binary sandbox Electron lokal memiliki bit SUID:
```bash
sudo chown root:root node_modules/electron/dist/chrome-sandbox
sudo chmod 4755 node_modules/electron/dist/chrome-sandbox
```

---

## Lisensi

MIT. Atribusi proyek asal: [Muse Multi untuk Android](https://github.com/peraja/muse-multi) oleh peraja (MIT License).
