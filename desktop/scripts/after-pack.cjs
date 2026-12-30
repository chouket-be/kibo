const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

/**
 * electron-builder afterPack hook.
 *
 * When building macOS installers without a Developer ID certificate (no CSC_LINK),
 * electron-builder modifies Info.plist, icons, and Resources inside the pre-signed
 * Electron bundle and skips re-signing. That invalidates the original signature and
 * causes Apple Silicon macOS / Gatekeeper to report "App is damaged and can't be opened."
 *
 * Ad-hoc re-signing restores a structurally valid signature and verifies it strictly.
 */
exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'darwin') return;
  if (process.env.CSC_LINK) return;
  // The two halves of a universal build must stay identical until they are merged: the merged app is signed.
  if (context.appOutDir.endsWith('-temp')) return;

  const productFilename = context.packager.appInfo.productFilename;
  const appPath = path.join(context.appOutDir, `${productFilename}.app`);
  if (!fs.existsSync(appPath)) {
    throw new Error(`afterPack: expected macOS bundle not found at ${appPath}`);
  }

  console.log(`[afterPack] Ad-hoc signing macOS bundle: ${appPath}`);
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', appPath], {
    stdio: 'inherit',
  });

  console.log(`[afterPack] Verifying macOS bundle signature: ${appPath}`);
  execFileSync('codesign', ['--verify', '--deep', '--strict', '--verbose=2', appPath], {
    stdio: 'inherit',
  });
};
