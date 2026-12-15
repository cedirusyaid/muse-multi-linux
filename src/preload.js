'use strict';

// Preload HANYA untuk shell aplikasi (layar kartu + toolbar).
// View akun muse.ai tidak memakai preload ini sama sekali.

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('museMulti', {
  listProfiles: () => ipcRenderer.invoke('profiles:list'),
  createProfile: (input) => ipcRenderer.invoke('profiles:create', input),
  updateProfile: (id, input) => ipcRenderer.invoke('profiles:update', id, input),
  deleteProfile: (id) => ipcRenderer.invoke('profiles:delete', id),
  openAccount: (profileId) => ipcRenderer.invoke('account:open', profileId),
  closeAccount: () => ipcRenderer.invoke('account:close'),
  navigate: (action) => ipcRenderer.invoke('account:nav', action),
  onNavState: (callback) => {
    const listener = (_event, state) => callback(state);
    ipcRenderer.on('account:nav-state', listener);
    return () => ipcRenderer.removeListener('account:nav-state', listener);
  },
});
