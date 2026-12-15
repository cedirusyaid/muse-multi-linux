# Catatan Rilis (Release Notes) — Muse Multi Linux

## v1.0.0 — 2026-12-15
Rilis stabil penuh pertama yang menyetarakan fitur utama port Linux (Ubuntu) dengan **Muse Multi Android v1.4.6**.

### Fitur Baru Utama (`Added`)
- **Multi-View Session Pool (`src/view-pool.js`)**: Menjaga hingga 6 sesi akun tetap aktif di RAM latar belakang (dapat diatur 2–10 akun) pada host offscreen bebas *throttling*, lengkap dengan pengelola LRU dan fitur **Bebaskan RAM** tanpa menghapus cookie login.
- **Popup Sisa Token Weekly & Additional (`src/observer-scripts.js`)**: Mengambil kuota langganan secara langsung melalui RSC Server Action `muse.ai` maupun ekstraksi DOM cadangan, menampilkan persentase sisa Weekly, waktu reset, kuota Additional, status VM, dan tugas terjadwal.
- **Badge Pesan Masuk & Notifikasi Desktop Ubuntu**: Pemantauan balasan baru di latar belakang yang menyalakan badge *unread* pada kartu, grid, toolbar, ikon Dock Ubuntu (`app.setBadgeCount`), serta notifikasi desktop interaktif.
- **Obrolan Grup Multi-Akun — Muse Space (`src/group-space.js`)**:
  - Penyimpanan multi-ruang lokal instan tanpa konfigurasi server (`~/.config/muse-multi/group-space.json`).
  - Dukungan sinkronisasi opsional ke server **Cloudflare Space** (kompatibel protokol REST API Muse Multi Android) beserta generator prompt `curl` agen.
  - Pengiriman prompt paralel dengan `@handle` / `@semua`, lampiran hingga 3 file (`<= 6 MB/file`), kutipan balasan, serta **estafet antar-agen otomatis** hingga kedalaman 4 giliran.
- **Tab Monitor & Manajemen Sesi (`src/telemetry-updater.js`)**: Uji latensi `muse.ai`, indikator dot-matrix RAM sistem/penyimpanan profil/memori aplikasi, grafik aktivitas 7 hari terakhir, dan kontrol per akun (`Buka`, `Sync`, `Tutup RAM`, `Reset Login`).
- **Avatar Foto Kustom & Efek Suara Kartu**: Pemilih foto lokal dengan pemotongan persegi otomatis (`192x192`), 7 preset ikon avatar, 6 tema gradien kartu, gulir kartu dengan roda mouse, dan sintesis efek suara *card-flick* via Web Audio API.
- **Toolbar Workspace Baru & Auto-Update GitHub**: *Pill switcher* akun kaya informasi, pintasan langsung fitur `muse.ai` (`Chats`, `Search`, `Settings`), serta pemeriksa dan pengunduh paket `.deb` rilis terbaru dari GitHub Releases.

---

## v0.1.2 — 2026-12-15
### Perbaikan (`Fixed`)
- Memindahkan direktori instalasi paket `.deb` ke `/opt/MuseMulti` (tanpa spasi) dan menambahkan `build/after-install.tpl` (`chmod 4755 chrome-sandbox`) untuk memperbaiki *crash* SUID sandbox pada Ubuntu 24.04 (`kernel.apparmor_restrict_unprivileged_userns = 1`).
- Mengunci `umask 0022` serta normalisasi permission `0755`/`0644` pada proses build `.deb`.
- Menghapus binary `.deb` dari branch `main` Git dan mengarahkan distribusi ke GitHub Releases.

---

## v0.1.1 — 2026-12-15
### Rilis Awal (`MVP`)
- Dompet kartu akun & grid mini dengan partisi sesi terisolasi per profil (`persist:muse-multi-<id>`).
- Dukungan login OAuth via *child popup window* pada sesi profil yang sama (`muse.ai`, `meta.ai`, Meta, Google, Apple, Microsoft).
