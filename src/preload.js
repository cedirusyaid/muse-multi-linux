'use strict';

// Preload HANYA untuk shell aplikasi utama (Beranda, Grup, Monitor, Pengaturan, Toolbar).
// WebContentsView akun muse.ai TIDAK pernah memakai preload ini.

const { contextBridge, ipcRenderer } = require('electron');

function subscribe(channel, callback) {
  const listener = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld('museMulti', {
  // Info aplikasi
  getAppBootstrap: () => ipcRenderer.invoke('app:bootstrap'),
  openExternalUrl: (url) => ipcRenderer.invoke('app:open-external', url),
  openUserDataDir: () => ipcRenderer.invoke('app:open-userdata'),
  showItemInFolder: (filePath) => ipcRenderer.invoke('app:show-item', filePath),

  // Profil & Avatar
  listProfiles: () => ipcRenderer.invoke('profiles:list'),
  createProfile: (input) => ipcRenderer.invoke('profiles:create', input),
  updateProfile: (id, input) => ipcRenderer.invoke('profiles:update', id, input),
  deleteProfile: (id) => ipcRenderer.invoke('profiles:delete', id),
  resetProfileSession: (id) => ipcRenderer.invoke('profiles:reset-session', id),
  pickAvatarImage: () => ipcRenderer.invoke('profiles:pick-avatar'),

  // Sesi Akun & Toolbar Workspace
  openAccount: (profileId) => ipcRenderer.invoke('account:open', profileId),
  closeAccount: () => ipcRenderer.invoke('account:close'),
  navigate: (action) => ipcRenderer.invoke('account:nav', action),
  triggerWebAction: (testId) => ipcRenderer.invoke('account:web-action', testId),
  syncAccountUsage: (profileId) => ipcRenderer.invoke('account:sync-usage', profileId),
  setToolbarOverlay: (isOpen) => ipcRenderer.invoke('account:set-overlay', isOpen),
  closeWarmTab: (profileId) => ipcRenderer.invoke('account:close-warm', profileId),
  closeAllWarmTabs: () => ipcRenderer.invoke('account:close-all-warm'),

  // Telemetri, Pengaturan, & Update
  getTelemetry: (probeNetwork) => ipcRenderer.invoke('telemetry:get', probeNetwork),
  updateSettings: (patch) => ipcRenderer.invoke('settings:update', patch),
  checkUpdate: () => ipcRenderer.invoke('updater:check'),
  downloadUpdate: () => ipcRenderer.invoke('updater:download'),

  // Grup Multi-Akun (Muse Space)
  getGroupState: () => ipcRenderer.invoke('group:state'),
  updateGroupConfig: (cfg) => ipcRenderer.invoke('group:update-config', cfg),
  switchLocalRoom: (roomName) => ipcRenderer.invoke('group:switch-local-room', roomName),
  deleteLocalRoom: (roomName) => ipcRenderer.invoke('group:delete-local-room', roomName),
  pickGroupAttachments: () => ipcRenderer.invoke('group:pick-attachments'),
  sendGroupMessage: (payload) => ipcRenderer.invoke('group:send', payload),
  resendGroupMessage: (messageId) => ipcRenderer.invoke('group:resend', messageId),
  deleteGroupMessage: (messageId) => ipcRenderer.invoke('group:delete-message', messageId),
  clearGroupHistory: () => ipcRenderer.invoke('group:clear-history'),
  cancelGroupDispatch: () => ipcRenderer.invoke('group:cancel-dispatch'),
  getAgentCurlPrompt: (profileId) => ipcRenderer.invoke('group:agent-curl-prompt', profileId),
  setGroupPolling: (active) => ipcRenderer.invoke('group:set-polling', active),

  // Event Subscriptions
  onNavState: (cb) => subscribe('account:nav-state', cb),
  onStateChanged: (cb) => subscribe('shell:state-changed', cb),
  onGroupUpdated: (cb) => subscribe('group:updated', cb),
  onToast: (cb) => subscribe('shell:toast', cb),
  onUpdateProgress: (cb) => subscribe('updater:progress', cb),
  onAccountActivated: (cb) => subscribe('shell:account-activated', cb),
});
