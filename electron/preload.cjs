const {contextBridge, ipcRenderer} = require('electron');

// Hardened preload bridge exposing only static allowlisted Win32 operations
contextBridge.exposeInMainWorld('homearkWin32', {
  platform: process.platform,
  arch: process.arch,
  isWin32Desktop: true,
  windowControl: (action) => ipcRenderer.invoke('homeark:window-control', action),
  openDriveH: () => ipcRenderer.invoke('homeark:open-drive-h'),
  getDisplays: () => ipcRenderer.invoke('homeark:get-displays'),
  getAutoStart: () => ipcRenderer.invoke('homeark:get-autostart'),
  setAutoStart: (enabled) => ipcRenderer.invoke('homeark:set-autostart', Boolean(enabled)),
});
