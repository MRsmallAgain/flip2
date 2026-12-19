// Unified messaging — FluffyChat + tier-2 bridges (defaults in bridge-defaults.js).
// Standalone in browser: copy buttons still work; phone actions need FLIP2_NATIVE.

var _bd = (typeof window !== 'undefined' && window.FLIP2_BRIDGE_DEFAULTS) || {};
var BRIDGES_CONFIG = {
  defaultHomeserver: _bd.homeserver || 'https://bridge.flip2burn.online',
  defaultTier: _bd.defaultTier != null ? _bd.defaultTier : 2,
  serverName: _bd.serverName || 'bridge.flip2burn.online',
  bots: _bd.bots || [
    { id: 'whatsapp', label: 'WhatsApp', mxid: '@whatsappbot:bridge.flip2burn.online', cmd: 'login qr' },
    { id: 'signal', label: 'Signal', mxid: '@signalbot:bridge.flip2burn.online', cmd: 'link' },
    { id: 'gvoice', label: 'Google Voice', mxid: '@gvoicebot:bridge.flip2burn.online', cmd: 'login' }
  ]
};

function bridgesTierVisible() {
  if (typeof PROFILES === 'undefined' || !PROFILES.data) return false;
  return PROFILES.isComponentIncluded('fluffychat') || PROFILES.selectedId === 'messaging';
}

function bridgesCopyText(text, msgElId) {
  if (!text) return;
  var msgEl = typeof msgElId === 'string' ? $(msgElId) : msgElId;
  function done(ok) {
    if (msgEl && typeof setStatus === 'function') {
      setStatus(msgEl.id || 'bridges-msg', ok ? 'Copied.' : 'Copy failed — select text manually.', ok ? 'ok' : 'wait');
    }
  }
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(function () { done(true); }).catch(function () { fallbackCopy(text, done); });
  } else {
    fallbackCopy(text, done);
  }
}

function fallbackCopy(text, done) {
  var ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.left = '-9999px';
  document.body.appendChild(ta);
  ta.select();
  try {
    document.execCommand('copy');
    done(true);
  } catch (e) {
    done(false);
  }
  document.body.removeChild(ta);
}

function bridgesHomeserverUrl() {
  var inp = $('bridges-homeserver');
  if (inp && inp.value.trim()) return inp.value.trim().replace(/\/$/, '');
  return BRIDGES_CONFIG.defaultHomeserver;
}

/** Push text to the phone clipboard over adb (Companion). Focus field on phone first. */
function bridgesPasteOnPhone(text, sendPaste, fieldFile) {
  var N = window.FLIP2_NATIVE;
  if (!N || !N.wizardHostSetDeviceClipboard) {
    setStatus('bridges-msg', 'Paste on phone needs Flip 2 Companion.', 'bad');
    return Promise.resolve();
  }
  if (!text) {
    setStatus('bridges-msg', 'Nothing to paste.', 'bad');
    return Promise.resolve();
  }
  setStatus('bridges-msg', 'Sending to phone clipboard…', 'wait');
  var clipPayload = { text: text, sendPaste: !!sendPaste };
  if (fieldFile) clipPayload.fieldFile = fieldFile;
  return N.wizardHostSetDeviceClipboard(clipPayload).then(function (r) {
    if (!r || !r.ok) {
      setStatus('bridges-msg', (r && r.error) || 'Phone clipboard failed.', 'bad');
      return;
    }
    var hint = r.hint || 'On phone: focus field → Paste.';
    if (r.clipboardFailed) {
      setStatus('bridges-msg', hint, 'wait');
    } else {
      setStatus('bridges-msg', hint, 'ok');
    }
  }).catch(function (e) {
    setStatus('bridges-msg', cleanErr(e), 'bad');
  });
}

function bridgesMatrixLocalpart(userIdOrText) {
  var text = String(userIdOrText || '').trim();
  if (!text) return '';
  var m = text.match(/^@([^:]+):/);
  if (m) return m[1];
  if (text.indexOf('@') === 0) return text.replace(/^@/, '').split(':')[0];
  return text;
}

function bridgesPasteHomeserverOnPhone() {
  bridgesPasteOnPhone(bridgesHomeserverUrl(), true, 'flip2-matrix-homeserver.txt');
}

/** FluffyChat usually wants localpart (alice), not @alice:server. */
function bridgesPasteUserOnPhone() {
  var mxid = $('bridges-creds-mxid');
  var full = mxid ? String(mxid.textContent || '').trim() : '';
  if (!full) {
    var un = $('bridges-username');
    full = un && un.value.trim() ? un.value.trim() : '';
  }
  if (!full) {
    setStatus('bridges-msg', 'Create an account or Show last saved first.', 'bad');
    return;
  }
  var localpart = bridgesMatrixLocalpart(full);
  if (!localpart) {
    setStatus('bridges-msg', 'No username to paste.', 'bad');
    return;
  }
  bridgesPasteOnPhone(localpart, true, 'flip2-matrix-username.txt');
}

function bridgesPasteFullMxidOnPhone() {
  var mxid = $('bridges-creds-mxid');
  var text = mxid ? String(mxid.textContent || '').trim() : '';
  if (!text) {
    setStatus('bridges-msg', 'Create an account first.', 'bad');
    return;
  }
  bridgesPasteOnPhone(text, true, 'flip2-matrix-mxid.txt');
}

function bridgesPastePasswordOnPhone() {
  var pass = $('bridges-creds-pass');
  var text = pass ? String(pass.textContent || '').trim() : '';
  if (!text) {
    setStatus('bridges-msg', 'No password yet — create an account first.', 'bad');
    return;
  }
  bridgesPasteOnPhone(text, true, 'flip2-matrix-password.txt');
}

function bridgesSigninAssisted() {
  var N = window.FLIP2_NATIVE;
  if (!N || !N.wizardHostShell || !N.wizardHostSetDeviceClipboard) {
    setStatus('bridges-msg', 'Assisted sign-in needs Flip 2 Companion.', 'bad');
    return;
  }
  setStatus('bridges-msg', 'Opening FluffyChat and copying homeserver to phone…', 'wait');
  N.wizardHostShell({ cmd: bridgesLaunchFluffychatShell(), timeoutMs: 20000 }).then(function (r) {
    if (!r || r.ok === false) {
      setStatus('bridges-msg', 'Could not open FluffyChat — Apply fluffychat first.', 'bad');
      return;
    }
    return N.wizardHostSetDeviceClipboard({
      text: bridgesHomeserverUrl(),
      sendPaste: false
    });
  }).then(function (r) {
    if (!r) return;
    if (!r.ok) {
      setStatus('bridges-msg', (r && r.error) || 'Clipboard failed.', 'bad');
      return;
    }
    setStatus('bridges-msg',
      'FluffyChat open. D-pad to homeserver field → Paste homeserver on phone; then user and password fields.',
      'ok');
  }).catch(function (e) {
    setStatus('bridges-msg', cleanErr(e), 'bad');
  });
}

var FLUFFY_PKG = 'chat.fluffy.fluffychat';

/** Launch FluffyChat — monkey uses LAUNCHER; Flutter has no .MainActivity. */
function bridgesLaunchFluffychatShell() {
  var p = FLUFFY_PKG;
  return 'monkey -p ' + p + ' -c android.intent.category.LAUNCHER 1';
}

function bridgesOpenFluffySignIn() {
  var N = window.FLIP2_NATIVE;
  if (!N || !N.wizardHostShell) {
    setStatus('bridges-msg', 'Phone actions need Flip 2 Companion.', 'bad');
    return;
  }
  setStatus('bridges-msg', 'Opening FluffyChat on phone…', 'wait');
  N.wizardHostShell({ cmd: bridgesLaunchFluffychatShell(), timeoutMs: 20000 }).then(function (r) {
    if (!r || r.ok === false) {
      setStatus('bridges-msg', 'Could not open FluffyChat — install it first.', 'bad');
      return;
    }
    var out = String((r && r.stdout) || '').trim();
    if (/Error|does not exist|Unable to resolve/i.test(out)) {
      setStatus('bridges-msg', 'FluffyChat not installed or no launcher — Apply fluffychat first. ' + out.slice(0, 120), 'bad');
      return;
    }
    setStatus('bridges-msg',
      'FluffyChat should be on screen. Homeserver: ' + bridgesHomeserverUrl() + ' — D-pad to Sign in.',
      'ok');
  }).catch(function (e) {
    setStatus('bridges-msg', cleanErr(e), 'bad');
  });
}

function bridgesOpenBotDm(mxid) {
  var N = window.FLIP2_NATIVE;
  if (!N || !N.wizardHostShell) {
    setStatus('bridges-msg', 'Companion required for phone open. MXID copied to clipboard if you use Copy.', 'wait');
    bridgesCopyText(mxid, 'bridges-msg');
    return;
  }
  setStatus('bridges-msg', 'Opening FluffyChat…', 'wait');
  var user = encodeURIComponent(mxid);
  var script =
    'am start -a android.intent.action.VIEW -d "matrix:u/' + user + '" 2>&1 || ' +
    bridgesLaunchFluffychatShell();
  N.wizardHostShell({ cmd: script, timeoutMs: 15000 }).then(function () {
    setStatus('bridges-msg', 'Start a chat with ' + mxid + ' if no room opened; send: ' +
      (BRIDGES_CONFIG.bots.find(function (b) { return b.mxid === mxid; }) || {}).cmd + '.', 'ok');
  }).catch(function (e) {
    setStatus('bridges-msg', cleanErr(e), 'bad');
  });
}

function bridgesSyncSecretUi() {
  var N = window.FLIP2_NATIVE;
  var manual = $('bridges-secret-manual');
  var wrap = $('bridges-secret-wrap');
  var hint = $('bridges-secret-hint');
  if (!hint) return;
  if (!N || !N.bridgeMatrixHasLocalSecret) {
    hint.textContent = 'Matrix registration needs Flip 2 Companion — paste registration secret manually if needed.';
    if (wrap) wrap.classList.remove('hidden');
    if (manual) manual.checked = true;
    return;
  }
  N.bridgeMatrixHasLocalSecret().then(function (r) {
    if (!r || !r.ok) return;
    if (r.hasSecret && manual && !manual.checked) {
      hint.textContent = 'Using registration secret from pipeline/bridge-kit/.env on this PC.';
      if (wrap) wrap.classList.add('hidden');
    } else if (manual && manual.checked) {
      hint.textContent = 'Paste SYNAPSE_REGISTRATION_SHARED_SECRET from VPS .env (not admin password).';
      if (wrap) wrap.classList.remove('hidden');
    } else {
      hint.textContent = 'No local .env — paste secret or run flip2 bridges rotate-creds.';
      if (wrap) wrap.classList.remove('hidden');
    }
  }).catch(function () { /* ignore */ });
}

function bridgesLastCreds() {
  return bridgesLastCreds._data || null;
}

function bridgesShowCreds(result) {
  var box = $('bridges-creds');
  if (!box || !result) return;
  var mxid = $('bridges-creds-mxid');
  var pass = $('bridges-creds-pass');
  if (mxid) mxid.textContent = result.userId || '';
  if (pass) pass.textContent = result.password || '';
  box.classList.remove('hidden');
  bridgesLastCreds._data = {
    userId: result.userId,
    password: result.password,
    homeserverUrl: result.homeserverUrl
  };
  var waPass = $('bridges-wa-password');
  if (waPass && result.password) waPass.value = result.password;
  var hs = $('bridges-homeserver');
  if (hs && result.homeserverUrl && !hs.dataset.touched) hs.value = result.homeserverUrl;
  var uname = $('bridges-username');
  if (uname && result.username) uname.value = result.username;
  else if (uname && result.userId) {
    var m = String(result.userId).match(/^@([^:]+):/);
    if (m) uname.value = m[1];
  }
}

function bridgesRecallSavedCreds() {
  var N = window.FLIP2_NATIVE;
  if (!N || !N.bridgeMatrixLoadCreds) {
    setStatus('bridges-msg', 'Recall needs Flip 2 Companion.', 'bad');
    return;
  }
  setStatus('bridges-msg', 'Loading saved account…', 'wait');
  N.bridgeMatrixLoadCreds().then(function (r) {
    if (!r || !r.ok || !r.creds) {
      setStatus('bridges-msg', 'No Matrix account saved on this PC yet — create one, or the first create was before this build.', 'bad');
      return;
    }
    bridgesShowCreds(r.creds);
    setStatus('bridges-msg', 'Restored from Companion userData — password is visible again. Delete after sign-in.', 'ok');
  }).catch(function (e) {
    setStatus('bridges-msg', cleanErr(e), 'bad');
  });
}

function bridgesLoginPayloadFromUi() {
  var creds = bridgesLastCreds();
  var passEl = $('bridges-creds-pass');
  var mxidEl = $('bridges-creds-mxid');
  var pass = (passEl && passEl.textContent && String(passEl.textContent).trim()) ||
    (creds && creds.password) || '';
  var userId = (mxidEl && mxidEl.textContent && String(mxidEl.textContent).trim()) ||
    (creds && creds.userId) || '';
  if (!pass || !userId) return null;
  return {
    userId: userId,
    password: pass,
    homeserverUrl: bridgesHomeserverUrl(),
    username: bridgesMatrixLocalpart(userId)
  };
}

function bridgesPushCredsFileToPhone() {
  var N = window.FLIP2_NATIVE;
  if (!N || !N.bridgeMatrixPushCredsPhone) {
    setStatus('bridges-msg', 'Push to phone needs Flip 2 Companion.', 'bad');
    return;
  }
  var payload = bridgesLoginPayloadFromUi();
  if (!payload) {
    setStatus('bridges-msg', 'Show last saved or create an account so password and MXID appear above.', 'bad');
    return;
  }
  setStatus('bridges-msg', 'Writing login file to phone Download (mkdir + verify)…', 'wait');
  N.bridgeMatrixPushCredsPhone(payload).then(function (r) {
    if (!r || !r.ok) {
      setStatus('bridges-msg', (r && r.error) || 'Push failed.', 'bad');
      return;
    }
    var msg = r.hint || 'File on phone Download — open in Material Files.';
    if (r.verified) msg += ' Push verified on device.';
    setStatus('bridges-msg', msg, 'ok');
  }).catch(function (e) {
    setStatus('bridges-msg', cleanErr(e), 'bad');
  });
}

function bridgesExportLoginBackup() {
  var N = window.FLIP2_NATIVE;
  if (!N || !N.bridgeMatrixExportLoginBackup) {
    setStatus('bridges-msg', 'Export needs Flip 2 Companion.', 'bad');
    return;
  }
  var payload = bridgesLoginPayloadFromUi();
  setStatus('bridges-msg', 'Choose where to save the backup file…', 'wait');
  N.bridgeMatrixExportLoginBackup(payload || {}).then(function (r) {
    if (r && r.canceled) {
      setStatus('bridges-msg', 'Export canceled.', 'wait');
      return;
    }
    if (!r || !r.ok) {
      setStatus('bridges-msg', (r && r.error) || 'Export failed.', 'bad');
      return;
    }
    if (r.creds) bridgesShowCreds(r.creds);
    setStatus('bridges-msg', (r.hint || 'Backup saved.') + (r.path ? ' ' + r.path : ''), 'ok');
  }).catch(function (e) {
    setStatus('bridges-msg', cleanErr(e), 'bad');
  });
}

function bridgesApplyImportedBackupResult(r) {
  if (r && r.canceled) {
    setStatus('bridges-msg', 'Restore canceled.', 'wait');
    return;
  }
  if (!r || !r.ok) {
    setStatus('bridges-msg', (r && r.error) || 'Restore failed.', 'bad');
    return;
  }
  if (r.creds) bridgesShowCreds(r.creds);
  var credsBox = $('bridges-creds');
  if (credsBox) credsBox.classList.remove('hidden');
  setStatus('bridges-msg', r.hint || 'Restored from backup.', 'ok');
}

function bridgesImportBackupFromJsonText(jsonText, fileName) {
  var N = window.FLIP2_NATIVE;
  if (!N || !N.bridgeMatrixImportLoginBackupFromJson) {
    setStatus('bridges-msg', 'Restore needs Flip 2 Companion (restart app after update).', 'bad');
    return Promise.resolve();
  }
  setStatus('bridges-msg', 'Reading backup…', 'wait');
  return N.bridgeMatrixImportLoginBackupFromJson({
    jsonText: jsonText,
    fileName: fileName || ''
  }).then(bridgesApplyImportedBackupResult).catch(function (e) {
    setStatus('bridges-msg', cleanErr(e), 'bad');
  });
}

function bridgesPickMatrixBackupFile() {
  var input = $('bridges-import-file-input');
  if (!input) {
    input = document.createElement('input');
    input.type = 'file';
    input.id = 'bridges-import-file-input';
    input.accept = '.json,application/json';
    input.className = 'hidden';
    input.style.display = 'none';
    document.body.appendChild(input);
    input.addEventListener('change', function () {
      var file = input.files && input.files[0];
      input.value = '';
      if (!file) {
        setStatus('bridges-msg', 'Restore canceled.', 'wait');
        return;
      }
      var reader = new FileReader();
      reader.onload = function () {
        bridgesImportBackupFromJsonText(String(reader.result || ''), file.name);
      };
      reader.onerror = function () {
        setStatus('bridges-msg', 'Could not read file.', 'bad');
      };
      reader.readAsText(file);
    });
  }
  setStatus('bridges-msg', 'Choose your .json backup file…', 'wait');
  input.click();
}

function bridgesImportLoginBackup() {
  var N = window.FLIP2_NATIVE;
  if (!N) {
    setStatus('bridges-msg', 'Restore needs Flip 2 Companion.', 'bad');
    return;
  }
  if (!N.bridgeMatrixImportLoginBackupFromJson && !N.bridgeMatrixImportLoginBackup) {
    setStatus('bridges-msg', 'Restore needs Flip 2 Companion — quit and reopen after update.', 'bad');
    return;
  }
  bridgesPickMatrixBackupFile();
}

function bridgesPushFluffychatClientBackup() {
  var N = window.FLIP2_NATIVE;
  if (!N || !N.bridgeFluffychatPushClientBackup) {
    setStatus('bridges-msg', 'Push FluffyChat backup needs Flip 2 Companion (quit and reopen after update).', 'bad');
    return;
  }
  setStatus('bridges-msg', 'Choose FluffyChat native client backup on this PC…', 'wait');
  N.bridgeFluffychatPushClientBackup().then(function (r) {
    if (r && r.canceled) {
      setStatus('bridges-msg', 'Canceled.', 'wait');
      return;
    }
    if (!r || !r.ok) {
      if (r && r.useFilePickerFallback) {
        bridgesPickFluffychatClientBackupFile();
        return;
      }
      setStatus('bridges-msg', (r && r.error) || 'Push failed.', 'bad');
      return;
    }
    var msg = r.hint || 'Backup on phone Download.';
    if (r.verified) msg += ' Verified on device.';
    setStatus('bridges-msg', msg, 'ok');
  }).catch(function (e) {
    setStatus('bridges-msg', cleanErr(e), 'bad');
  });
}

function bridgesPickFluffychatClientBackupFile() {
  var N = window.FLIP2_NATIVE;
  if (!N || !N.bridgeFluffychatPushClientBackupFromPath) {
    setStatus('bridges-msg', 'Push needs Flip 2 Companion.', 'bad');
    return;
  }
  var input = $('bridges-fluffy-backup-input');
  if (!input) {
    input = document.createElement('input');
    input.type = 'file';
    input.id = 'bridges-fluffy-backup-input';
    input.accept = '.json,.txt,.bin,.fc,application/json';
    input.className = 'hidden';
    input.style.display = 'none';
    document.body.appendChild(input);
    input.addEventListener('change', function () {
      var file = input.files && input.files[0];
      input.value = '';
      if (!file) {
        setStatus('bridges-msg', 'Canceled.', 'wait');
        return;
      }
      if (!window.FLIP2_NATIVE || !window.FLIP2_NATIVE.bridgeFluffychatPushClientBackupFromPath) {
        setStatus('bridges-msg', 'Push needs Flip 2 Companion.', 'bad');
        return;
      }
      setStatus('bridges-msg', 'Reading backup and pushing to phone…', 'wait');
      var reader = new FileReader();
      reader.onload = function () {
        var bytes = reader.result;
        if (!bytes || !(bytes instanceof ArrayBuffer)) {
          setStatus('bridges-msg', 'Could not read file.', 'bad');
          return;
        }
        var b64 = '';
        var u8 = new Uint8Array(bytes);
        var chunk = 0x8000;
        for (var i = 0; i < u8.length; i += chunk) {
          b64 += String.fromCharCode.apply(null, u8.subarray(i, i + chunk));
        }
        b64 = btoa(b64);
        var remoteBasename = (file.name || 'fluffychat-client-backup.json').replace(/[^a-zA-Z0-9._-]/g, '') || 'fluffychat-client-backup.json';
        window.FLIP2_NATIVE.devicePushFile({
          name: remoteBasename,
          dataBase64: b64
        }).then(function (pr) {
          if (!pr || pr.code !== 0) {
            setStatus('bridges-msg', (pr && pr.text) || 'adb push failed.', 'bad');
            return;
          }
          setStatus(
            'bridges-msg',
            'On the Flip: FluffyChat sign-in → Restore backup / Hydrate → Download → ' +
              remoteBasename,
            'ok'
          );
        }).catch(function (e) {
          setStatus('bridges-msg', cleanErr(e), 'bad');
        });
      };
      reader.onerror = function () {
        setStatus('bridges-msg', 'Could not read file.', 'bad');
      };
      reader.readAsArrayBuffer(file);
    });
  }
  setStatus('bridges-msg', 'Choose FluffyChat session dump…', 'wait');
  input.click();
}

function bridgesFluffychatEmitRequiresNative(methodName) {
  var N = window.FLIP2_NATIVE;
  if (!N || !N[methodName]) {
    setStatus(
      'bridges-msg',
      'FluffyChat session emit needs Flip 2 Companion (quit and reopen after update).',
      'bad'
    );
    return null;
  }
  return N;
}

function bridgesExportFluffychatSessionDump() {
  var N = bridgesFluffychatEmitRequiresNative('bridgeFluffychatExportSessionDump');
  if (!N) return;
  var payload = bridgesLoginPayloadFromUi();
  if (!payload) {
    setStatus('bridges-msg', 'Show last saved or create an account so password and MXID appear above.', 'bad');
    return;
  }
  setStatus('bridges-msg', 'Logging in and building FluffyChat Hydrate file…', 'wait');
  N.bridgeFluffychatExportSessionDump(payload).then(function (r) {
    if (r && r.canceled) {
      setStatus('bridges-msg', 'Save canceled.', 'wait');
      return;
    }
    if (!r || !r.ok) {
      setStatus('bridges-msg', (r && r.error) || 'Export failed.', 'bad');
      return;
    }
    setStatus('bridges-msg', (r.hint || 'Saved.') + (r.path ? ' ' + r.path : ''), 'ok');
  }).catch(function (e) {
    setStatus('bridges-msg', cleanErr(e), 'bad');
  });
}

function bridgesPushFluffychatSessionDump() {
  var N = bridgesFluffychatEmitRequiresNative('bridgeFluffychatPushSessionDumpPhone');
  if (!N) return;
  var payload = bridgesLoginPayloadFromUi();
  if (!payload) {
    setStatus('bridges-msg', 'Show last saved or create an account so password and MXID appear above.', 'bad');
    return;
  }
  setStatus('bridges-msg', 'Login + push FluffyChat bundle to phone Download…', 'wait');
  N.bridgeFluffychatPushSessionDumpPhone(payload).then(function (r) {
    if (!r || !r.ok) {
      setStatus('bridges-msg', (r && r.error) || 'Push failed.', 'bad');
      return;
    }
    var msg = r.hint || 'Bundle on phone Download.';
    if (r.verified) msg += ' Verified on device.';
    setStatus('bridges-msg', msg, 'ok');
  }).catch(function (e) {
    setStatus('bridges-msg', cleanErr(e), 'bad');
  });
}

function bridgesWhatsappQrProjector() {
  var N = window.FLIP2_NATIVE;
  if (!N || !N.bridgeWhatsappQrProjector) {
    setStatus('bridges-msg', 'WhatsApp QR needs Flip 2 Companion.', 'bad');
    return;
  }
  var creds = bridgesLastCreds();
  var userId = creds && creds.userId ? creds.userId : '';
  var password = ($('bridges-wa-password') && $('bridges-wa-password').value) ||
    (creds && creds.password) || '';
  if (!userId) {
    var uname = ($('bridges-username') && $('bridges-username').value.trim()) || '';
    if (uname) {
      try {
        userId = '@' + uname + ':' + new URL(bridgesHomeserverUrl()).hostname;
      } catch (_e) {
        userId = '@' + uname + ':' + (BRIDGES_CONFIG.serverName || 'bridge.flip2burn.online');
      }
    }
  }
  if (!password) {
    setStatus('bridges-msg', 'Enter Matrix password (create account or type above).', 'bad');
    return;
  }
  if (!userId) {
    setStatus('bridges-msg', 'Create a Matrix account first or set username.', 'bad');
    return;
  }
  var btn = $('bridges-wa-qr');
  var display = $('bridges-wa-qr-display');
  var img = $('bridges-wa-qr-img');
  var hint = $('bridges-wa-qr-hint');
  if (btn) btn.disabled = true;
  if (display) display.classList.add('hidden');
  setStatus('bridges-msg', 'Logging in and asking bridge for QR (up to ~2 min)…', 'wait');
  N.bridgeWhatsappQrProjector({
    homeserverUrl: bridgesHomeserverUrl(),
    userId: userId,
    password: password,
    timeoutMs: 120000
  }).then(function (r) {
    if (btn) btn.disabled = false;
    if (!r || !r.ok) {
      setStatus('bridges-msg', (r && r.error) || 'WhatsApp QR failed.', 'bad');
      return;
    }
    if (img && r.qrDataUrl) img.src = r.qrDataUrl;
    if (hint) hint.textContent = r.hint || 'Scan with smartphone WhatsApp.';
    if (display) display.classList.remove('hidden');
    setStatus('bridges-msg', 'QR ready — scan with your phone WhatsApp.', 'ok');
  }).catch(function (e) {
    if (btn) btn.disabled = false;
    setStatus('bridges-msg', cleanErr(e), 'bad');
  });
}

function bridgesCreateMatrixAccount() {
  var N = window.FLIP2_NATIVE;
  if (!N || !N.bridgeMatrixRegisterUser) {
    setStatus('bridges-msg', 'Create account needs Flip 2 Companion.', 'bad');
    return;
  }
  var username = ($('bridges-username') && $('bridges-username').value.trim()) || '';
  if (!username) {
    setStatus('bridges-msg', 'Enter a username (localpart).', 'bad');
    return;
  }
  var payload = {
    homeserverUrl: bridgesHomeserverUrl(),
    username: username,
    password: ($('bridges-password') && $('bridges-password').value) || ''
  };
  if ($('bridges-secret-manual') && $('bridges-secret-manual').checked) {
    payload.registrationSharedSecret = ($('bridges-reg-secret') && $('bridges-reg-secret').value.trim()) || '';
  }
  var btn = $('bridges-create-account');
  if (btn) btn.disabled = true;
  setStatus('bridges-msg', 'Creating Matrix user…', 'wait');
  N.bridgeMatrixRegisterUser(payload).then(function (r) {
    if (btn) btn.disabled = false;
    if (!r || !r.ok) {
      var err = (r && r.error) || 'Registration failed.';
      if (r && r.usernameTaken) {
        err += ' Try Show last saved on this PC if this was your account, or pick a new username.';
      }
      setStatus('bridges-msg', err, 'bad');
      return;
    }
    bridgesShowCreds(r);
    setStatus('bridges-msg', 'Account created — sign in on Flip with password above, then Open sign-in.', 'ok');
  }).catch(function (e) {
    if (btn) btn.disabled = false;
    setStatus('bridges-msg', cleanErr(e), 'bad');
  });
}

function syncBridgesPanel() {
  var panel = $('bridges-panel');
  if (!panel) return;
  panel.classList.toggle('hidden', !bridgesTierVisible());
  var hs = $('bridges-homeserver');
  if (hs && !hs.dataset.touched) hs.value = BRIDGES_CONFIG.defaultHomeserver;
  bridgesSyncSecretUi();
}

function initBridges() {
  if (!$('bridges-panel') || initBridges.bound) return;
  initBridges.bound = true;

  var hs = $('bridges-homeserver');
  if (hs) {
    hs.addEventListener('input', function () { hs.dataset.touched = '1'; });
  }
  $('bridges-copy-hs') && $('bridges-copy-hs').addEventListener('click', function () {
    bridgesCopyText(bridgesHomeserverUrl(), 'bridges-msg');
  });
  $('bridges-paste-hs-on-phone') && $('bridges-paste-hs-on-phone').addEventListener('click', bridgesPasteHomeserverOnPhone);
  $('bridges-open-signin') && $('bridges-open-signin').addEventListener('click', bridgesOpenFluffySignIn);
  $('bridges-paste-user-on-phone') && $('bridges-paste-user-on-phone').addEventListener('click', bridgesPasteUserOnPhone);
  $('bridges-paste-mxid-on-phone') && $('bridges-paste-mxid-on-phone').addEventListener('click', bridgesPasteFullMxidOnPhone);
  $('bridges-paste-pass-on-phone') && $('bridges-paste-pass-on-phone').addEventListener('click', bridgesPastePasswordOnPhone);
  $('bridges-signin-assisted') && $('bridges-signin-assisted').addEventListener('click', bridgesSigninAssisted);
  $('bridges-create-account') && $('bridges-create-account').addEventListener('click', bridgesCreateMatrixAccount);
  $('bridges-recall-creds') && $('bridges-recall-creds').addEventListener('click', bridgesRecallSavedCreds);
  $('bridges-export-backup') && $('bridges-export-backup').addEventListener('click', bridgesExportLoginBackup);
  $('bridges-import-backup') && $('bridges-import-backup').addEventListener('click', bridgesImportLoginBackup);
  $('bridges-push-fluffy-backup') && $('bridges-push-fluffy-backup').addEventListener('click', bridgesPushFluffychatClientBackup);
  $('bridges-export-fluffy-session') && $('bridges-export-fluffy-session').addEventListener('click', bridgesExportFluffychatSessionDump);
  $('bridges-push-fluffy-session') && $('bridges-push-fluffy-session').addEventListener('click', bridgesPushFluffychatSessionDump);
  $('bridges-push-creds-phone') && $('bridges-push-creds-phone').addEventListener('click', bridgesPushCredsFileToPhone);
  $('bridges-wa-qr') && $('bridges-wa-qr').addEventListener('click', bridgesWhatsappQrProjector);
  $('bridges-secret-manual') && $('bridges-secret-manual').addEventListener('change', bridgesSyncSecretUi);
  $('bridges-copy-pass') && $('bridges-copy-pass').addEventListener('click', function () {
    var el = $('bridges-creds-pass');
    if (el) bridgesCopyText(el.textContent, 'bridges-msg');
  });
  $('bridges-copy-creds') && $('bridges-copy-creds').addEventListener('click', function () {
    var mxid = $('bridges-creds-mxid');
    var pass = $('bridges-creds-pass');
    var hs = bridgesHomeserverUrl();
    if (!mxid || !pass) return;
    bridgesCopyText(
      'Homeserver: ' + hs + '\nUser: ' + mxid.textContent + '\nPassword: ' + pass.textContent,
      'bridges-msg'
    );
  });
  bridgesSyncSecretUi();

  var tier = $('bridges-tier');
  if (tier) {
    tier.value = String(BRIDGES_CONFIG.defaultTier);
    tier.addEventListener('change', function () {
      var note = $('bridges-tier-note');
      if (!note) return;
      if (tier.value === '1') {
        note.textContent = 'Tier 1: Beeper on-device where offered; Flip2 v1 usually needs tier 2.';
      } else if (tier.value === '3') {
        note.textContent = 'Tier 3: homelab bridge kit — set homeserver URL to your LAN/Tailscale host.';
      } else {
        note.textContent = 'Tier 2 (default): VPS at bridge.flip2burn.online — WA, Signal, GV via mautrix.';
      }
    });
    tier.dispatchEvent(new Event('change'));
  }

  var list = $('bridges-bot-list');
  if (list) {
    list.textContent = '';
    BRIDGES_CONFIG.bots.forEach(function (bot) {
      var row = document.createElement('div');
      row.className = 'bridges-bot-row';
      var title = document.createElement('strong');
      title.textContent = bot.label;
      row.appendChild(title);
      var code = document.createElement('code');
      code.className = 'bridges-mxid';
      code.textContent = ' ' + bot.mxid;
      row.appendChild(code);
      var hint = document.createElement('span');
      hint.className = 'note';
      hint.textContent = ' — in room, send: ' + bot.cmd;
      row.appendChild(hint);
      var actions = document.createElement('div');
      actions.className = 'bridges-bot-actions';
      var copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'small ghost';
      copyBtn.textContent = 'Copy MXID';
      copyBtn.addEventListener('click', function () { bridgesCopyText(bot.mxid, 'bridges-msg'); });
      var dmBtn = document.createElement('button');
      dmBtn.type = 'button';
      dmBtn.className = 'small';
      dmBtn.textContent = 'Open on phone';
      dmBtn.addEventListener('click', function () { bridgesOpenBotDm(bot.mxid); });
      actions.appendChild(copyBtn);
      actions.appendChild(dmBtn);
      row.appendChild(actions);
      list.appendChild(row);
    });
  }

  if (typeof PROFILES !== 'undefined' && PROFILES.onChange) {
    PROFILES.onChange(syncBridgesPanel);
  }
  syncBridgesPanel();
}
