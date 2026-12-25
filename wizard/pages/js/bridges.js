// Unified messaging — FluffyChat + tier-2 bridges (defaults in bridge-defaults.js).
// Standalone in browser: copy buttons still work; phone actions need FLIP2_NATIVE.

var _bd = (typeof window !== 'undefined' && window.FLIP2_BRIDGE_DEFAULTS) || {};
var _allBots = _bd.bots || [
  { id: 'whatsapp', label: 'WhatsApp', mxid: '@whatsappbot:bridge.flip2burn.online', cmd: 'login qr' },
  { id: 'signal', label: 'Signal', mxid: '@signalbot:bridge.flip2burn.online', cmd: 'link' },
  { id: 'gvoice', label: 'Google Voice', mxid: '@gvoicebot:bridge.flip2burn.online', cmd: 'login' }
];
/** Wizard ships WhatsApp only; Signal/GV tabled in UI. */
var BRIDGES_WIZARD_ENABLE_EXTRA_BRIDGES = false;
var BRIDGES_CONFIG = {
  defaultHomeserver: _bd.homeserver || 'https://bridge.flip2burn.online',
  defaultTier: _bd.defaultTier != null ? _bd.defaultTier : 2,
  serverName: _bd.serverName || 'bridge.flip2burn.online',
  bots: BRIDGES_WIZARD_ENABLE_EXTRA_BRIDGES
    ? _allBots
    : _allBots.filter(function (b) { return b.id === 'whatsapp'; })
};

function bridgesTierVisible() {
  return false;
}

function bridgesEl(id) {
  if (typeof $ === 'function') return $(id);
  return document.getElementById(id);
}

/** Account / registration feedback stays next to step 2 buttons (bottom #bridges-msg is easy to miss). */
function bridgesSetMsg(text, cls) {
  var account = bridgesEl('bridges-msg-account');
  var bottom = bridgesEl('bridges-msg');
  if (account && typeof setStatus === 'function') {
    setStatus('bridges-msg-account', text, cls);
  } else if (account) {
    account.textContent = text;
    account.className = 'status bridges-status' + (cls ? ' ' + cls : '');
  }
  if (bottom && typeof setStatus === 'function') {
    setStatus('bridges-msg', text, cls);
  }
}

function bridgesSetStep3Msg(text, cls) {
  var step3 = bridgesEl('bridges-msg-step3');
  var bottom = bridgesEl('bridges-msg');
  if (step3 && typeof setStatus === 'function') {
    setStatus('bridges-msg-step3', text, cls);
  } else if (step3) {
    step3.textContent = text;
    step3.className = 'status bridges-status bridges-step-status' + (cls ? ' ' + cls : '');
  }
  if (bottom && typeof setStatus === 'function') {
    setStatus('bridges-msg', text, cls);
  }
}

function bridgesSetStep4Msg(text, cls) {
  var step4 = bridgesEl('bridges-msg-step4');
  var bottom = bridgesEl('bridges-msg');
  if (step4 && typeof setStatus === 'function') {
    setStatus('bridges-msg-step4', text, cls);
  } else if (step4) {
    step4.textContent = text;
    step4.className = 'status bridges-status bridges-step-status' + (cls ? ' ' + cls : '');
  }
  if (bottom && typeof setStatus === 'function') {
    setStatus('bridges-msg', text, cls);
  }
}

function bridgesFormatBootstrapError(r) {
  var err = (r && r.error) || (r && r.hint) || 'Could not start bridge chats.';
  if (r && r.results && r.results.length) {
    var failed = r.results.filter(function (x) { return !x.ok; });
    if (failed.length) {
      err += ' ' + failed.map(function (f) { return f.id + (f.error ? ': ' + f.error : ''); }).join('; ');
    }
  }
  return err;
}

/** opts.autoAfterHydrate: true after step3 file push — softer copy on step3 + step4. */
function bridgesRunBootstrapBots(payload, opts) {
  opts = opts || {};
  var btn = bridgesEl('bridges-bootstrap-bots');
  if (!opts.skipButtonGuard && btn && btn.disabled) {
    return Promise.resolve({ ok: false, skipped: true });
  }
  if (!payload) {
    var msg = 'Finish step 2 first — your account and password must show above.';
    bridgesSetStep4Msg(msg, 'bad');
    return Promise.resolve({ ok: false, error: msg });
  }
  if (typeof bridgesBrowserBootstrapBots !== 'function') {
    var loadErr = 'Hard-refresh the page — bridge chat starter failed to load.';
    bridgesSetStep4Msg(loadErr, 'bad');
    return Promise.resolve({ ok: false, error: loadErr });
  }
  if (btn && !opts.skipButtonGuard) btn.disabled = true;
  if (opts.autoAfterHydrate) {
    bridgesSetStep4Msg('Starting WhatsApp bridge chat…', 'wait');
  } else {
    bridgesSetStep4Msg('Opening WhatsApp bridge chat…', 'wait');
  }
  return bridgesBrowserBootstrapBots(payload).then(function (r) {
    if (btn && !opts.skipButtonGuard) btn.disabled = false;
    if (!r || !r.ok) {
      var err = bridgesFormatBootstrapError(r || {});
      bridgesSetStep4Msg(err, 'bad');
      if (opts.autoAfterHydrate) {
        bridgesSetStep3Msg(
          'Sign-in file is on the phone. Bridge chats did not all start — use step 4 below to retry.',
          'wait'
        );
      }
      return r || { ok: false, error: err };
    }
    var okMsg = r.hint || 'Bridge chats started — open FluffyChat on the Flip.';
    bridgesSetStep4Msg(okMsg, 'ok');
    if (opts.autoAfterHydrate) {
      bridgesSetStep3Msg(
        'Sign-in file is on the phone. Step 4: bridge chats are ready in FluffyChat after you Hydrate.',
        'ok'
      );
    }
    return r;
  }).catch(function (e) {
    if (btn && !opts.skipButtonGuard) btn.disabled = false;
    bridgesSetStep4Msg(cleanErr(e), 'bad');
    if (opts.autoAfterHydrate) {
      bridgesSetStep3Msg('Sign-in file is on the phone. Use step 4 “Start all bridge chats” if needed.', 'wait');
    }
    return { ok: false, error: cleanErr(e) };
  });
}

function bridgesBootstrapBotsClick() {
  bridgesRunBootstrapBots(bridgesLoginPayloadFromUi(), {});
}

function bridgesAutoBootstrapAfterHydratePush(payload, step3OkHint) {
  if (step3OkHint) bridgesSetStep3Msg(step3OkHint, 'ok');
  if (!BRIDGES_WIZARD_ENABLE_EXTRA_BRIDGES) {
    bridgesSetStep4Msg(
      'Next: step 4 — Show WhatsApp QR and scan with your smartphone. Then open FluffyChat on the Flip (see “Using WhatsApp on the Flip” below).',
      'ok'
    );
    return;
  }
  bridgesRunBootstrapBots(payload, { autoAfterHydrate: true, skipButtonGuard: true });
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
    setStatus('bridges-msg', 'Paste on the phone needs Flip 2 Companion with USB debugging on.', 'bad');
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
    setStatus('bridges-msg', 'Create an account or load one saved on this PC first (step 1).', 'bad');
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
    setStatus('bridges-msg', 'Opening apps on the phone needs Flip 2 Companion.', 'bad');
    return;
  }
  setStatus('bridges-msg', 'Opening FluffyChat on phone…', 'wait');
  N.wizardHostShell({ cmd: bridgesLaunchFluffychatShell(), timeoutMs: 20000 }).then(function (r) {
    if (!r || r.ok === false) {
      setStatus('bridges-msg', 'FluffyChat is missing — include it in your profile and run Set up first.', 'bad');
      return;
    }
    var out = String((r && r.stdout) || '').trim();
    if (/Error|does not exist|Unable to resolve/i.test(out)) {
      setStatus('bridges-msg', 'FluffyChat not found on phone — install via Bundled Apps / Set up. ' + out.slice(0, 120), 'bad');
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
    if (wrap) wrap.classList.add('hidden');
    if (manual) manual.checked = false;
    hint.textContent =
      'Account creation uses the bridge server — no registration key needed in Chrome. ' +
      'Use Flip 2 Companion only if you self-host and paste a key by hand.';
    return;
  }
  N.bridgeMatrixHasLocalSecret().then(function (r) {
    if (!r || !r.ok) return;
    if (r.hasSecret && manual && !manual.checked) {
      hint.textContent = 'Registration key loaded from bridge kit on this PC.';
      if (wrap) wrap.classList.add('hidden');
    } else if (manual && manual.checked) {
      hint.textContent = 'Paste the registration key from the server’s .env file (not the admin password).';
      if (wrap) wrap.classList.remove('hidden');
    } else {
      hint.textContent = 'No key on this PC — check “Enter registration key by hand” or run flip2 bridges rotate-creds.';
      if (wrap) wrap.classList.remove('hidden');
    }
  }).catch(function () { /* ignore */ });
}

var BRIDGES_LS_CREDS_KEY = 'flip2-bridge-matrix-creds';

function bridgesLastCreds() {
  return bridgesLastCreds._data || null;
}

function bridgesNormalizeCreds(result) {
  if (!result) return null;
  var userId = result.userId || '';
  var password = result.password || '';
  if (!userId || !password) return null;
  var username = result.username;
  if (!username && userId) {
    var m = String(userId).match(/^@([^:]+):/);
    if (m) username = m[1];
  }
  return {
    userId: userId,
    username: username || '',
    password: password,
    homeserverUrl: result.homeserverUrl || bridgesHomeserverUrl(),
    savedAt: result.savedAt || new Date().toISOString()
  };
}

function bridgesPersistCredsBrowser(creds) {
  var c = bridgesNormalizeCreds(creds);
  if (!c) return;
  try {
    localStorage.setItem(BRIDGES_LS_CREDS_KEY, JSON.stringify(c));
  } catch (_e) { /* quota / private mode */ }
}

function bridgesLoadCredsBrowser() {
  try {
    var raw = localStorage.getItem(BRIDGES_LS_CREDS_KEY);
    if (!raw) return null;
    return bridgesNormalizeCreds(JSON.parse(raw));
  } catch (_e) {
    return null;
  }
}

function bridgesCredsFromBackupDoc(parsed) {
  if (!parsed || typeof parsed !== 'object') return null;
  if (parsed.kind === 'flip2.matrix-login-backup' && parsed.account) {
    return bridgesNormalizeCreds(parsed.account);
  }
  if (parsed.userId && parsed.password) return bridgesNormalizeCreds(parsed);
  return null;
}

function bridgesTextToBytes(text) {
  return new TextEncoder().encode(String(text || ''));
}

function bridgesPushBytesToPhoneDownload(filename, bytes) {
  var base = String(filename || 'file').replace(/[^a-zA-Z0-9._-]/g, '') || 'file';
  var dest = (typeof DEVICE_DOWNLOAD !== 'undefined' ? DEVICE_DOWNLOAD : '/sdcard/Download') + '/' + base;
  if (typeof ADB === 'undefined' || !ADB || !ADB.connected) {
    return Promise.reject(new Error('Connect phone via WebUSB (Get ready) or use Flip 2 Companion.'));
  }
  return ADB.shellText('mkdir -p ' + (typeof deviceQuote === 'function' ? deviceQuote(DEVICE_DOWNLOAD) : "'" + DEVICE_DOWNLOAD + "'"))
    .then(function (res) {
      if (res.code !== 0) throw new Error((res.text || 'could not create Download').trim());
      return ADB.pushFile(dest, '0644', bytes);
    }).then(function () {
      return { ok: true, path: dest, hint: 'On the Flip: open Download and pick ' + base + '.' };
    });
}

function bridgesShowCreds(result) {
  var box = $('bridges-creds');
  if (!box || !result) return;
  var mxid = $('bridges-creds-mxid');
  var pass = $('bridges-creds-pass');
  if (mxid) mxid.textContent = result.userId || '';
  if (pass) pass.textContent = result.password || '';
  box.classList.remove('hidden');
  var manual = $('bridges-creds-manual');
  if (manual) manual.classList.remove('hidden');
  var norm = bridgesNormalizeCreds(result);
  bridgesLastCreds._data = norm || {
    userId: result.userId,
    password: result.password,
    homeserverUrl: result.homeserverUrl
  };
  if (!window.FLIP2_NATIVE && norm) bridgesPersistCredsBrowser(norm);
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
  if (N && N.bridgeMatrixLoadCreds) {
    bridgesSetMsg('Loading saved account…', 'wait');
    N.bridgeMatrixLoadCreds().then(function (r) {
      if (!r || !r.ok || !r.creds) {
        bridgesSetMsg('No account saved on this PC yet — create one above.', 'bad');
        return;
      }
      bridgesShowCreds(r.creds);
      bridgesSetMsg('Account loaded — go to step 3 to put the sign-in file on the phone.', 'ok');
    }).catch(function (e) {
      bridgesSetMsg(cleanErr(e), 'bad');
    });
    return;
  }
  var local = bridgesLoadCredsBrowser();
  if (!local) {
    bridgesSetMsg('No account saved in this browser yet — create one above.', 'bad');
    return;
  }
  bridgesShowCreds(local);
  bridgesSetMsg('Account loaded from this browser — go to step 3 to put the sign-in file on the phone.', 'ok');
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

function bridgesMatrixLoginHintFileText(payload) {
  var p = payload || {};
  return (
    'Flip2 Matrix sign-in\n' +
    'Homeserver: ' + (p.homeserverUrl || bridgesHomeserverUrl()) + '\n' +
    'User: ' + (p.userId || '') + '\n' +
    'Password: ' + (p.password || '') + '\n'
  );
}

function bridgesPushCredsFileToPhone() {
  var payload = bridgesLoginPayloadFromUi();
  if (!payload) {
    setStatus('bridges-msg', 'Complete step 2 first — account and password must show above.', 'bad');
    return;
  }
  var N = window.FLIP2_NATIVE;
  if (N && N.bridgeMatrixPushCredsPhone) {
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
    return;
  }
  var local = bridgesMatrixLocalpart(payload.userId) || 'user';
  var name = 'flip2-matrix-login-' + local + '.txt';
  setStatus('bridges-msg', 'Pushing login hints to phone Download…', 'wait');
  bridgesPushBytesToPhoneDownload(name, bridgesTextToBytes(bridgesMatrixLoginHintFileText(payload)))
    .then(function (r) {
      setStatus('bridges-msg', (r && r.hint) || ('File on phone Download — ' + name), 'ok');
    })
    .catch(function (e) {
      setStatus('bridges-msg', cleanErr(e), 'bad');
    });
}

function bridgesDownloadJsonBackup(doc, filename) {
  var name = String(filename || 'flip2-matrix-login-backup.json').replace(/[^a-zA-Z0-9._-]/g, '') || 'flip2-matrix-login-backup.json';
  var blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' });
  var a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

function bridgesExportLoginBackup() {
  var payload = bridgesLoginPayloadFromUi();
  var N = window.FLIP2_NATIVE;
  if (N && N.bridgeMatrixExportLoginBackup) {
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
    return;
  }
  var creds = bridgesNormalizeCreds(payload) || bridgesLastCreds();
  if (!creds) {
    setStatus('bridges-msg', 'Create an account first — export needs username and password above.', 'bad');
    return;
  }
  var day = new Date().toISOString().slice(0, 10);
  var local = bridgesMatrixLocalpart(creds.userId) || 'user';
  var doc = {
    kind: 'flip2.matrix-login-backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    account: creds
  };
  bridgesDownloadJsonBackup(doc, 'flip2-matrix-' + local + '-' + day + '.json');
  setStatus('bridges-msg', 'Login backup downloaded — keep it safe; it contains your password.', 'ok');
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
  if (N && N.bridgeMatrixImportLoginBackupFromJson) {
    setStatus('bridges-msg', 'Reading backup…', 'wait');
    return N.bridgeMatrixImportLoginBackupFromJson({
      jsonText: jsonText,
      fileName: fileName || ''
    }).then(bridgesApplyImportedBackupResult).catch(function (e) {
      setStatus('bridges-msg', cleanErr(e), 'bad');
    });
  }
  setStatus('bridges-msg', 'Reading backup…', 'wait');
  try {
    var parsed = JSON.parse(jsonText || '{}');
    var creds = bridgesCredsFromBackupDoc(parsed);
    if (!creds) {
      setStatus('bridges-msg', 'Not a valid Flip2 Matrix login backup.', 'bad');
      return Promise.resolve();
    }
    bridgesShowCreds(creds);
    bridgesPersistCredsBrowser(creds);
    setStatus('bridges-msg', 'Restored in this browser — password shown above.', 'ok');
  } catch (e) {
    setStatus('bridges-msg', cleanErr(e), 'bad');
  }
  return Promise.resolve();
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
      'This action needs Flip 2 Companion — quit and reopen the app after an update.',
      'bad'
    );
    return null;
  }
  return N;
}

function bridgesFluffySessionFilename(userId) {
  var local = 'user';
  if (userId) {
    var m = String(userId).match(/^@([^:]+):/);
    if (m) local = m[1].replace(/[^a-zA-Z0-9._-]/g, '') || local;
  }
  var day = new Date().toISOString().slice(0, 10);
  return 'fluffychat-session-' + local + '-' + day + '.json';
}

function bridgesEmitHydrateInBrowser(payload) {
  if (typeof bridgesBrowserHydrateFluffychat === 'function') {
    return bridgesBrowserHydrateFluffychat(payload);
  }
  if (typeof matrixBrowserBuildFluffychatDumpFromPasswordLogin !== 'function') {
    return Promise.resolve({ ok: false, error: 'Hydrate support failed to load — hard-refresh the page.' });
  }
  return matrixBrowserBuildFluffychatDumpFromPasswordLogin(payload);
}

function bridgesExportFluffychatSessionDump() {
  var payload = bridgesLoginPayloadFromUi();
  if (!payload) {
    setStatus('bridges-msg', 'Complete step 2 first — account and password must show above.', 'bad');
    return;
  }
  var N = window.FLIP2_NATIVE;
  if (N && N.bridgeFluffychatExportSessionDump) {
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
    return;
  }
  setStatus('bridges-msg', 'Logging in and building FluffyChat Hydrate file…', 'wait');
  bridgesEmitHydrateInBrowser(payload).then(function (r) {
    if (!r || !r.ok) {
      setStatus('bridges-msg', (r && r.error) || 'Export failed.', 'bad');
      return;
    }
    var name = bridgesFluffySessionFilename(r.userId);
    var blob = new Blob([r.dump], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    URL.revokeObjectURL(a.href);
    setStatus('bridges-msg', (r.hint || 'Hydrate file downloaded.') + ' Push to phone with step 3 or Device tab.', 'ok');
  }).catch(function (e) {
    setStatus('bridges-msg', cleanErr(e), 'bad');
  });
}

function bridgesPushFluffychatSessionDump() {
  var btn = bridgesEl('bridges-push-fluffy-session');
  if (btn && btn.disabled) return;

  var payload = bridgesLoginPayloadFromUi();
  if (!payload) {
    var userIdOnly = bridgesEl('bridges-creds-mxid');
    var hasMxid = userIdOnly && String(userIdOnly.textContent || '').trim();
    bridgesSetStep3Msg(
      hasMxid
        ? 'Password missing — scroll to step 2 and create the account again, or use Load account saved on this PC.'
        : 'Finish step 2 first: click Create chat account until your username and password appear above step 3.',
      'bad'
    );
    return;
  }

  bridgesSetStep3Msg('Starting…', 'wait');
  if (btn) btn.disabled = true;

  function done() {
    if (btn) btn.disabled = false;
  }

  var N = window.FLIP2_NATIVE;
  if (N && N.bridgeFluffychatPushSessionDumpPhone) {
    bridgesSetStep3Msg('Signing in and putting restore file on phone Download…', 'wait');
    N.bridgeFluffychatPushSessionDumpPhone(payload).then(function (r) {
      done();
      if (!r || !r.ok) {
        bridgesSetStep3Msg((r && r.error) || 'Push failed.', 'bad');
        return;
      }
      var msg = r.hint || 'File is in phone Download.';
      if (r.verified) msg += ' Push verified.';
      bridgesAutoBootstrapAfterHydratePush(payload, msg);
    }).catch(function (e) {
      done();
      bridgesSetStep3Msg(cleanErr(e), 'bad');
    });
    return;
  }

  if (typeof ADB === 'undefined' || !ADB || !ADB.connected) {
    done();
    bridgesSetStep3Msg(
      'Phone not connected — open the Get ready tab, plug in USB, and tap Authorize on the Flip, then try again.',
      'bad'
    );
    return;
  }

  bridgesSetStep3Msg('Signing in to Matrix and building restore file…', 'wait');
  bridgesEmitHydrateInBrowser(payload).then(function (r) {
    if (!r || !r.ok) {
      done();
      bridgesSetStep3Msg((r && r.error) || 'Could not sign in — check password in step 2.', 'bad');
      return;
    }
    var name = bridgesFluffySessionFilename(r.userId);
    bridgesSetStep3Msg('Copying ' + name + ' to phone Download…', 'wait');
    return bridgesPushBytesToPhoneDownload(name, bridgesTextToBytes(r.dump)).then(function (pr) {
      done();
      var hydrateHint =
        (pr && pr.hint) || ('On the Flip: FluffyChat → Restore backup / Hydrate → Download → ' + name + '.');
      bridgesAutoBootstrapAfterHydratePush(payload, hydrateHint);
    });
  }).catch(function (e) {
    done();
    bridgesSetStep3Msg(cleanErr(e), 'bad');
  });
}

function bridgesResolvePairCredentials() {
  var payload = bridgesLoginPayloadFromUi();
  if (payload) return payload;
  var creds = bridgesLastCreds();
  var userId = creds && creds.userId ? creds.userId : '';
  var password =
    ($('bridges-wa-password') && $('bridges-wa-password').value) ||
    (creds && creds.password) ||
    '';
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
  if (!userId || !password) return null;
  return { userId: userId, password: password };
}

function bridgesWhatsappQrProjector() {
  var pairCreds = bridgesResolvePairCredentials();
  if (!pairCreds) {
    bridgesSetStep4Msg('Finish step 2 first — your account and password must show above.', 'bad');
    return;
  }
  var btn = $('bridges-wa-qr');
  var display = $('bridges-wa-qr-display');
  var img = $('bridges-wa-qr-img');
  var hint = $('bridges-wa-qr-hint');
  if (btn) btn.disabled = true;
  if (display) display.classList.add('hidden');
  bridgesSetStep4Msg('Getting WhatsApp QR on this computer (up to ~2 min)…', 'wait');

  function showQr(r) {
    if (btn) btn.disabled = false;
    if (!r || !r.ok) {
      bridgesSetStep4Msg((r && r.error) || 'WhatsApp QR failed.', 'bad');
      return;
    }
    if (img && r.qrDataUrl) img.src = r.qrDataUrl;
    if (hint) hint.textContent = r.hint || 'Scan with smartphone WhatsApp.';
    if (display) display.classList.remove('hidden');
    bridgesSetStep4Msg('QR ready — scan with WhatsApp on your smartphone (Linked devices).', 'ok');
  }

  function runCompanionFallback() {
    var N = window.FLIP2_NATIVE;
    if (!N || !N.bridgeWhatsappQrProjector) {
      showQr({ ok: false, error: 'WhatsApp QR needs an updated bridge server or Flip 2 Companion.' });
      return;
    }
    bridgesSetStep4Msg('Broker unavailable — using Companion for QR…', 'wait');
    N.bridgeWhatsappQrProjector({
      homeserverUrl: bridgesHomeserverUrl(),
      userId: pairCreds.userId,
      password: pairCreds.password,
      timeoutMs: 120000
    }).then(showQr).catch(function (e) {
      if (btn) btn.disabled = false;
      bridgesSetStep4Msg(cleanErr(e), 'bad');
    });
  }

  if (typeof bridgesBrowserPairWhatsappQr === 'function') {
    bridgesBrowserPairWhatsappQr(pairCreds).then(function (r) {
      if (r && r.ok) {
        showQr(r);
        return;
      }
      var err = (r && r.error) || '';
      if (err.indexOf('Cannot reach bridge') !== -1 || err.indexOf('Invalid response') !== -1) {
        runCompanionFallback();
        return;
      }
      showQr(r || { ok: false, error: err });
    }).catch(function () {
      runCompanionFallback();
    });
  } else {
    runCompanionFallback();
  }
}

function bridgesShowDesktopPairResult(bridgeId, r) {
  var wrap = $('bridges-pair-result-' + bridgeId);
  var linkEl = $('bridges-pair-link-' + bridgeId);
  var bodyEl = $('bridges-pair-body-' + bridgeId);
  var imgEl = $('bridges-pair-img-' + bridgeId);
  var hintEl = $('bridges-pair-hint-' + bridgeId);
  if (!wrap) return;
  wrap.classList.remove('hidden');
  if (linkEl) {
    if (r && r.link) {
      linkEl.href = r.link;
      linkEl.textContent = r.link;
      linkEl.classList.remove('hidden');
    } else {
      linkEl.classList.add('hidden');
      linkEl.removeAttribute('href');
    }
  }
  if (bodyEl) {
    bodyEl.textContent = (r && r.body) ? String(r.body) : '';
    bodyEl.classList.toggle('hidden', !(r && r.body));
  }
  if (imgEl) {
    if (r && r.qrDataUrl) {
      imgEl.src = r.qrDataUrl;
      imgEl.classList.remove('hidden');
    } else {
      imgEl.classList.add('hidden');
      imgEl.removeAttribute('src');
    }
  }
  if (hintEl) hintEl.textContent = (r && r.hint) || '';
}

function bridgesDesktopPairBridgeClick(bridgeId) {
  if (bridgeId === 'gvoice') {
    bridgesGvoicePrepareClick();
    return;
  }
  var pairCreds = bridgesResolvePairCredentials();
  if (!pairCreds) {
    bridgesSetStep4Msg('Finish step 2 first — your account and password must show above.', 'bad');
    return;
  }
  var btn = $('bridges-pair-' + bridgeId);
  var label = bridgeId === 'signal' ? 'Signal' : 'Google Voice';
  if (btn) btn.disabled = true;
  bridgesSetStep4Msg('Getting ' + label + ' steps on this computer (up to ~90 sec)…', 'wait');
  if (typeof bridgesBrowserPairBridgeLink !== 'function') {
    if (btn) btn.disabled = false;
    bridgesSetStep4Msg('Hard-refresh the page — pairing helper failed to load.', 'bad');
    return;
  }
  bridgesBrowserPairBridgeLink(pairCreds, bridgeId).then(function (r) {
    if (btn) btn.disabled = false;
    if (!r || !r.ok) {
      bridgesSetStep4Msg((r && r.error) || label + ' pairing failed.', 'bad');
      return;
    }
    bridgesShowDesktopPairResult(bridgeId, r);
    if (r.link) bridgesCopyText(r.link, 'bridges-msg-step4');
    bridgesSetStep4Msg(
      label + ' ready — use the link or message below on this computer. FluffyChat on the Flip only shows chats after you link.',
      'ok'
    );
  }).catch(function (e) {
    if (btn) btn.disabled = false;
    bridgesSetStep4Msg(cleanErr(e), 'bad');
  });
}

function bridgesGvoiceShowPrepareUi(r) {
  var flow = $('bridges-gvoice-flow');
  var stepsEl = $('bridges-gvoice-steps');
  var result = $('bridges-pair-result-gvoice');
  if (result) result.classList.add('hidden');
  if (flow) flow.classList.remove('hidden');
  if (stepsEl && r && r.steps && r.steps.length) {
    stepsEl.innerHTML = '';
    r.steps.forEach(function (line) {
      var li = document.createElement('li');
      li.textContent = line;
      stepsEl.appendChild(li);
    });
  }
  var voiceA = $('bridges-gvoice-voice-link');
  if (voiceA && r && r.voiceUrl) voiceA.href = r.voiceUrl;
  var mgr = $('bridges-gvoice-manager-link');
  if (mgr && r && r.managerUrl) mgr.href = r.managerUrl;
  var hintEl = $('bridges-pair-hint-gvoice');
  if (hintEl && r && r.hint) hintEl.textContent = r.hint;
}

function bridgesGvoicePrepareClick() {
  var pairCreds = bridgesResolvePairCredentials();
  if (!pairCreds) {
    bridgesSetStep4Msg('Finish step 2 first — your account and password must show above.', 'bad');
    return;
  }
  var btn = $('bridges-pair-gvoice');
  if (btn) btn.disabled = true;
  bridgesSetStep4Msg('Starting Google Voice login with the bridge…', 'wait');
  if (typeof bridgesBrowserGvoicePrepare !== 'function') {
    if (btn) btn.disabled = false;
    bridgesSetStep4Msg('Hard-refresh the page — Google Voice helper failed to load.', 'bad');
    return;
  }
  bridgesBrowserGvoicePrepare(pairCreds).then(function (r) {
    if (btn) btn.disabled = false;
    if (!r || !r.ok) {
      bridgesSetStep4Msg((r && r.error) || 'Could not start Google Voice link.', 'bad');
      return;
    }
    bridgesGvoiceShowPrepareUi(r);
    bridgesSetStep4Msg(
      'Sign in at Google Voice, copy cookies, paste below, then tap Finish Google Voice link.',
      'ok'
    );
  }).catch(function (e) {
    if (btn) btn.disabled = false;
    bridgesSetStep4Msg(cleanErr(e), 'bad');
  });
}

function bridgesGvoiceSubmitClick() {
  var pairCreds = bridgesResolvePairCredentials();
  if (!pairCreds) {
    bridgesSetStep4Msg('Finish step 2 first — your account and password must show above.', 'bad');
    return;
  }
  var ta = $('bridges-gvoice-cookies');
  var cookiesText = ta && ta.value ? String(ta.value).trim() : '';
  if (!cookiesText) {
    bridgesSetStep4Msg('Paste cookie JSON or a cURL command first.', 'bad');
    return;
  }
  var btn = $('bridges-gvoice-submit');
  if (btn) btn.disabled = true;
  bridgesSetStep4Msg('Sending cookies to the bridge (up to ~90 sec)…', 'wait');
  bridgesBrowserGvoiceSubmitCookies(pairCreds, cookiesText).then(function (r) {
    if (btn) btn.disabled = false;
    if (!r || !r.ok) {
      bridgesSetStep4Msg((r && r.error) || 'Google Voice link failed.', 'bad');
      return;
    }
    var flow = $('bridges-gvoice-flow');
    var result = $('bridges-pair-result-gvoice');
    if (flow) flow.classList.add('hidden');
    if (result) result.classList.remove('hidden');
    bridgesShowDesktopPairResult('gvoice', r);
    if (ta) ta.value = '';
    bridgesSetStep4Msg(r.hint || 'Google Voice linked — open FluffyChat on the Flip for SMS threads.', 'ok');
  }).catch(function (e) {
    if (btn) btn.disabled = false;
    bridgesSetStep4Msg(cleanErr(e), 'bad');
  });
}

function bridgesRegisterUserRequest(payload) {
  var N = window.FLIP2_NATIVE;
  if (N && N.bridgeMatrixRegisterUser) {
    return N.bridgeMatrixRegisterUser(payload);
  }
  if (typeof bridgesBrowserRegisterUser === 'function') {
    return bridgesBrowserRegisterUser(payload);
  }
  return Promise.resolve({
    ok: false,
    error: 'Registration is not available — use Flip 2 Companion or update the bridge server (flip2-register).'
  });
}

function bridgesCreateMatrixAccount() {
  var btn = bridgesEl('bridges-create-account');
  if (btn && btn.disabled) return;
  var username = (bridgesEl('bridges-username') && bridgesEl('bridges-username').value.trim()) || '';
  if (!username) {
    bridgesSetMsg('Enter a username above first.', 'bad');
    return;
  }
  var payload = {
    homeserverUrl: bridgesHomeserverUrl(),
    username: username,
    password: (bridgesEl('bridges-password') && bridgesEl('bridges-password').value) || ''
  };
  if (window.FLIP2_NATIVE && bridgesEl('bridges-secret-manual') && bridgesEl('bridges-secret-manual').checked) {
    payload.registrationSharedSecret = (bridgesEl('bridges-reg-secret') && bridgesEl('bridges-reg-secret').value.trim()) || '';
  }
  if (btn) btn.disabled = true;
  bridgesSetMsg('Creating chat account…', 'wait');
  bridgesRegisterUserRequest(payload).then(function (r) {
    if (btn) btn.disabled = false;
    if (!r || !r.ok) {
      var err = (r && r.error) || 'Registration failed.';
      if (r && r.usernameTaken) {
        err += ' Try “Load account saved on this PC” if you already registered, or pick another username.';
      }
      bridgesSetMsg(err, 'bad');
      return;
    }
    bridgesShowCreds(r);
    bridgesSetMsg('Account ready — go to step 3 to put the sign-in file on the phone.', 'ok');
  }).catch(function (e) {
    if (btn) btn.disabled = false;
    bridgesSetMsg(cleanErr(e), 'bad');
  });
}

function bridgesTryRestoreBrowserCredsSilent() {
  if (window.FLIP2_NATIVE) return;
  if (bridgesLastCreds()) return;
  var box = $('bridges-creds');
  if (box && !box.classList.contains('hidden')) return;
  var local = bridgesLoadCredsBrowser();
  if (!local) return;
  bridgesShowCreds(local);
}

function syncBridgesPanel() {
  var panel = $('bridges-panel');
  if (!panel) return;
  var hs = $('bridges-homeserver');
  if (hs && !hs.dataset.touched) hs.value = BRIDGES_CONFIG.defaultHomeserver;
  bridgesSyncSecretUi();
  bridgesTryRestoreBrowserCredsSilent();
}

function bridgesInstallFluffyClick() {
  var btn = $('bridges-install-fluffy');
  var msg = $('bridges-install-msg');
  if (!btn || btn.disabled) return;
  function setInstallStatus(text, cls) {
    if (msg && typeof setStatus === 'function') setStatus('bridges-install-msg', text, cls);
    else if (msg) setStatus('bridges-msg', text, cls);
  }
  btn.disabled = true;
  setInstallStatus('Downloading FluffyChat…', 'wait');
  var fetchP = typeof fetchOne === 'function'
    ? fetchOne('fluffychat', null, { skipGate: true })
    : Promise.resolve({ ok: !!(VERIFIED && VERIFIED.fluffychat) });
  fetchP.then(function (res) {
    if (!res || !res.ok) throw new Error((res && res.msg) || 'Download or verify failed');
    setInstallStatus('Installing on phone…', 'wait');
    return typeof installFluffychatStandalone === 'function'
      ? installFluffychatStandalone()
      : Promise.reject(new Error('Connect phone (WebUSB or Companion) first.'));
  }).then(function () {
    setInstallStatus('FluffyChat installed — continue with step 2.', 'ok');
    setStatus('bridges-msg', 'FluffyChat is on the phone.', 'ok');
  }).catch(function (e) {
    setInstallStatus(cleanErr(e), 'bad');
  }).then(function () {
    btn.disabled = false;
  });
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
  $('bridges-install-fluffy') && $('bridges-install-fluffy').addEventListener('click', bridgesInstallFluffyClick);
  $('bridges-create-account') && $('bridges-create-account').addEventListener('click', bridgesCreateMatrixAccount);
  $('bridges-recall-creds') && $('bridges-recall-creds').addEventListener('click', bridgesRecallSavedCreds);
  $('bridges-export-backup') && $('bridges-export-backup').addEventListener('click', bridgesExportLoginBackup);
  $('bridges-import-backup') && $('bridges-import-backup').addEventListener('click', bridgesImportLoginBackup);
  $('bridges-push-fluffy-backup') && $('bridges-push-fluffy-backup').addEventListener('click', bridgesPushFluffychatClientBackup);
  $('bridges-export-fluffy-session') && $('bridges-export-fluffy-session').addEventListener('click', bridgesExportFluffychatSessionDump);
  $('bridges-push-fluffy-session') && $('bridges-push-fluffy-session').addEventListener('click', bridgesPushFluffychatSessionDump);
  $('bridges-push-creds-phone') && $('bridges-push-creds-phone').addEventListener('click', bridgesPushCredsFileToPhone);
  $('bridges-wa-qr') && $('bridges-wa-qr').addEventListener('click', bridgesWhatsappQrProjector);
  $('bridges-pair-signal') &&
    $('bridges-pair-signal').addEventListener('click', function () {
      bridgesDesktopPairBridgeClick('signal');
    });
  $('bridges-pair-gvoice') &&
    $('bridges-pair-gvoice').addEventListener('click', function () {
      bridgesDesktopPairBridgeClick('gvoice');
    });
  $('bridges-gvoice-submit') &&
    $('bridges-gvoice-submit').addEventListener('click', bridgesGvoiceSubmitClick);
  $('bridges-bootstrap-bots') && $('bridges-bootstrap-bots').addEventListener('click', bridgesBootstrapBotsClick);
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
      var head = document.createElement('div');
      head.className = 'bridges-bot-head';
      var title = document.createElement('strong');
      title.textContent = bot.label;
      head.appendChild(title);
      var cmd = document.createElement('span');
      cmd.className = 'bridges-bot-cmd note';
      cmd.textContent = 'Message to send: ';
      var cmdCode = document.createElement('code');
      cmdCode.textContent = bot.cmd;
      cmd.appendChild(cmdCode);
      head.appendChild(cmd);
      row.appendChild(head);
      var code = document.createElement('code');
      code.className = 'bridges-mxid note';
      code.textContent = bot.mxid;
      row.appendChild(code);
      var actions = document.createElement('div');
      actions.className = 'bridges-bot-actions';
      var copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'small ghost';
      copyBtn.textContent = 'Copy contact';
      copyBtn.addEventListener('click', function () { bridgesCopyText(bot.mxid, 'bridges-msg'); });
      var dmBtn = document.createElement('button');
      dmBtn.type = 'button';
      dmBtn.className = 'small';
      dmBtn.textContent = 'Open chat on phone';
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
