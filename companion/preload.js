// Bridge exposed to the wizard pages as window.FLIP2_NATIVE.
// Absent when the same pages run in a plain browser — every caller must
// feature-check, so the pages keep working standalone.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('FLIP2_NATIVE', {
  appVersion: function () { return ipcRenderer.invoke('app-version'); },
  nativePlatform: function () { return ipcRenderer.invoke('native-platform'); },
  udevStatus: function () { return ipcRenderer.invoke('udev-status'); },
  installUdev: function () { return ipcRenderer.invoke('install-udev'); },
  openVcomGuide: function () { return ipcRenderer.invoke('open-vcom-guide'); },
  openWindowsDeviceManager: function () { return ipcRenderer.invoke('open-windows-device-manager'); },
  fetchVcomDriver: function () { return ipcRenderer.invoke('fetch-vcom-driver'); },
  vcomDriverStatus: function () { return ipcRenderer.invoke('vcom-driver-status'); },
  // Read-only USB mode of the phone, for the rooting step's status panel.
  phoneState: function () { return ipcRenderer.invoke('phone-state'); },
  // Files step: reuse copies already on this PC, or fetch them in-app.
  localFiles: function () { return ipcRenderer.invoke('local-files'); },
  readLocal: function (id, index) { return ipcRenderer.invoke('read-local', id, index); },
  downloadFile: function (id) { return ipcRenderer.invoke('download-file', id); },
  // Return to factory: adb work the page cannot do (no SYNC RECV in its client).
  factoryIdentity: function () { return ipcRenderer.invoke('factory-identity'); },
  factoryBackupBoot: function () { return ipcRenderer.invoke('factory-backup-boot'); },
  factoryState: function (fingerprint) { return ipcRenderer.invoke('factory-state', fingerprint); },
  factoryListBackups: function () { return ipcRenderer.invoke('factory-list-backups'); },
  factoryReadBackup: function (dest) { return ipcRenderer.invoke('factory-read-backup', dest); },
  wizardHostAdbReady: function () { return ipcRenderer.invoke('wizard-host-adb-ready'); },
  wizardHostShell: function (payload) { return ipcRenderer.invoke('wizard-host-shell', payload); },
  wizardHostSetDeviceClipboard: function (payload) { return ipcRenderer.invoke('wizard-host-set-device-clipboard', payload); },
  wizardHostDevicePasteKey: function () { return ipcRenderer.invoke('wizard-host-device-paste-key'); },
  wizardHostPrepare: function () { return ipcRenderer.invoke('wizard-host-prepare'); },
  wizardHostPushOne: function (payload) { return ipcRenderer.invoke('wizard-host-push-one', payload); },
  wizardHostRunInstall: function (payload) { return ipcRenderer.invoke('wizard-host-run-install', payload); },
  wizardHostCleanup: function () { return ipcRenderer.invoke('wizard-host-cleanup'); },
  wizardHostFreeStorage: function (payload) { return ipcRenderer.invoke('wizard-host-free-storage', payload || {}); },
  wizardHostVerify: function (payload) { return ipcRenderer.invoke('wizard-host-verify', payload); },
  wizardHostWriteProfile: function (payload) { return ipcRenderer.invoke('wizard-host-write-profile', payload); },
  wizardHostReadFlipmouseSpeeds: function () { return ipcRenderer.invoke('wizard-host-read-flipmouse-speeds'); },
  wizardHostWriteFlipmouseSpeeds: function (payload) { return ipcRenderer.invoke('wizard-host-write-flipmouse-speeds', payload); },
  wizardHostInstallApk: function (payload) { return ipcRenderer.invoke('wizard-host-install-apk', payload); },
  wizardHostUninstallPackage: function (payload) { return ipcRenderer.invoke('wizard-host-uninstall-package', payload); },
  wizardHostRemoveModule: function (payload) { return ipcRenderer.invoke('wizard-host-remove-module', payload); },
  wizardHostSetDeviceOwner: function (payload) { return ipcRenderer.invoke('wizard-host-set-device-owner', payload); },
  wizardHostDropRootAdb: function (payload) { return ipcRenderer.invoke('wizard-host-drop-root-adb', payload); },
  personalBackupInfo: function () { return ipcRenderer.invoke('personal-backup-info'); },
  personalBackupContacts: function () { return ipcRenderer.invoke('personal-backup-contacts'); },
  personalBackupMessages: function () { return ipcRenderer.invoke('personal-backup-messages'); },
  personalBackupApps: function () { return ipcRenderer.invoke('personal-backup-apps'); },
  personalRestoreContacts: function (payload) { return ipcRenderer.invoke('personal-restore-contacts', payload); },
  personalRestoreMessages: function (payload) { return ipcRenderer.invoke('personal-restore-messages', payload); },
  personalRestoreApps: function () { return ipcRenderer.invoke('personal-restore-apps'); },
  backupLocationsGet: function () { return ipcRenderer.invoke('backup-locations-get'); },
  backupLocationsSet: function (patch) { return ipcRenderer.invoke('backup-locations-set', patch); },
  backupLocationsReset: function () { return ipcRenderer.invoke('backup-locations-reset'); },
  backupBrowse: function (payload) { return ipcRenderer.invoke('backup-browse', payload); },
  backupOpenFolder: function (which) { return ipcRenderer.invoke('backup-open-folder', which); },
  backupPickFolder: function (which) { return ipcRenderer.invoke('backup-pick-folder', which); },
  deviceShell: function (payload) { return ipcRenderer.invoke('device-shell', payload); },
  deviceInstallApk: function (payload) { return ipcRenderer.invoke('device-install-apk', payload); },
  deviceUninstallPackage: function (payload) { return ipcRenderer.invoke('device-uninstall-package', payload); },
  devicePushFile: function (payload) { return ipcRenderer.invoke('device-push-file', payload); },
  deviceScreencap: function () { return ipcRenderer.invoke('device-screencap'); },
  deviceKey: function (payload) { return ipcRenderer.invoke('device-key', payload); },
  bridgeMatrixHasLocalSecret: function () { return ipcRenderer.invoke('bridge-matrix-has-local-secret'); },
  bridgeMatrixRegisterUser: function (payload) { return ipcRenderer.invoke('bridge-matrix-register-user', payload); },
  bridgeMatrixLoadCreds: function () { return ipcRenderer.invoke('bridge-matrix-load-creds'); },
  bridgeMatrixPushCredsPhone: function (payload) { return ipcRenderer.invoke('bridge-matrix-push-creds-phone', payload); },
  bridgeMatrixExportLoginBackup: function (payload) { return ipcRenderer.invoke('bridge-matrix-export-login-backup', payload); },
  bridgeMatrixImportLoginBackup: function () { return ipcRenderer.invoke('bridge-matrix-import-login-backup'); },
  bridgeMatrixImportLoginBackupFromJson: function (payload) {
    return ipcRenderer.invoke('bridge-matrix-import-login-backup-from-json', payload);
  },
  bridgeFluffychatPushClientBackup: function () {
    return ipcRenderer.invoke('bridge-fluffychat-push-client-backup');
  },
  bridgeFluffychatPushClientBackupFromPath: function (payload) {
    return ipcRenderer.invoke('bridge-fluffychat-push-client-backup-from-path', payload);
  },
  bridgeFluffychatExportSessionDump: function (payload) {
    return ipcRenderer.invoke('bridge-fluffychat-export-session-dump', payload);
  },
  bridgeFluffychatPushSessionDumpPhone: function (payload) {
    return ipcRenderer.invoke('bridge-fluffychat-push-session-dump-phone', payload);
  },
  bridgeWhatsappQrProjector: function (payload) { return ipcRenderer.invoke('bridge-whatsapp-qr-projector', payload); },
});
