// Preload script - runs before the renderer process
// You can expose APIs to the renderer here if needed

const { contextBridge, ipcRenderer } = require('electron');

// Expose any APIs you need
contextBridge.exposeInMainWorld('electron', {
    platform: process.platform,
    isElectron: true,

    // Update APIs
    checkForUpdates: () => ipcRenderer.invoke('check-for-updates'),
    downloadUpdate: () => ipcRenderer.invoke('download-update'),
    installUpdate: () => ipcRenderer.invoke('install-update'),

    // Event listeners for updates
    onUpdateProgress: (callback) => {
        ipcRenderer.on('update-progress', (_, data) => callback(data));
        return () => ipcRenderer.removeAllListeners('update-progress');
    },
    onUpdateStatus: (callback) => {
        ipcRenderer.on('update-status', (_, data) => callback(data));
        return () => ipcRenderer.removeAllListeners('update-status');
    }
});
