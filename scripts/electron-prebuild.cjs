/**
 * electron-prebuild.cjs
 *
 * Pre-build cleanup script for electron-builder on Windows.
 *
 * Problem: electron-builder downloads Electron into a temp dir
 * (`win-unpacked.tmp`) and then renames it to `win-unpacked`.
 * If a previous build was interrupted or Windows Defender is
 * scanning the directory, the rename fails with EPERM.
 *
 * This script:
 *  1. Kills any lingering `electron.exe` processes that may lock the dir.
 *  2. Removes stale `win-unpacked.tmp` and `win-unpacked` directories.
 *  3. Removes any other `.tmp` directories left by electron-builder.
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const distElectron = path.resolve(__dirname, '..', 'dist-electron');

// ── 1. Kill lingering processes (Windows only) ──────────────────────
if (process.platform === 'win32') {
  try {
    execSync('taskkill /F /IM "Pacific Budget.exe" /T', { stdio: 'ignore' });
  } catch {}
  try {
    execSync('taskkill /F /IM electron.exe /T', { stdio: 'ignore' });
  } catch {}
  console.log('[prebuild] Checked for lingering electron processes.');
}

// ── 2. Remove stale build directories ────────────────────────────────────────
function removeDir(dirPath) {
  if (fs.existsSync(dirPath)) {
    try {
      // Use maxRetries and retryDelay to handle Windows antivirus/indexing delays
      fs.rmSync(dirPath, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
      console.log(`[prebuild] Removed: ${dirPath}`);
    } catch (err) {
      console.error(`\n[ERROR] Could not remove ${dirPath}`);
      console.error(`Reason: ${err.message}`);
      console.error(`\nACTION REQUIRED:`);
      console.error(`1. Close any running instances of the app or Electron.`);
      console.error(`2. Close any terminals or File Explorer windows open in this directory.`);
      console.error(`3. If the issue persists, temporarily disable your antivirus or add an exclusion for the project folder.\n`);
      process.exit(1); // Fail fast to prevent confusing rename errors later
    }
  }
}

// Remove the entire dist-electron folder to ensure a completely clean slate
removeDir(distElectron);

// Recreate the empty directory
fs.mkdirSync(distElectron, { recursive: true });

// ── 3. Generate the .ico file that NSIS requires ────────────────────────────
console.log('[prebuild] Generating icon.ico for NSIS...');
require('./png-to-ico.cjs');

// ── 4. Patch app-builder-lib to fix EPERM on rename ─────────────────────────
try {
  const appBuilderLibPath = require.resolve('app-builder-lib/out/util/electronGet.js');
  let appBuilderLibCode = fs.readFileSync(appBuilderLibPath, 'utf8');
  if (appBuilderLibCode.includes('await fs.rename(tmpDir, dir);')) {
    console.log('[prebuild] Patching app-builder-lib to fix EPERM rename issue...');
    const patchedRename = `
        // Retry loop for Windows EPERM issue
        let renameRetries = 10;
        while (renameRetries > 0) {
            try {
                await fs.rename(tmpDir, dir);
                break;
            } catch (err) {
                if ((err.code === 'EPERM' || err.code === 'EBUSY') && renameRetries > 1) {
                    console.warn('[prebuild-patch] fs.rename EPERM, retrying in 500ms...');
                    await new Promise(resolve => setTimeout(resolve, 500));
                    renameRetries--;
                } else {
                    throw err;
                }
            }
        }
`;
    appBuilderLibCode = appBuilderLibCode.replace('await fs.rename(tmpDir, dir);', patchedRename);
    fs.writeFileSync(appBuilderLibPath, appBuilderLibCode, 'utf8');
  }
} catch (e) {
  console.warn('[prebuild] Could not patch app-builder-lib:', e.message);
}

console.log('[prebuild] Cleanup complete. Starting electron-builder...');
