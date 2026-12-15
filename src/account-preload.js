'use strict';

// Preload minimal & terisolasi khusus WebContentsView akun muse.ai.
// Hanya mengirim sinyal telemetri searah (kuota, status VM, balasan masuk) ke proses utama.
// Tidak memiliki akses API manajemen profil, shell, maupun akun lain.

const { contextBridge, ipcRenderer } = require('electron');

function safeStr(val, maxLen = 512) {
  if (val == null) return '';
  return String(val).slice(0, maxLen);
}

contextBridge.exposeInMainWorld('MuseContainerBridge', {
  onUrlChanged: (url) => {
    ipcRenderer.send('muse-bridge:url', safeStr(url, 1024));
  },
  onUsageParsed: (jsonPayload, isManual) => {
    ipcRenderer.send('muse-bridge:usage', safeStr(jsonPayload, 2048), Boolean(isManual));
  },
  onSyncFailed: () => {
    ipcRenderer.send('muse-bridge:sync-failed');
  },
  onIdentityDetected: (name) => {
    ipcRenderer.send('muse-bridge:identity', safeStr(name, 120));
  },
  onSessionStatus: (vmState, vmName, expired) => {
    ipcRenderer.send(
      'muse-bridge:session-status',
      safeStr(vmState, 60),
      safeStr(vmName, 80),
      Boolean(expired)
    );
  },
  onIncomingMessage: (preview) => {
    ipcRenderer.send('muse-bridge:incoming-message', safeStr(preview, 240));
  },
  onApprovalsUpdated: (count) => {
    const n = Number(count);
    ipcRenderer.send('muse-bridge:approvals', Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0);
  },
  onScheduledTasksUpdated: (tasksJson) => {
    ipcRenderer.send('muse-bridge:scheduled-tasks', safeStr(tasksJson, 2048));
  },
});
