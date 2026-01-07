const { app, BrowserWindow, Menu, globalShortcut, ipcMain } = require('electron');
const path = require('path');
const { spawn } = require('child_process');
const updater = require('./updater');

// Keep a global reference of the window object
let mainWindow = null;
let updateInfo = null;
let downloadedUpdatePath = null;

const isDev = process.env.NODE_ENV === 'development';


function createWindow() {
    // Create the browser window
    mainWindow = new BrowserWindow({
        width: 1400,
        height: 900,
        minWidth: 1024,
        minHeight: 768,
        title: '99 Noches - City AI',
        icon: path.join(__dirname, '../public/icon.ico'),
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            preload: path.join(__dirname, 'preload.js')
        },
        show: false, // Don't show until ready
        backgroundColor: '#0a1a0a'
    });

    // Remove the menu bar for a cleaner game experience
    Menu.setApplicationMenu(null);

    // Load the app
    if (isDev) {
        // In development, load from Vite dev server
        mainWindow.loadURL('http://localhost:5173');
    } else {
        // In production, load the built files
        mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
    }

    // Register shortcuts for DevTools (Ctrl+Shift+I and F12)
    mainWindow.webContents.on('before-input-event', (event, input) => {
        // Ctrl+Shift+I
        if (input.control && input.shift && input.key.toLowerCase() === 'i') {
            mainWindow.webContents.toggleDevTools();
            event.preventDefault();
        }
        // F12
        if (input.key === 'F12') {
            mainWindow.webContents.toggleDevTools();
            event.preventDefault();
        }
    });

    // Show window when ready to prevent flickering
    mainWindow.once('ready-to-show', () => {
        mainWindow.show();
        mainWindow.focus();
    });

    // Enter fullscreen for better game experience
    mainWindow.setFullScreen(false);

    // Handle window closed
    mainWindow.on('closed', () => {
        mainWindow = null;
    });

    // Handle external links
    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
        require('electron').shell.openExternal(url);
        return { action: 'deny' };
    });
}

// This method will be called when Electron has finished initialization
app.whenReady().then(() => {
    createWindow();

    // Check for updates after window is ready (only in production)
    if (!isDev) {
        setTimeout(async () => {
            try {
                updateInfo = await updater.checkForUpdates();
                if (updateInfo.updateAvailable && mainWindow) {
                    mainWindow.webContents.send('update-status', {
                        type: 'update-available',
                        ...updateInfo
                    });
                }
            } catch (error) {
                console.error('Error checking for updates:', error);
            }
        }, 3000); // Wait 3 seconds after startup
    }

    // On macOS, re-create window when dock icon is clicked
    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) {
            createWindow();
        }
    });
});

// IPC Handlers for updates
ipcMain.handle('check-for-updates', async () => {
    try {
        updateInfo = await updater.checkForUpdates();
        return updateInfo;
    } catch (error) {
        console.error('Error checking for updates:', error);
        return { updateAvailable: false, error: error.message };
    }
});

ipcMain.handle('download-update', async () => {
    if (!updateInfo || !updateInfo.downloadUrl) {
        return { success: false, error: 'No update available' };
    }

    try {
        downloadedUpdatePath = await updater.downloadUpdate(
            updateInfo.downloadUrl,
            updateInfo.assetName,
            (progress) => {
                if (mainWindow) {
                    mainWindow.webContents.send('update-progress', progress);
                }
            }
        );

        return { success: true, path: downloadedUpdatePath };
    } catch (error) {
        console.error('Error downloading update:', error);
        return { success: false, error: error.message };
    }
});

ipcMain.handle('install-update', async () => {
    if (!downloadedUpdatePath) {
        return { success: false, error: 'No update downloaded' };
    }

    try {
        const installPath = updater.getInstallPath();
        const exePath = app.getPath('exe');

        // Spawn the update installer script
        const installerScript = path.join(__dirname, 'install-update.js');

        spawn('node', [installerScript, downloadedUpdatePath, installPath, exePath], {
            detached: true,
            stdio: 'ignore'
        }).unref();

        // Quit the app to allow the installer to run
        setTimeout(() => {
            app.quit();
        }, 500);

        return { success: true };
    } catch (error) {
        console.error('Error installing update:', error);
        return { success: false, error: error.message };
    }
});

// Quit when all windows are closed
app.on('window-all-closed', () => {
    // On macOS, apps stay active until Cmd+Q
    if (process.platform !== 'darwin') {
        app.quit();
    }
});

// Handle app before quit
app.on('before-quit', () => {
    // Clean up any resources if needed
});

// Prevent multiple instances
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
    app.quit();
} else {
    app.on('second-instance', () => {
        // Focus the existing window if user tries to open another instance
        if (mainWindow) {
            if (mainWindow.isMinimized()) mainWindow.restore();
            mainWindow.focus();
        }
    });
}
