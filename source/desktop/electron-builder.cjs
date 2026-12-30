// Windows and Linux packages of source/app. The Mac app is built by ../pack-ci.sh.
const fs = require('node:fs');
const path = require('node:path');
module.exports = {
  appId: 'app.daybook.mac',
  productName: 'Prodi',
  copyright: 'Copyright © 2026 Adam AlMajd',
  electronVersion: fs.readFileSync(path.join(__dirname, '..', 'ELECTRON_VERSION'), 'utf8').trim(),
  directories: { app: '../app', output: '../dist-desktop' },
  npmRebuild: false,
  // The same switches as ../fuses.cjs.
  electronFuses: {
    runAsNode: false,
    enableCookieEncryption: true,
    enableNodeOptionsEnvironmentVariable: false,
    enableNodeCliInspectArguments: false,
    enableEmbeddedAsarIntegrityValidation: true,
    onlyLoadAppFromAsar: true,
    grantFileProtocolExtraPrivileges: true
  },
  protocols: [{ name: 'Prodi', schemes: ['prodi'] }],
  win: { icon: '../app/assets/icon.png', artifactName: 'Prodi-Setup-${version}.${ext}' },
  nsis: { deleteAppDataOnUninstall: false },
  linux: {
    icon: '../app/assets/icon.png',
    executableName: 'prodi',
    category: 'Office',
    maintainer: 'Adam AlMajd',
    artifactName: 'Prodi-${version}-linux-${arch}.${ext}'
  }
};
