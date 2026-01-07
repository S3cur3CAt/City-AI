const https = require('https');
const fs = require('fs');
const path = require('path');
const { app } = require('electron');

// GitHub Configuration - Token is loaded from config file
let GITHUB_TOKEN = '';
try {
    const configPath = path.join(__dirname, 'update-config.json');
    if (fs.existsSync(configPath)) {
        const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
        GITHUB_TOKEN = config.GITHUB_UPDATE_TOKEN || '';
    }
} catch (e) {
    console.error('Error loading update config:', e);
}

const GITHUB_OWNER = 'S3cur3CAt'; // Your GitHub username
const GITHUB_REPO = 'City-AI'; // Your repository name

// Get current version from package.json
function getCurrentVersion() {
    try {
        const packagePath = app.isPackaged
            ? path.join(process.resourcesPath, 'app', 'package.json')
            : path.join(__dirname, '..', 'package.json');
        const packageJson = JSON.parse(fs.readFileSync(packagePath, 'utf8'));
        return packageJson.version;
    } catch (error) {
        console.error('Error reading package.json:', error);
        return '0.0.0';
    }
}

// Compare versions (returns true if remote > current)
function isNewerVersion(current, remote) {
    const currentParts = current.split('.').map(Number);
    const remoteParts = remote.split('.').map(Number);

    for (let i = 0; i < 3; i++) {
        const c = currentParts[i] || 0;
        const r = remoteParts[i] || 0;
        if (r > c) return true;
        if (r < c) return false;
    }
    return false;
}

// Make GitHub API request
function githubRequest(endpoint) {
    return new Promise((resolve, reject) => {
        const options = {
            hostname: 'api.github.com',
            path: endpoint,
            method: 'GET',
            headers: {
                'User-Agent': '99Noches-Updater',
                'Authorization': `token ${GITHUB_TOKEN}`,
                'Accept': 'application/vnd.github.v3+json'
            }
        };

        const req = https.request(options, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try {
                    if (res.statusCode === 200) {
                        resolve(JSON.parse(data));
                    } else {
                        reject(new Error(`GitHub API error: ${res.statusCode}`));
                    }
                } catch (e) {
                    reject(e);
                }
            });
        });

        req.on('error', reject);
        req.end();
    });
}

// Check for updates
async function checkForUpdates() {
    try {
        const currentVersion = getCurrentVersion();
        console.log(`Current version: ${currentVersion}`);

        const release = await githubRequest(`/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`);

        // Remove 'v' prefix if present
        const remoteVersion = release.tag_name.replace(/^v/, '');
        console.log(`Latest version: ${remoteVersion}`);

        if (isNewerVersion(currentVersion, remoteVersion)) {
            // Find the ZIP asset for Windows
            const asset = release.assets.find(a =>
                a.name.endsWith('.zip') || a.name.endsWith('.exe')
            );

            return {
                updateAvailable: true,
                currentVersion,
                newVersion: remoteVersion,
                releaseNotes: release.body || 'No release notes available.',
                downloadUrl: asset ? asset.browser_download_url : null,
                assetName: asset ? asset.name : null,
                publishedAt: release.published_at
            };
        }

        return {
            updateAvailable: false,
            currentVersion,
            newVersion: remoteVersion
        };
    } catch (error) {
        console.error('Error checking for updates:', error);
        return {
            updateAvailable: false,
            error: error.message
        };
    }
}

// Download update file
function downloadUpdate(downloadUrl, assetName, onProgress) {
    return new Promise((resolve, reject) => {
        const tempDir = path.join(app.getPath('temp'), '99noches-update');

        // Create temp directory if it doesn't exist
        if (!fs.existsSync(tempDir)) {
            fs.mkdirSync(tempDir, { recursive: true });
        }

        const filePath = path.join(tempDir, assetName);
        const file = fs.createWriteStream(filePath);

        const downloadWithRedirect = (url) => {
            const urlObj = new URL(url);
            const options = {
                hostname: urlObj.hostname,
                path: urlObj.pathname + urlObj.search,
                method: 'GET',
                headers: {
                    'User-Agent': '99Noches-Updater',
                    'Authorization': `token ${GITHUB_TOKEN}`
                }
            };

            const protocol = urlObj.protocol === 'https:' ? https : require('http');

            const req = protocol.request(options, (res) => {
                // Follow redirects
                if (res.statusCode === 302 || res.statusCode === 301) {
                    downloadWithRedirect(res.headers.location);
                    return;
                }

                if (res.statusCode !== 200) {
                    reject(new Error(`Download failed: ${res.statusCode}`));
                    return;
                }

                const totalSize = parseInt(res.headers['content-length'], 10);
                let downloadedSize = 0;

                res.on('data', (chunk) => {
                    downloadedSize += chunk.length;
                    if (onProgress && totalSize) {
                        onProgress({
                            downloaded: downloadedSize,
                            total: totalSize,
                            percent: Math.round((downloadedSize / totalSize) * 100)
                        });
                    }
                });

                res.pipe(file);

                file.on('finish', () => {
                    file.close();
                    resolve(filePath);
                });
            });

            req.on('error', (err) => {
                fs.unlink(filePath, () => { });
                reject(err);
            });

            req.end();
        };

        downloadWithRedirect(downloadUrl);
    });
}

// Get installation path
function getInstallPath() {
    if (app.isPackaged) {
        // In production, get the app installation directory
        return path.dirname(app.getPath('exe'));
    } else {
        // In development, use the project root
        return path.join(__dirname, '..');
    }
}

// Get temp update path
function getTempUpdatePath() {
    return path.join(app.getPath('temp'), '99noches-update');
}

module.exports = {
    checkForUpdates,
    downloadUpdate,
    getCurrentVersion,
    getInstallPath,
    getTempUpdatePath
};
