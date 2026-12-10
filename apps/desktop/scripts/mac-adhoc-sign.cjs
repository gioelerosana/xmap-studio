// Hook afterPack di electron-builder (solo macOS). electron-builder modifica il bundle
// di Electron (nome, Info.plist, risorse) e lascia una firma non valida: Apple Silicon
// non avvia un bundle così. Senza un'identità di firma (CSC_LINK o CSC_NAME) si firma
// ad hoc qui, prima di dmg e zip. Con un'identità firma electron-builder dopo questo hook.
const { execFileSync } = require('node:child_process');
const path = require('node:path');

exports.default = async function adhocSign(context) {
  if (context.electronPlatformName !== 'darwin') return;
  if (process.env.CSC_LINK || process.env.CSC_NAME) return;
  const appPath = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`);
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', appPath], { stdio: 'inherit' });
  console.log(`[dist] firma ad hoc (nessuna identità Apple): ${appPath}`);
};
