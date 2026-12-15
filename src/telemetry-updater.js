'use strict';

const { app } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { HOME_URL } = require('./store');

const GITHUB_REPO_OWNER = 'cedirusyaid';
const GITHUB_REPO_NAME = 'muse-multi-linux';
const LATEST_RELEASE_API = `https://api.github.com/repos/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases/latest`;
const RELEASES_PAGE_URL = `https://github.com/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases`;

function computeDirectorySize(dirPath, maxDepth = 5) {
  if (maxDepth < 0) return 0;
  let total = 0;
  let entries;
  try {
    entries = fs.readdirSync(dirPath, { withFileTypes: true });
  } catch (_) {
    return 0;
  }
  for (const entry of entries) {
    const full = path.join(dirPath, entry.name);
    try {
      if (entry.isFile()) {
        total += fs.statSync(full).size;
      } else if (entry.isDirectory()) {
        total += computeDirectorySize(full, maxDepth - 1);
      }
    } catch (_) {}
  }
  return total;
}

function extractNumericVersion(raw) {
  const m = String(raw || '').match(/(\d+(?:\.\d+)*)/);
  return m ? m[1] : String(raw || '').replace(/^[vV]+/, '');
}

function isNewerVersion(latest, current) {
  const lParts = extractNumericVersion(latest)
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
  const cParts = extractNumericVersion(current)
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
  const len = Math.max(lParts.length, cParts.length);
  for (let i = 0; i < len; i += 1) {
    const l = lParts[i] || 0;
    const c = cParts[i] || 0;
    if (l !== c) return l > c;
  }
  return false;
}

class TelemetryAndUpdater {
  constructor({ store, viewPool }) {
    this.store = store;
    this.viewPool = viewPool;
    this.lastProbe = {
      museOnline: null,
      museLatencyMs: null,
      museHttpStatus: null,
      probedAtMs: 0,
    };
    this.latestUpdateInfo = null;
    this.downloadedDebPath = null;
  }

  async probeMuseEndpoint() {
    const start = performance.now();
    try {
      let res = await fetch(HOME_URL, {
        method: 'HEAD',
        redirect: 'follow',
        headers: { 'User-Agent': 'MuseMulti-Linux/1.0.0' },
        signal: AbortSignal.timeout(4500),
      });
      if (res.status === 405 || res.status === 501) {
        res = await fetch(HOME_URL, {
          method: 'GET',
          redirect: 'follow',
          headers: {
            'User-Agent': 'MuseMulti-Linux/1.0.0',
            Range: 'bytes=0-0',
          },
          signal: AbortSignal.timeout(4500),
        });
      }
      const latencyMs = Math.max(1, Math.round(performance.now() - start));
      this.lastProbe = {
        museOnline: res.status >= 200 && res.status < 500,
        museLatencyMs: latencyMs,
        museHttpStatus: res.status,
        probedAtMs: Date.now(),
      };
    } catch (_) {
      this.lastProbe = {
        museOnline: false,
        museLatencyMs: null,
        museHttpStatus: null,
        probedAtMs: Date.now(),
      };
    }
    return this.lastProbe;
  }

  async collectSnapshot({ probeNetwork = false } = {}) {
    if (probeNetwork) {
      await this.probeMuseEndpoint();
    }

    let appWorkingSetKb = 0;
    try {
      const metrics = app.getAppMetrics();
      for (const m of metrics) {
        if (m && m.memory && Number.isFinite(m.memory.workingSetSize)) {
          appWorkingSetKb += m.memory.workingSetSize;
        }
      }
    } catch (_) {}

    const nodeMem = process.memoryUsage();
    const appRamMb =
      appWorkingSetKb > 0
        ? Math.round(appWorkingSetKb / 1024)
        : Math.round((nodeMem.rss || 0) / (1024 * 1024));
    const heapUsedMb = Math.max(1, Math.round((nodeMem.heapUsed || 0) / (1024 * 1024)));

    const totalRam = Math.max(1, os.totalmem());
    const freeRam = Math.max(0, os.freemem());
    const usedRam = Math.max(0, totalRam - freeRam);
    const systemRamTotalGb = Number((totalRam / 1073741824).toFixed(1));
    const systemRamUsedGb = Number((usedRam / 1073741824).toFixed(1));
    const systemRamPercent = Math.max(0, Math.min(100, Math.round((usedRam * 100) / totalRam)));

    let diskFreeGb = 0;
    try {
      if (typeof fs.statfsSync === 'function') {
        const st = fs.statfsSync(this.store.userDataDir);
        diskFreeGb = Number(((st.bavail * st.bsize) / 1073741824).toFixed(1));
      }
    } catch (_) {}

    const profileStorageBytes = computeDirectorySize(this.store.userDataDir, 4);
    const profiles = this.store.loadProfiles();
    const warmAccountIds = this.viewPool.getWarmAccountIds();
    const cookieAccountIds = await this.viewPool.getCookieAccountIds(profiles);
    const dailyActivity = this.store.loadRecentDailyActivity(7);

    const nowText = new Date().toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });

    return {
      appRamMb,
      heapUsedMb,
      systemRamUsedGb,
      systemRamTotalGb,
      systemRamPercent,
      diskFreeGb,
      profileStorageBytes,
      electronVersion: process.versions.electron || '-',
      chromeVersion: process.versions.chrome || '-',
      warmAccountIds,
      cookieAccountIds,
      dailyActivity,
      museOnline: this.lastProbe.museOnline,
      museLatencyMs: this.lastProbe.museLatencyMs,
      museHttpStatus: this.lastProbe.museHttpStatus,
      lastUpdatedText: nowText,
    };
  }

  async checkForUpdate() {
    const currentVersion = app.getVersion();
    try {
      const res = await fetch(LATEST_RELEASE_API, {
        method: 'GET',
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': `MuseMulti-Linux/${currentVersion}`,
        },
        signal: AbortSignal.timeout(8000),
      });

      if (res.status === 404) {
        return {
          status: 'up-to-date',
          currentVersion,
          releasesPageUrl: RELEASES_PAGE_URL,
          message: `Anda sudah memakai versi terbaru (v${currentVersion}).`,
        };
      }
      if (!res.ok) {
        return {
          status: 'error',
          currentVersion,
          releasesPageUrl: RELEASES_PAGE_URL,
          message: `GitHub merespons HTTP ${res.status}.`,
        };
      }

      const json = await res.json();
      const tag = String(json.tag_name || '').trim();
      if (!tag) {
        return {
          status: 'up-to-date',
          currentVersion,
          releasesPageUrl: RELEASES_PAGE_URL,
          message: `Anda sudah memakai versi terbaru (v${currentVersion}).`,
        };
      }

      const latestVersion = extractNumericVersion(tag);
      if (!isNewerVersion(latestVersion, currentVersion)) {
        this.latestUpdateInfo = null;
        return {
          status: 'up-to-date',
          currentVersion,
          releasesPageUrl: RELEASES_PAGE_URL,
          message: `Versi v${currentVersion} sudah paling mutakhir.`,
        };
      }

      const assets = Array.isArray(json.assets) ? json.assets : [];
      const debAsset = assets.find(
        (a) => a && typeof a.name === 'string' && a.name.toLowerCase().endsWith('.deb')
      );

      this.latestUpdateInfo = {
        latestTag: tag,
        latestVersion,
        releaseTitle: String(json.name || '').trim() || `Muse Multi ${tag}`,
        releaseNotes: String(json.body || '').trim(),
        debName: debAsset ? debAsset.name : `muse-multi_${latestVersion}_amd64.deb`,
        debUrl: debAsset ? String(debAsset.browser_download_url || '') : '',
        debSizeBytes: debAsset ? Number(debAsset.size) || 0 : 0,
        releasePageUrl: String(json.html_url || RELEASES_PAGE_URL),
      };

      return {
        status: 'available',
        currentVersion,
        releasesPageUrl: RELEASES_PAGE_URL,
        update: this.latestUpdateInfo,
        message: `Tersedia versi baru v${latestVersion}!`,
      };
    } catch (err) {
      return {
        status: 'error',
        currentVersion,
        releasesPageUrl: RELEASES_PAGE_URL,
        message: err.message || 'Gagal memeriksa update ke GitHub.',
      };
    }
  }

  async downloadLatestDeb(onProgress = () => {}) {
    const info = this.latestUpdateInfo;
    if (!info || !info.debUrl) {
      throw new Error('Tidak ada paket .deb rilis baru untuk diunduh.');
    }

    const downloadsDir = app.getPath('downloads');
    fs.mkdirSync(downloadsDir, { recursive: true });
    const safeName = path.basename(info.debName).replace(/[\\/:*?"<>|]+/g, '_');
    const outPath = path.join(downloadsDir, safeName);
    const tmpPath = `${outPath}.part`;

    const res = await fetch(info.debUrl, {
      method: 'GET',
      redirect: 'follow',
      headers: { 'User-Agent': `MuseMulti-Linux/${app.getVersion()}` },
    });
    if (!res.ok || !res.body) {
      throw new Error(`Gagal mengunduh paket .deb (HTTP ${res.status})`);
    }

    const total = Number(res.headers.get('content-length')) || info.debSizeBytes || 0;
    let downloaded = 0;
    let lastPct = -1;

    const fileStream = fs.createWriteStream(tmpPath);
    try {
      for await (const chunk of res.body) {
        fileStream.write(chunk);
        downloaded += chunk.length;
        if (total > 0) {
          const pct = Math.max(0, Math.min(100, Math.round((downloaded * 100) / total)));
          if (pct !== lastPct) {
            lastPct = pct;
            onProgress(pct);
          }
        }
      }
      await new Promise((resolve, reject) => {
        fileStream.end((err) => (err ? reject(err) : resolve()));
      });
      fs.renameSync(tmpPath, outPath);
    } catch (err) {
      try {
        fileStream.destroy();
        if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      } catch (_) {}
      throw err;
    }

    onProgress(100);
    this.downloadedDebPath = outPath;
    return {
      savedPath: outPath,
      installCommand: `sudo apt install "${outPath}"`,
    };
  }
}

module.exports = {
  TelemetryAndUpdater,
  isNewerVersion,
  RELEASES_PAGE_URL,
};
