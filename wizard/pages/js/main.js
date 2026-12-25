// Page wiring for TCL Flip2 Manager.
// Front door (phone, profile, apps) lives in manager.js, loaded before this file.
// Prepare still uses the credit gate, downloads, udev, USB connect, install, and verify.
// Rooting stays behind "erase". Return to factory stays behind "factory".
// Every module below is loaded by index.html before this one:
//   CATALOG/loadCatalog/sha256Hex, ADBKEY, ADB, PIPE, PROFILES, BOOTROM.

var ORDER = ['start', 'bridges', 'apps', 'device', 'prepare'];
var PREPARE = ['download', 'udev', 'usb', 'install', 'verify'];
var REACHED = { start: true };
var VERIFIED = {};            // catalog id -> ArrayBuffer of a hash-checked file
var INSTALL_SH = null;        // text of ../device/install.sh
var VERIFY_SH = null;         // text of ../device/verify.sh
var VERIFY_RAN_ONCE = false;  // unlock footer advanced links after first verify attempt

function $(id) { return document.getElementById(id); }

var shownStep = null;

var PREPARE_LABELS = {
  download: 'Get files',
  udev: 'USB rules',
  usb: 'Connect',
  install: 'Put on phone',
  verify: 'Check'
};

function phoneReadyForGetReady() {
  if (stripLastReady && stripLastReady.ok) return true;
  if (!window.FLIP2_NATIVE && ADB.device) return true;
  return false;
}

function updateGetReadyConnectButton() {
  var connectBtn = $('get-ready-connect');
  if (!connectBtn) return;
  var hide = !!(window.FLIP2_NATIVE || phoneReadyForGetReady());
  connectBtn.classList.toggle('hidden', hide);
}

function updateGetReadyCollapse() {
  var details = $('get-ready-details');
  if (!details) return;
  if (phoneReadyForGetReady()) details.removeAttribute('open');
  updateGetReadyConnectButton();
}

function updateStripPhoneChrome(name) {
  var actions = document.querySelector('.strip-phone-actions');
  var facts = $('phone-facts');
  var next = $('phone-next');
  var inPrepare = PREPARE.indexOf(name) >= 0;
  if (actions) {
    actions.classList.toggle('strip-actions--prepare-download', name === 'download');
    actions.classList.toggle('strip-actions--udev-only', name === 'udev');
    actions.classList.toggle('strip-actions--usb-step', name === 'usb');
  }
  updateGetReadyConnectButton();
  if (facts && inPrepare && name === 'download') facts.classList.add('hidden');
  else if (facts) facts.classList.remove('hidden');
  if (next) next.classList.toggle('hidden', inPrepare && name === 'download');
  updateGetReadyCollapse();
}

function updatePrepareStrip(name) {
  var row = $('strip-prepare');
  var bar = $('strip-prepare-bar');
  if (!row || !bar) return;
  var idx = PREPARE.indexOf(name);
  if (idx < 0) {
    row.classList.add('hidden');
    updateStripPhoneChrome(name);
    return;
  }
  row.classList.remove('hidden');
  setStatus('strip-prepare-label',
    (idx + 1) + ' of ' + PREPARE.length + ' — ' + (PREPARE_LABELS[name] || name), '');
  bar.style.width = Math.round(((idx + 1) / PREPARE.length) * 100) + '%';
  updateStripPhoneChrome(name);
}

var STEP_COLLAPSE_TITLE = {
  start: 'Start',
  bridges: 'Bridged chat',
  apps: 'Bundled Apps',
  device: 'Device',
  download: 'Get files',
  udev: 'USB rules',
  usb: 'Allow USB debugging',
  install: 'Put on phone',
  verify: 'Check phone',
  root: 'Rooting (erases the phone)',
  factory: 'Return to factory'
};

var MAIN_TAB_IDS = ['start', 'bridges', 'apps', 'device'];

function stepCollapseIds() {
  return MAIN_TAB_IDS.concat(PREPARE).concat(['root', 'factory']);
}

function wrapSectionInCollapse(section, id, title, panelClass) {
  if (!section || section.dataset.stepCollapse) return;
  section.dataset.stepCollapse = '1';
  var h2 = section.querySelector(':scope > h2');
  if (!title) {
    title = STEP_COLLAPSE_TITLE[id] || id;
    if (h2 && !h2.classList.contains('visually-hidden')) title = h2.textContent.trim();
    else if (!h2) {
      var heroT = section.querySelector('.step-hero-compact .hero-title');
      if (heroT) title = heroT.textContent.trim();
    }
  }
  var details = document.createElement('details');
  details.className = 'step-collapse-panel' + (panelClass ? ' ' + panelClass : '');
  details.id = 'step-collapse-' + id;
  var summary = document.createElement('summary');
  summary.className = 'step-collapse-summary';
  summary.textContent = title;
  var body = document.createElement('div');
  body.className = 'step-collapse-body';
  var kids = [];
  var n;
  for (n = 0; n < section.childNodes.length; n++) kids.push(section.childNodes[n]);
  kids.forEach(function (node) {
    if (node.nodeType === 1 && node.tagName === 'H2') {
      node.parentNode.removeChild(node);
      return;
    }
    body.appendChild(node);
  });
  details.appendChild(summary);
  details.appendChild(body);
  section.appendChild(details);
}

function initStepCollapsibles() {
  var bundle = $('step-prepare-bundle');
  if (bundle && !bundle.dataset.bundleInit) {
    bundle.dataset.bundleInit = '1';
    PREPARE.forEach(function (id) {
      var section = $('step-' + id);
      if (section) wrapSectionInCollapse(section, id, null, 'step-collapse-panel--prepare-sub');
    });
  }
  MAIN_TAB_IDS.concat(['root', 'factory']).forEach(function (id) {
    var section = $('step-' + id);
    if (!section || section.dataset.stepCollapse) return;
    wrapSectionInCollapse(section, id, null, '');
  });
}

var STEP_COLLAPSE_PINNED = {};

function syncMainStepVisibility(pill, prepareActive) {
  var overlay = pill === 'root' || pill === 'factory';
  var mainOn = overlay ? null : (prepareActive ? 'prepare' : pill);
  MAIN_TAB_IDS.forEach(function (id) {
    var el = $('step-' + id);
    if (el) el.classList.toggle('hidden', overlay || id !== mainOn);
  });
  var bundle = $('step-prepare-bundle');
  if (bundle) bundle.classList.toggle('hidden', overlay || mainOn !== 'prepare');
}

function syncStepCollapsePanels(name) {
  var inPrepare = PREPARE.indexOf(name) >= 0;
  stepCollapseIds().forEach(function (id) {
    var d = $('step-collapse-' + id);
    if (!d) return;
    var open = false;
    if (PREPARE.indexOf(id) >= 0) {
      open = inPrepare && id === name;
    } else if (MAIN_TAB_IDS.indexOf(id) >= 0) {
      open = !inPrepare && id === name;
      if (STEP_COLLAPSE_PINNED[id]) open = true;
    } else if (id === 'root' || id === 'factory') {
      open = name === id;
    }
    if (open) d.setAttribute('open', '');
    else d.removeAttribute('open');
  });
}

function showStep(name) {
  if (name === 'prepare' || name === 'credit') name = 'download';
  var prepare = PREPARE.indexOf(name) >= 0;
  var pill = prepare ? 'prepare' : name;
  var i = ORDER.indexOf(pill), n;
  var first = !shownStep;
  if (i >= 0) REACHED[pill] = true;
  MAIN_TAB_IDS.forEach(function (id) {
    var el = $('step-' + id);
    if (el) el.classList.toggle('on', !prepare && id === name);
  });
  PREPARE.forEach(function (id) {
    var el = $('step-' + id);
    if (el) el.classList.toggle('on', id === name);
  });
  var bundle = $('step-prepare-bundle');
  if (bundle) bundle.classList.toggle('on', prepare);
  syncMainStepVisibility(pill, prepare);
  var spans = document.querySelectorAll('#steps span[data-step]');
  for (n = 0; n < spans.length; n++) {
    var step = spans[n].getAttribute('data-step');
    var idx = ORDER.indexOf(step);
    spans[n].classList.toggle('on', step === pill);
    spans[n].classList.toggle('done', idx >= 0 && i >= 0 && idx < i);
  }
  ['root', 'factory'].forEach(function (extra) {
    var el = $('step-' + extra);
    if (!el) return;
    if (name === extra) {
      el.hidden = false;
      el.classList.add('on');
    } else {
      el.hidden = true;
      el.classList.remove('on');
    }
  });
  shownStep = name;
  syncStepCollapsePanels(name);
  updatePrepareStrip(name);
  if (name === 'download') updateCreditStatusRows();
  if ((name === 'device' || name === 'root' || name === 'factory') &&
      typeof window.refreshAllBackupInfo === 'function') {
    window.refreshAllBackupInfo(false);
  }
  if (!first) {
    if (name === 'start') window.scrollTo(0, 0);
    else if (prepare && bundle && !bundle.classList.contains('hidden')) {
      bundle.scrollIntoView({ behavior: 'auto', block: 'start' });
      var sub = $('step-collapse-' + name);
      if (sub && sub.hasAttribute('open')) sub.scrollIntoView({ behavior: 'auto', block: 'nearest' });
    } else {
      var target = $('step-' + name);
      if (target && !target.hidden && !target.classList.contains('hidden')) {
        target.scrollIntoView({ behavior: 'auto', block: 'start' });
      }
    }
  }
}

function setStatus(id, text, cls) {
  var el = $(id);
  if (!el) return;
  el.textContent = text;
  el.className = 'status' + (cls ? ' ' + cls : '');
}

function unlockAdvancedFooter() {
  VERIFY_RAN_ONCE = true;
  var adv = $('footer-advanced');
  var hint = $('footer-advanced-hint');
  if (adv) adv.classList.remove('hidden');
  if (hint) hint.classList.add('hidden');
}

function probeRooted() {
  var banner = $('usb-rooted-banner');
  if (!banner) return;
  ADB.shell("su 0 sh -c 'id'", function () {})
    .then(function () {
      banner.classList.remove('hidden');
    })
    .catch(function () {});
}

function isBenignInstallError(msg) {
  if (!msg) return false;
  var m = String(msg);
  if (/Permission denied.*chmod/i.test(m)) return true;
  if (/install -m755 deploy failed/i.test(m)) return true;
  if (/cleanup (failed|skipped)/i.test(m)) return true;
  return false;
}

function isLowStorageInstallError(msg) {
  if (!msg) return false;
  var m = String(msg);
  return /not enough space|INSUFFICIENT_STORAGE|not enough internal storage/i.test(m);
}

function setStripInstall(text, cls) {
  var row = $('strip-install-row');
  if (row) row.classList.remove('hidden');
  setStatus('strip-install', text, cls);
}

function clearStripInstall() {
  var row = $('strip-install-row');
  if (row) row.classList.add('hidden');
  setStatus('strip-install', '', '');
}

function isRootingFlashStage() {
  return stageName === 'flash' || stageName === 'done';
}

function setDot(id, state) {
  var el = $(id);
  if (!el) return;
  el.className = 'status-dot' + (state ? ' ' + state : '');
}

function updateCreditStatusRows() {
  var phoneVal = $('credit-val-phone');
  var profileVal = $('credit-val-profile');
  var filesVal = $('credit-val-files');
  if (stripLastReady && stripLastReady.ok) {
    if (phoneVal) phoneVal.textContent = 'Ready';
    setDot('credit-dot-phone', 'ok');
  } else if (stripLastReady && stripLastReady.ok === false) {
    if (phoneVal) phoneVal.textContent = 'Connect first';
    setDot('credit-dot-phone', 'bad');
  } else {
    if (phoneVal) phoneVal.textContent = 'Plug in · allow USB';
    setDot('credit-dot-phone', 'wait');
  }
  if (typeof PROFILES !== 'undefined' && PROFILES.selected) {
    var p = PROFILES.selected();
    if (profileVal) profileVal.textContent = p ? (p.label || p.id) : '—';
    setDot('credit-dot-profile', p ? 'ok' : 'wait');
  }
  var ids = (typeof requiredCatalog === 'function') ? requiredCatalog() : [];
  var have = ids.filter(function (id) { return VERIFIED[id]; }).length;
  if (filesVal) {
    filesVal.textContent = ids.length ? have + ' / ' + ids.length : '—';
  }
  setDot('credit-dot-files', ids.length && have === ids.length ? 'ok' : 'wait');
}

function updateDlHubSummary(ids, missing) {
  var panel = $('dl-files-panel');
  var count = $('dl-hub-count');
  var banner = $('dl-hub-banner');
  if (!count) return;
  if (panel && ids.length) panel.classList.remove('hidden');
  var have = ids.length - missing.length;
  count.textContent = have + ' / ' + ids.length;
  if (banner) {
    if (missing.length === 0 && ids.length) banner.classList.remove('hidden');
    else banner.classList.add('hidden');
  }
}

function setInstallProgressVisible(on) {
  var wrap = $('inst-progress-wrap');
  if (wrap) wrap.classList.toggle('hidden', !on);
}

function setInstallProgress(pct, label) {
  var bar = $('inst-progress-bar');
  var lab = $('inst-progress-label');
  setInstallProgressVisible(true);
  if (bar) bar.style.width = Math.max(0, Math.min(100, pct)) + '%';
  if (lab && label != null) lab.textContent = label;
}

function hideInstallErrorPanel() {
  var head = $('inst-error-head');
  var line = $('inst-fail-line');
  if (head) head.classList.add('hidden');
  if (line) {
    line.classList.add('hidden');
    line.textContent = '';
  }
  var freeBtn = $('inst-free-space');
  if (freeBtn) {
    freeBtn.classList.add('hidden');
    freeBtn.disabled = false;
  }
}

function showInstallErrorPanel(errMsg, opts) {
  var head = $('inst-error-head');
  var line = $('inst-fail-line');
  if (!head || !line) return;
  var m = String(errMsg || '');
  var failLine = m;
  var parts = m.split(/\n/);
  for (var i = 0; i < parts.length; i++) {
    if (/^FAIL:/.test(parts[i])) {
      failLine = parts[i];
      break;
    }
  }
  head.classList.remove('hidden');
  line.textContent = failLine;
  line.classList.remove('hidden');
  var freeBtn = $('inst-free-space');
  if (freeBtn) {
    var lowStorage = opts && opts.lowStorage;
    var canFree = lowStorage && canFreeStorageOnPhone();
    freeBtn.classList.toggle('hidden', !canFree);
    if (canFree && isLowStorageInstallError(errMsg)) {
      line.textContent = failLine + ' — free wizard staging on the phone, then Retry.';
    }
  }
}

function canFreeStorageOnPhone() {
  var N = window.FLIP2_NATIVE;
  if (N && N.wizardHostFreeStorage) return true;
  return typeof ADB !== 'undefined' && ADB && ADB.connected;
}

function parseVerifyScore(logText) {
  var passed = null;
  var failed = null;
  var text = String(logText || '');
  var m = text.match(/SUMMARY:\s*(\d+)\s+passed,\s*(\d+)\s+failed/i);
  if (m) {
    passed = m[1];
    failed = m[2];
  } else {
    m = text.match(/(\d+)\s+passed/i);
    if (m) passed = m[1];
    m = text.match(/(\d+)\s+failed/i);
    if (m) failed = m[1];
  }
  return { passed: passed, failed: failed };
}

function updateVerifyCelebrate(ok, logPre) {
  var box = $('ver-celebrate');
  var score = $('ver-score');
  var sub = $('ver-score-sub');
  if (!box || !score || !sub) return;
  if (!ok) {
    box.classList.add('hidden');
    return;
  }
  var text = logPre && logPre.textContent ? logPre.textContent : '';
  var s = parseVerifyScore(text);
  if (s.passed != null) {
    score.textContent = s.passed + ' passed';
    sub.textContent = (s.failed != null ? s.failed : '0') + ' failed';
    box.classList.remove('hidden');
  } else {
    score.textContent = 'All checks passed';
    sub.textContent = '';
    box.classList.remove('hidden');
  }
}

function maybeRecoverInstallAfterFailure(errMsg, log) {
  // A real install.sh failure, including an ABI mismatch or a nonzero adb
  // exit that does not say FAIL:, is the answer. Verify would only append
  // unrelated speech-model lines under that error.
  if (!isBenignInstallError(errMsg)) return Promise.resolve(false);
  var useHost = window.FLIP2_NATIVE && window.FLIP2_NATIVE.wizardHostVerify;
  if (!useHost || !VERIFY_SH) return Promise.resolve(false);
  log('checking whether install actually succeeded (verify probe)…');
  var verifyShText = typeof VERIFY_SH === 'string' ? VERIFY_SH : new TextDecoder().decode(VERIFY_SH);
  return PIPE.hostVerify(verifyShText, log).then(function () {
    return true;
  }).catch(function () {
    return false;
  });
}

function markInstallSuccess(msg) {
  hideInstallErrorPanel();
  setInstallProgressVisible(false);
  var text = msg || 'Install complete.';
  setStatus('inst-msg', text, 'ok');
  var next = $('inst-next');
  next.classList.remove('hidden');
  next.disabled = false;
  var skip = $('inst-skip-verify');
  if (skip) skip.classList.add('hidden');
  var hint = $('inst-wipe-hint');
  if (hint) hint.classList.add('hidden');
  setStripInstall(text, 'ok');
}

function runPushAndInstall() {
  if (isRootingFlashStage()) {
    var flashMsg = 'Finish Erase and root first: install the boot image in fastboot, then boot Android with root before Prepare → Put on phone.';
    setStatus('inst-msg', flashMsg, 'bad');
    setStripInstall(flashMsg, 'bad');
    showInstallErrorPanel(flashMsg);
    return;
  }
  var N = window.FLIP2_NATIVE;
  if (N && N.phoneState) {
    return N.phoneState().then(function (state) {
      var mode = (state && state.mode) || '';
      if (mode === 'fastboot' || mode === 'preloader' || mode === 'bootrom') {
        var usbMsg = mode === 'fastboot'
          ? 'Phone is in fastboot — use Install boot image below, not Prepare install.'
          : 'Phone is in a flash mode — continue rooting steps, not Prepare install.';
        setStatus('inst-msg', usbMsg, 'bad');
        setStripInstall(usbMsg, 'bad');
        showInstallErrorPanel(usbMsg);
        return;
      }
      runPushAndInstallCore();
    }).catch(function () { runPushAndInstallCore(); });
    return;
  }
  runPushAndInstallCore();
}

function runPushAndInstallCore() {
  var needIds = PROFILES.catalogIds();
  var missing = [];
  needIds.forEach(function (id) {
    if (!VERIFIED[id]) {
      var f = CATALOG.byId[id];
      missing.push(f && f.file ? f.file : id);
    }
  });
  if (missing.length) {
    var missingMsg = 'Get files first: ' + missing.join(', ');
    setStatus('inst-msg', missingMsg, 'bad');
    setStripInstall(missingMsg, 'bad');
    showInstallErrorPanel(missingMsg);
    return;
  }
  var files = {};
  needIds.forEach(function (id) {
    files[id] = new Uint8Array(VERIFIED[id]);
  });
  $('inst-btn').disabled = true;
  var next = $('inst-next');
  next.disabled = true;
  next.classList.add('hidden');
  var wipeHint = $('inst-wipe-hint');
  if (wipeHint) wipeHint.classList.add('hidden');
  hideInstallErrorPanel();
  setStatus('inst-msg', 'building push set…', 'wait');
  setStripInstall('Install running', 'wait');
  setInstallProgress(8, 'Building push set…');
  var log = makeLog('inst-log');
  var pushSet;
  try {
    pushSet = PIPE.buildPushSet(files, PROFILES.componentIds());
  } catch (e) {
    setInstallProgressVisible(false);
    setStatus('inst-msg', e.message, 'bad');
    setStripInstall(e.message, 'bad');
    showInstallErrorPanel(e.message);
    $('inst-retry').classList.remove('hidden');
    $('inst-btn').disabled = false;
    return;
  }
  var pushTotal = Object.keys(pushSet).length;
  var useHost = window.FLIP2_NATIVE && window.FLIP2_NATIVE.wizardHostPrepare;
  if (!useHost && PROFILES.selectedId === 'managed') {
    setInstallProgressVisible(false);
    var managedMsg = 'Managed needs Flip 2 Companion app';
    setStatus('inst-msg', managedMsg, 'bad');
    setStripInstall(managedMsg, 'bad');
    showInstallErrorPanel(managedMsg);
    $('inst-retry').classList.remove('hidden');
    $('inst-btn').disabled = false;
    return;
  }
  if (!useHost) {
    setStatus('inst-msg', 'pushing ' + Object.keys(pushSet).length + ' files…', 'wait');
    setStripInstall('Install running', 'wait');
  }
  // Both paths report phases, so the strip always moves: the browser path used
  // to leave it frozen at "Building push set…" until the promise settled, which
  // read as a hang while install.sh was already working.
  function onPhase(text) {
    setStatus('inst-msg', text, 'wait');
    setStripInstall(text, 'wait');
    var m = String(text || '').match(/(\d+)\s*of\s*(\d+)/i);
    if (m && pushTotal) {
      var n = parseInt(m[1], 10);
      var t = parseInt(m[2], 10) || pushTotal;
      setInstallProgress(15 + Math.round((n / t) * 75), text);
    } else if (/install/i.test(text)) {
      setInstallProgress(92, text);
    } else {
      setInstallProgress(40, text);
    }
  }
  var installShText = typeof INSTALL_SH === 'string' ? INSTALL_SH : new TextDecoder().decode(INSTALL_SH);
  var pushP = useHost
    ? PIPE.hostPushAndInstall(pushSet, installShText, log, PROFILES.profileText(), onPhase)
    : PIPE.pushAndInstall(pushSet, installShText, log, PROFILES.profileText(), onPhase);
  pushP.then(function () {
    // Cleanup must not start before the install finishes: the browser path
    // ingests from the staging directory that cleanup removes.
    return useHost ? PIPE.hostCleanup(log) : PIPE.cleanup(log);
  }).then(function () {
    markInstallSuccess('Install complete.');
  }).catch(function (e) {
    var errMsg = e.message || String(e);
    var benign = isBenignInstallError(errMsg);
    setInstallProgressVisible(false);
    setStatus('inst-msg', errMsg, 'bad');
    setStripInstall(errMsg, 'bad');
    showInstallErrorPanel(errMsg, { lowStorage: isLowStorageInstallError(errMsg) });
    $('inst-retry').classList.remove('hidden');
    var skip = $('inst-skip-verify');
    var hint = $('inst-wipe-hint');
    if (skip) skip.classList.toggle('hidden', !benign);
    if (hint) hint.classList.add('hidden');
    return maybeRecoverInstallAfterFailure(errMsg, log).then(function (recovered) {
      if (recovered) {
        markInstallSuccess('Install reported an error, but verify passed — continuing.');
        unlockAdvancedFooter();
        return;
      }
      if (benign) {
        log('note: this error is often harmless after a successful install — use Continue to verify anyway');
      }
    });
  }).then(function () {
    $('inst-btn').disabled = false;
  });
}

// Appends lines to a <pre class=log> and keeps the latest lines visible.
function makeLog(id) {
  var pre = $(id);
  return function (line) {
    pre.classList.remove('hidden');
    pre.textContent += line + '\n';
    pre.scrollTop = pre.scrollHeight;
  };
}

// ADB-internal messages go to every visible log sink; pipeline events are
// logged separately by the handlers, so nothing is lost when a step changes.
function adbLog(line) {
  if (typeof window.flip2OnAdbHandshakeProgress === 'function') {
    try { window.flip2OnAdbHandshakeProgress(line); } catch (e) { /* noop */ }
  }
  ['usb-log', 'inst-log', 'ver-log', 'boot-log', 'get-ready-adb-log'].forEach(function (id) {
    var pre = $(id);
    if (pre && !pre.classList.contains('hidden')) {
      pre.textContent += line + '\n';
      pre.scrollTop = pre.scrollHeight;
    }
  });
}

function onAdbAuthPrompt() {
  setStatus('usb-msg', 'Waiting on phone — tap Allow USB debugging.', 'wait');
  setStatus('strip-phone', 'tap Allow on phone', 'wait');
  var hint = $('strip-hint');
  if (hint) {
    hint.innerHTML = '<b>On the phone:</b> unlock, tap <b>Allow</b> on USB debugging (Always allow helps). No popup on the PC is normal.';
  }
}

var adbAuthUiShown = false;

function onAdbHandshakeProgress(line) {
  if (line.indexOf('USB data from phone') >= 0) {
    setStatus('strip-phone', 'USB linked — check phone', 'wait');
  } else if (line.indexOf('AUTH loop') >= 0) {
    setStatus('strip-phone', 'AUTH loop — see log', 'bad');
    adbAuthUiShown = false;
  } else if (line.indexOf('Sent RSA') >= 0 || line.indexOf('>>> Unlock') >= 0) {
    if (!adbAuthUiShown) {
      adbAuthUiShown = true;
      onAdbAuthPrompt();
    }
  } else if (
    !adbAuthUiShown &&
    (line.indexOf('Second token') >= 0 || line.indexOf('Signing with saved browser') >= 0)
  ) {
    adbAuthUiShown = true;
    onAdbAuthPrompt();
  }
}

window.flip2OnAdbAuthPrompt = onAdbAuthPrompt;
window.flip2OnAdbHandshakeProgress = onAdbHandshakeProgress;

// --- 1 · credit gate --------------------------------------------------------

function catalogLinkTitle(f) {
  return f.upstream || f.url || 'local pin';
}

function catalogLinkLabel(f) {
  if (!f.url) return 'local';
  try {
    var host = new URL(f.url).hostname.replace(/^www\./, '');
    if (host.indexOf('github.com') >= 0) return 'GitHub';
    if (host.indexOf('huggingface.co') >= 0) return 'HF';
    if (host.indexOf('f-droid.org') >= 0) return 'F-Droid';
    var parts = host.split('.');
    return parts.length >= 2 ? parts[parts.length - 2] : host.slice(0, 8);
  } catch (e) {
    return 'link';
  }
}

function buildCreditTable() {
  var table = $('credit-table');
  if (!table || !table.tBodies || !table.tBodies[0]) return;
  var tbody = table.tBodies[0];
  CATALOG.list.forEach(function (f) {
    var tr = document.createElement('tr');
    var td0 = document.createElement('td');
    td0.appendChild(document.createTextNode(f.file));
    var td1 = document.createElement('td');
    td1.textContent = f.author + ' · ' + (f.license || '—');
    var td2 = document.createElement('td');
    if (f.url) {
      var a = document.createElement('a');
      a.href = f.url;
      a.className = 'catalog-link';
      a.textContent = catalogLinkLabel(f);
      a.title = catalogLinkTitle(f);
      a.target = '_blank';
      a.rel = 'noreferrer';
      td2.appendChild(a);
    } else {
      td2.textContent = catalogLinkLabel(f);
      td2.title = catalogLinkTitle(f);
    }
    tr.appendChild(td0);
    tr.appendChild(td1);
    tr.appendChild(td2);
    tbody.appendChild(tr);
  });
}

function initGate() {
  var input = $('gate-input');
  if (!input) return;
  input.addEventListener('input', function () {
    var allowed = input.value.trim().toLowerCase() === 'yes';
    if (allowed) setStatus('gate-msg', 'Downloads unlocked.', 'ok');
    else setStatus('gate-msg', '', '');
    applyDownloadLock();
  });
  applyDownloadLock();
}

function downloadsAllowed() {
  var input = $('gate-input');
  return !!(input && input.value.trim().toLowerCase() === 'yes');
}

// Files is on the same page as the credit box, so yes has to lock the
// buttons itself. Continue only scrolls there.
function applyDownloadLock() {
  var allowed = downloadsAllowed();
  ['dl-local-btn', 'dl-fetch-btn', 'dl-pick-btn', 'dl-pick'].forEach(function (id) {
    var el = $(id);
    if (el) el.disabled = !allowed;
  });
  var list = $('dl-file-list');
  if (!list) return;
  var buttons = list.querySelectorAll('button');
  var i;
  for (i = 0; i < buttons.length; i++) buttons[i].disabled = !allowed;
  var links = list.querySelectorAll('a');
  for (i = 0; i < links.length; i++) {
    if (allowed) links[i].removeAttribute('aria-disabled');
    else links[i].setAttribute('aria-disabled', 'true');
  }
}

// --- 2 · downloads -----------------------------------------------------------

function fmtSize(n) {
  if (n >= 1024 * 1024) return (n / (1024 * 1024)).toFixed(1) + ' MiB';
  return Math.round(n / 1024) + ' KiB';
}

var CATALOG_DISPLAY_NAME = {
  'installer-full': 'Full installer (Magisk)',
  'installer-slim': 'Slim installer (Magisk)',
  neutron: 'Neutron boot image',
  forkgram: 'Forkgram',
  'sherpa-en': 'Sherpa STT (English)',
  'sherpa-uk': 'Sherpa STT (multilingual)',
  tagdrawer: 'Tag Drawer',
  'astro-loop': 'Astro Loop',
  bouncy: 'Bouncy Ball',
  intertune: 'Intertune',
  appshelf: 'AppShelf',
  'fdroid-basic': 'F-Droid Basic',
  newpipe: 'NewPipe',
  vlc: 'VLC',
  materialfiles: 'Material Files',
  'headwind-launcher': 'Headwind MDM',
  'where-app': 'Where'
};

function catalogDisplayName(f) {
  if (!f) return '';
  if (CATALOG_DISPLAY_NAME[f.id]) return CATALOG_DISPLAY_NAME[f.id];
  if (f.id) return f.id.replace(/-/g, ' ').replace(/\b\w/g, function (c) { return c.toUpperCase(); });
  return f.file || '';
}

function appendDlGetAction(actions, f) {
  if (!catalogFetchUrl(f) && !(window.FLIP2_NATIVE && window.FLIP2_NATIVE.downloadFile)) {
    var hint = document.createElement('span');
    hint.className = 'dl-file-local';
    hint.textContent = f.upstream || 'local pin';
    actions.appendChild(hint);
    return;
  }
  var b = document.createElement('button');
  b.type = 'button';
  b.className = 'small ghost';
  b.textContent = 'Get';
  b.addEventListener('click', function () { fetchOne(f.id, b); });
  actions.appendChild(b);
}

function downloadListIds() {
  var skip = (CATALOG.notDownloadedIds) ? CATALOG.notDownloadedIds : {};
  var ids = (typeof requiredCatalog === 'function')
    ? requiredCatalog().slice()
    : CATALOG.list.map(function (f) { return f.id; });
  ids = ids.filter(function (id) { return !skip[id]; });
  // Tier 3 erase-and-root needs pinned neutron.img verified in-session, but it
  // must not block Prepare Continue — show it in Files with Get / pick anyway.
  if (CATALOG.byId['neutron'] && ids.indexOf('neutron') < 0) ids.push('neutron');
  return ids;
}

function buildDownloadList() {
  var root = $('dl-file-list');
  if (!root) return;
  root.textContent = '';
  var ids = downloadListIds();
  ids.forEach(function (id) {
    var f = CATALOG.byId[id];
    if (!f) return;
    var item = document.createElement('details');
    item.className = 'dl-file';
    item.setAttribute('data-catalog-id', f.id);

    var summary = document.createElement('summary');
    summary.className = 'dl-file-summary';

    var title = document.createElement('span');
    title.className = 'dl-file-title';
    title.textContent = catalogDisplayName(f);

    var meta = document.createElement('span');
    meta.className = 'dl-file-meta';
    meta.textContent = fmtSize(f.size);

    var status = document.createElement('span');
    status.className = 'dl-file-status';
    status.setAttribute('data-status', f.id);
    status.textContent = '—';

    var actions = document.createElement('span');
    actions.className = 'dl-file-actions';
    appendDlGetAction(actions, f);

    summary.appendChild(title);
    summary.appendChild(meta);
    summary.appendChild(status);
    summary.appendChild(actions);
    item.appendChild(summary);

    var panel = document.createElement('div');
    panel.className = 'dl-file-panel';

    function row(label, value, mono) {
      if (!value) return;
      var p = document.createElement('p');
      p.className = 'dl-file-detail';
      var strong = document.createElement('strong');
      strong.textContent = label + ': ';
      p.appendChild(strong);
      var span = document.createElement('span');
      if (mono) span.className = 'dl-file-mono';
      span.textContent = value;
      p.appendChild(span);
      panel.appendChild(p);
    }

    row('Filename', f.file, true);
    row('Author', f.author, false);
    if (f.license) row('License', f.license, false);
    if (f.purpose) {
      var purpose = document.createElement('p');
      purpose.className = 'dl-file-detail dl-file-purpose';
      purpose.textContent = f.purpose;
      panel.appendChild(purpose);
    }
    if (f.upstream) row('Source', f.upstream, false);
    if (f.url) {
      var linkRow = document.createElement('p');
      linkRow.className = 'dl-file-detail';
      var la = document.createElement('a');
      la.href = f.url;
      la.target = '_blank';
      la.rel = 'noreferrer';
      la.textContent = 'Open download page';
      la.className = 'dl-file-link';
      linkRow.appendChild(la);
      panel.appendChild(linkRow);
    }

    item.appendChild(panel);
    root.appendChild(item);
  });
  applyDownloadLock();
}

function buildDownloadTable() {
  buildDownloadList();
}

function setRow(id, text, cls) {
  var el = document.querySelector('[data-status="' + id + '"]');
  if (!el) return;
  el.textContent = text;
  el.className = 'dl-file-status' + (cls ? ' status ' + cls : '');
}

function clearBadLines() {
  var el = $('dl-results');
  if (el) el.innerHTML = '';
}

function badLine(msg) {
  var div = document.createElement('div');
  div.textContent = 'BAD: ' + msg;
  div.className = 'bad';
  $('dl-results').appendChild(div);
}

function refreshDownloadGate() {
  var ids = (typeof requiredCatalog === 'function') ? requiredCatalog() : CATALOG.list.map(function (f) { return f.id; });
  var missing = [];
  ids.forEach(function (id) {
    if (!VERIFIED[id]) {
      var f = CATALOG.byId[id];
      missing.push(f || { id: id, file: id });
    }
  });
  if (missing.length === 0) {
    setStatus('dl-msg', 'All ' + ids.length + ' files for this profile are verified.', 'ok');
    $('dl-next').disabled = false;
  } else {
    setStatus('dl-msg', missing.length + ' of ' + ids.length +
      ' still needed: ' + missing.map(function (f) { return catalogDisplayName(f); }).join(', '), 'wait');
    $('dl-next').disabled = true;
  }
  updateDlHubSummary(ids, missing);
  if (shownStep === 'download') updateCreditStatusRows();
  if (typeof renderStage === 'function') renderStage();
  if (typeof updateFbBootBar === 'function') updateFbBootBar();
  return missing;
}

function updateFbBootBar() {
  var st = $('fb-boot-status');
  var getBtn = $('fb-boot-get');
  var pickBtn = $('fb-boot-pick');
  if (!st) return;
  var ok = !!VERIFIED['neutron'];
  st.textContent = ok ? 'verified' : 'not verified';
  st.className = ok ? 'ok' : 'wait';
  if (getBtn) getBtn.disabled = !!ok;
  if (pickBtn) pickBtn.disabled = false;
}

var fbNeutronProbeDone = false;

function probeNeutronForFlash() {
  if (VERIFIED['neutron']) {
    updateFbBootBar();
    return Promise.resolve();
  }
  if (fbNeutronProbeDone) {
    updateFbBootBar();
    return Promise.resolve();
  }
  fbNeutronProbeDone = true;
  var msg = $('fb-boot-msg');
  function clearQuiet() {
    if (msg && msg.textContent.indexOf('checking') >= 0) setStatus('fb-boot-msg', '', '');
  }
  if (window.FLIP2_NATIVE && window.FLIP2_NATIVE.localFiles) {
    setStatus('fb-boot-msg', 'checking for a pinned copy on this PC…', 'wait');
    return window.FLIP2_NATIVE.localFiles().then(function (found) {
      var list = found.neutron;
      if (!list || !list.length) {
        clearQuiet();
        updateFbBootBar();
        return tryNeutronDownloadCache();
      }
      return tryCandidates('neutron', list).then(function (res) {
        if (res.ok) {
          setStatus('fb-boot-msg', 'verified (local copy).', 'ok');
          setRow('neutron', 'verified', 'ok');
          refreshDownloadGate();
          updateFbBootBar();
          return;
        }
        clearQuiet();
        updateFbBootBar();
        return tryNeutronDownloadCache();
      });
    }).catch(function () {
      clearQuiet();
      updateFbBootBar();
      return tryNeutronDownloadCache();
    });
  }
  return tryNeutronDownloadCache();
}

function tryNeutronDownloadCache() {
  if (VERIFIED['neutron']) return Promise.resolve();
  if (!window.FLIP2_NATIVE || !window.FLIP2_NATIVE.downloadFile) {
    updateFbBootBar();
    return Promise.resolve();
  }
  setStatus('fb-boot-msg', 'checking Downloads\flip2-wizard…', 'wait');
  return window.FLIP2_NATIVE.downloadFile('neutron').then(function (r) {
    return acceptBytes('neutron', r.bytes);
  }).then(function (res) {
    if (res.ok) {
      setStatus('fb-boot-msg', res.cached ? 'verified (cached download).' : 'verified.', 'ok');
      setRow('neutron', 'verified', 'ok');
      refreshDownloadGate();
    } else {
      setStatus('fb-boot-msg', '', '');
    }
    updateFbBootBar();
  }).catch(function () {
    setStatus('fb-boot-msg', '', '');
    updateFbBootBar();
  });
}

// A candidate the companion handed over — already on disk, or fetched here.
// It is kept only if its bytes hash to the pinned value for that catalog id.
function acceptBytes(id, bytes) {
  var f = CATALOG.byId[id];
  if (!f) return Promise.resolve({ ok: false, msg: id + ' is not in the catalog' });
  if (f.sha256 == null || f.size == null) {
    return Promise.resolve({
      ok: false,
      msg: (f.file || id) + ': catalog entry missing pinned size or SHA-256 — reload the page',
    });
  }
  var view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  return sha256Hex(view).then(function (hex) {
    if (hex !== f.sha256) {
      var installer = (f.file && f.file.indexOf('installer') >= 0) || (id && String(id).indexOf('installer') >= 0);
      var hint = installer
        ? ' Stale copy (repacks can keep the same size). Press Get again or remove the old file from Downloads.'
        : ' Patched builds can keep the same file size — delete Downloads/flip2-wizard/' + f.file +
          ' or any older copy in Downloads, then fetch again.';
      return { ok: false, msg: f.file + ': SHA-256 does not match the catalog pin.' + hint };
    }
    if (view.byteLength !== f.size) {
      return { ok: false, msg: f.file + ': ' + view.byteLength + ' bytes, expected ' + f.size };
    }
    VERIFIED[id] = view.buffer.slice(view.byteOffset, view.byteOffset + view.byteLength);
    return { ok: true, msg: f.file };
  });
}

function cleanErr(e) {
  var m = (e && e.message) || String(e);
  return m.replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
}

// Browser cannot fetch GitHub/F-Droid cross-origin; flip2burn.online mirrors pins under /packages/.
function catalogFetchUrl(entry) {
  if (!entry || !entry.file) return null;
  if (window.FLIP2_NATIVE && window.FLIP2_NATIVE.downloadFile) {
    return entry.url || null;
  }
  var base = '/packages/' + encodeURIComponent(entry.file);
  // Same file name + size can hide a rebuilt APK in browser/CDN cache; pin in query is ignored by S3/CF origin.
  if (entry.sha256) {
    base += '?pin=' + encodeURIComponent(entry.sha256.slice(0, 16));
  }
  return base;
}

function fetchOne(id, btn, opts) {
  opts = opts || {};
  if (!opts.skipGate && !downloadsAllowed()) {
    return Promise.resolve({ ok: false, msg: 'type yes under Prepare before downloading' });
  }
  var entry = CATALOG.byId[id];
  var fetchUrl = entry ? catalogFetchUrl(entry) : null;
  if (!entry || !fetchUrl) {
    setRow(id, 'local pin', 'wait');
    badLine((entry && entry.file ? entry.file : id) + ': no download URL; match the local pin');
    refreshDownloadGate();
    return Promise.resolve({ ok: false, msg: 'no download URL' });
  }
  if (btn) btn.disabled = true;
  if (!VERIFIED[id]) setRow(id, 'fetching…', '');
  var fetchP;
  if (window.FLIP2_NATIVE && window.FLIP2_NATIVE.downloadFile) {
    fetchP = window.FLIP2_NATIVE.downloadFile(id).then(function (r) {
      return acceptBytes(id, r.bytes);
    });
  } else {
    fetchP = fetch(fetchUrl, { mode: 'cors', credentials: 'omit', cache: 'no-store' }).then(function (res) {
      if (!res.ok) {
        throw new Error('HTTP ' + res.status + (res.statusText ? ' ' + res.statusText : ''));
      }
      return res.arrayBuffer();
    }).then(function (buf) {
      return acceptBytes(id, buf);
    });
  }
  return fetchP.then(function (res) {
    setRow(id, res.ok ? 'verified' : 'FAILED', res.ok ? 'ok' : 'bad');
    if (!res.ok) badLine(res.msg);
    refreshDownloadGate();
    return res;
  }).catch(function (e) {
    setRow(id, 'FAILED', 'bad');
    badLine(id + ': ' + cleanErr(e));
    refreshDownloadGate();
    return { ok: false, msg: cleanErr(e) };
  }).then(function (res) {
    if (btn) btn.disabled = opts.skipGate ? !!(VERIFIED[id]) : !downloadsAllowed();
    if (opts.skipGate && typeof updateFbBootBar === 'function') updateFbBootBar();
    return res;
  });
}

// Two folders can hold the same file name and only one be the right build, so
// every candidate is hashed in turn; a stale copy must not hide a good one.
// Report failure only when none of the copies matches the pin.
function tryCandidates(id, list) {
  var i = 0;
  function next() {
    if (VERIFIED[id]) return Promise.resolve({ ok: true });
    if (i >= list.length) {
      return Promise.resolve({
        ok: false,
        msg: id + ': ' + list.length + ' local cop' + (list.length === 1 ? 'y' : 'ies') +
          ' found, none matched the pinned SHA-256',
      });
    }
    var n = i++;
    return window.FLIP2_NATIVE.readLocal(id, n).then(function (r) {
      return acceptBytes(id, r.bytes);
    }).catch(function (e) {
      return { ok: false, msg: cleanErr(e) };
    }).then(function (res) {
      return res.ok ? res : next();
    });
  }
  return next();
}

function useLocalFiles() {
  if (!downloadsAllowed()) {
    applyDownloadLock();
    return;
  }
  var btn = $('dl-local-btn');
  btn.disabled = true;
  clearBadLines();
  setStatus('dl-msg', 'looking for copies already on this PC…', 'wait');
  return window.FLIP2_NATIVE.localFiles().then(function (found) {
    var ids = CATALOG.list.map(function (f) { return f.id; })
      .filter(function (id) { return found[id] && found[id].length && !VERIFIED[id]; });
    if (!ids.length) {
      setStatus('dl-msg', 'No new copies found on this PC. Use Download all here, or choose files you downloaded.', 'wait');
      return;
    }
    setStatus('dl-msg', 'checking ' + ids.length + ' file(s) already here…', 'wait');
    var seq = Promise.resolve();
    ids.forEach(function (id) {
      seq = seq.then(function () {
        return tryCandidates(id, found[id]).then(function (res) {
          setRow(id, res.ok ? 'verified' : 'FAILED', res.ok ? 'ok' : 'bad');
          if (!res.ok) badLine(res.msg);
        });
      });
    });
    return seq.then(refreshDownloadGate).then(maybeFetchVcomAfterCatalog);
  }).catch(function (e) {
    setStatus('dl-msg', 'could not read the local copies: ' + cleanErr(e), 'bad');
  }).then(function () { applyDownloadLock(); });
}

function downloadAll() {
  if (!downloadsAllowed()) {
    applyDownloadLock();
    return;
  }
  var btn = $('dl-fetch-btn');
  btn.disabled = true;
  var needIds = (typeof requiredCatalog === 'function')
    ? requiredCatalog()
    : CATALOG.list.map(function (f) { return f.id; });
  var todo = needIds.filter(function (id) {
    var f = CATALOG.byId[id];
    return f && catalogFetchUrl(f) && !VERIFIED[id];
  });
  if (!todo.length) {
    refreshDownloadGate();
    maybeFetchVcomAfterCatalog().then(function () { applyDownloadLock(); });
    return;
  }
  clearBadLines();
  setStatus('dl-msg', 'Starting download — first run often takes 10+ minutes. Files verify one at a time…', 'wait');
  var done = 0;
  var seq = Promise.resolve();
  todo.forEach(function (id) {
    seq = seq.then(function () {
      setStatus('dl-msg', 'downloading ' + (done + 1) + ' of ' + todo.length + '… (first run can take 10+ minutes)', 'wait');
      return fetchOne(id, null);
    }).then(function () { done += 1; });
  });
  seq.then(function () {
    var missing = refreshDownloadGate();
    var failed = missing.filter(function (f) { return catalogFetchUrl(f); });
    if (failed.length) {
      setStatus('dl-msg', failed.length + ' could not be downloaded. A server may be down — try again, or choose files you got another way.', 'bad');
    }
    return maybeFetchVcomAfterCatalog();
  }).then(function () { applyDownloadLock(); });
}

var VCOM_DIR_HINT = null;

function setVcomDlUi(state) {
  var row = $('dl-vcom-status');
  var val = $('dl-vcom-val');
  var guide = $('dl-vcom-guide');
  var note = $('dl-vcom-win-note');
  if (!row || !val) return;
  if (!state || !state.windows) {
    if (note) note.classList.add('hidden');
    row.classList.add('hidden');
    return;
  }
  if (note) note.classList.remove('hidden');
  row.classList.remove('hidden');
  if (state.ready) {
    val.textContent = 'Ready';
    val.className = 'ok';
    VCOM_DIR_HINT = state.dir || state.userDir;
    if (guide) guide.classList.remove('hidden');
  } else {
    val.textContent = 'Not downloaded';
    val.className = 'wait';
    if (guide) guide.classList.add('hidden');
  }
}

function refreshVcomDlStatus() {
  if (!window.FLIP2_NATIVE || !window.FLIP2_NATIVE.vcomDriverStatus) return Promise.resolve();
  return window.FLIP2_NATIVE.vcomDriverStatus().then(setVcomDlUi).catch(function () {});
}

function maybeFetchVcomAfterCatalog() {
  if (!window.FLIP2_NATIVE || !window.FLIP2_NATIVE.fetchVcomDriver) {
    return refreshVcomDlStatus();
  }
  return window.FLIP2_NATIVE.nativePlatform().then(function (info) {
    if (!info || info.platform !== 'win32') return refreshVcomDlStatus();
    return window.FLIP2_NATIVE.vcomDriverStatus().then(function (st) {
      if (st && st.ready) {
        setVcomDlUi(st);
        VCOM_DIR_HINT = st.dir;
        return Promise.resolve();
      }
      setStatus('dl-msg', 'Catalog done — fetching MediaTek VCOM driver…', 'wait');
      setVcomDlUi({ windows: true, ready: false });
      return window.FLIP2_NATIVE.fetchVcomDriver().then(function (r) {
      if (r && r.ok) {
        VCOM_DIR_HINT = r.dir;
        setVcomDlUi({ windows: true, ready: true, dir: r.dir });
        if (!r.cached) {
          openVcomInstallModal(r.dir);
        }
        setStatus('dl-msg', r.message || 'VCOM driver ready.', 'ok');
      } else {
        setVcomDlUi({ windows: true, ready: false });
        var why = (r && r.message) ? r.message : 'VCOM fetch failed';
        setStatus('dl-msg', why + ' — use Install walkthrough or Rooting step later.', 'bad');
      }
      return refreshVcomDlStatus();
      });
    });
  }).catch(function () { return refreshVcomDlStatus(); });
}

var vcomModalStripWasOpen = false;

function setVcomModalFolderDisplay() {
  var folder = $('vcom-modal-folder');
  if (!folder) return;
  if (VCOM_DIR_HINT) {
    folder.textContent = VCOM_DIR_HINT;
    folder.classList.remove('wait');
  } else {
    folder.textContent = '—';
    folder.classList.add('wait');
  }
}

function openVcomInstallModal(dir) {
  var modal = $('vcom-modal');
  if (!modal) return;
  VCOM_DIR_HINT = dir || VCOM_DIR_HINT;
  var details = $('get-ready-details');
  if (details) {
    vcomModalStripWasOpen = details.hasAttribute('open');
    details.removeAttribute('open');
  }
  document.body.classList.add('vcom-modal-open');
  setVcomModalFolderDisplay();
  modal.classList.remove('hidden');
  if (!VCOM_DIR_HINT && window.FLIP2_NATIVE && window.FLIP2_NATIVE.vcomDriverStatus) {
    window.FLIP2_NATIVE.vcomDriverStatus().then(function (st) {
      if (st && st.dir) {
        VCOM_DIR_HINT = st.dir;
        setVcomModalFolderDisplay();
      }
    }).catch(function () {});
  }
  requestAnimationFrame(function () {
    var folder = $('vcom-modal-folder');
    if (folder && folder.scrollIntoView) folder.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });
}

function closeVcomInstallModal() {
  var modal = $('vcom-modal');
  if (modal) modal.classList.add('hidden');
  document.body.classList.remove('vcom-modal-open');
  var details = $('get-ready-details');
  if (details && vcomModalStripWasOpen) details.setAttribute('open', '');
  vcomModalStripWasOpen = false;
}

function wireVcomModalAction(btn, fn) {
  if (!btn) return;
  var msg = $('vcom-modal-msg');
  btn.addEventListener('click', function () {
    btn.disabled = true;
    if (msg) {
      msg.textContent = '…';
      msg.className = 'status wait';
    }
    fn().then(function (r) {
      if (msg) {
        msg.textContent = r.message;
        msg.className = 'status ' + (r.ok ? 'ok' : 'bad');
      }
      if (r && r.dir) VCOM_DIR_HINT = r.dir;
      setVcomModalFolderDisplay();
    }).catch(function (e) {
      if (msg) {
        msg.textContent = e.message;
        msg.className = 'status bad';
      }
    }).then(function () { btn.disabled = false; });
  });
}

function initVcomDownloads() {
  var guide = $('dl-vcom-guide');
  var closeBtn = $('vcom-modal-close');
  if (!window.FLIP2_NATIVE) return;
  refreshVcomDlStatus();
  if (guide) {
    guide.addEventListener('click', function () { openVcomInstallModal(VCOM_DIR_HINT); });
  }
  if (closeBtn) closeBtn.addEventListener('click', closeVcomInstallModal);
  wireVcomModalAction($('vcom-modal-devmgr'), function () {
    return window.FLIP2_NATIVE.openWindowsDeviceManager();
  });
  wireVcomModalAction($('vcom-modal-folder-btn'), function () {
    return window.FLIP2_NATIVE.openVcomGuide();
  });
}

function checkDownloads(picked) {
  var seq = Promise.resolve();
  var results = [];
  picked.forEach(function (file) {
    seq = seq.then(function () {
      return file.arrayBuffer().then(function (buf) {
        return sha256Hex(buf).then(function (hex) {
          var match = null;
          for (var i = 0; i < CATALOG.list.length; i++) {
            if (CATALOG.list[i].sha256 === hex) { match = CATALOG.list[i]; break; }
          }
          if (match) {
            if (buf.byteLength !== match.size) {
              results.push({ id: match.id, ok: false, msg: match.file +
                ': hash matches but size is ' + buf.byteLength + ' B, expected ' + match.size });
              return;
            }
            VERIFIED[match.id] = buf;
            results.push({ id: match.id, ok: true, msg: match.file });
          } else {
            results.push({ id: null, ok: false, msg: file.name + ' — no catalog entry has this SHA-256' });
          }
        });
      });
    });
  });
  return seq.then(function () {
    results.forEach(function (r) {
      if (r.id) setRow(r.id, r.ok ? 'verified' : 'FAILED', r.ok ? 'ok' : 'bad');
      if (!r.ok) badLine(r.msg);
    });
    refreshDownloadGate();
  }).catch(function (e) {
    setStatus('dl-msg', 'could not read a picked file: ' + e.message, 'bad');
  });
}

function initDownloads() {
  buildDownloadTable();
  $('dl-fetch-btn').classList.remove('hidden');
  $('dl-fetch-btn').addEventListener('click', downloadAll);
  if (window.FLIP2_NATIVE && window.FLIP2_NATIVE.localFiles) {
    $('dl-local-btn').classList.remove('hidden');
    $('dl-local-btn').addEventListener('click', useLocalFiles);
    // Probe quietly so the user sees what is already here instead of
    // wondering whether the button will find anything.
    window.FLIP2_NATIVE.localFiles().then(function (found) {
      var need = requiredCatalog();
      var n = need.filter(function (id) { return found[id]; }).length;
      if (n > 0 && !Object.keys(VERIFIED).length) {
        setStatus('dl-msg', n + ' of ' + need.length +
          ' files for this profile are already on this PC. Press "Use files already on this PC".', 'wait');
      }
    }).catch(function () {});
  }
  $('dl-pick-btn').addEventListener('click', function () {
    if (!downloadsAllowed()) {
      applyDownloadLock();
      return;
    }
    $('dl-pick').click();
  });
  $('dl-pick').addEventListener('change', function () {
    var files = Array.prototype.slice.call(this.files);
    this.value = '';
    if (!files.length) return;
    if (!downloadsAllowed()) {
      applyDownloadLock();
      return;
    }
    clearBadLines();
    setStatus('dl-msg', 'checking ' + files.length + ' file(s)…', 'wait');
    checkDownloads(files);
  });
  $('dl-next').addEventListener('click', function () { showStep('udev'); });
  initVcomDownloads();
  applyDownloadLock();
}

// --- 3 · udev -----------------------------------------------------------------

function initUdev() {
  var rulesPre = $('udev-file');
  var winNote = $('udev-windows-note');
  var lead = $('udev-lead');
  var section = $('step-udev');
  $('udev-done').addEventListener('click', function () { showStep('usb'); });
  function showLinuxUdev() {
    if (winNote) winNote.classList.add('hidden');
    if (lead) lead.classList.remove('hidden');
    if (rulesPre) rulesPre.classList.remove('hidden');
    if (section) {
      var ol = section.querySelector('ol');
      var details = section.querySelector('details.apps-panel');
      if (ol) ol.classList.remove('hidden');
      if (details) details.classList.remove('hidden');
    }
    fetch('../51-android-flip2-adb.rules').then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.text();
    }).then(function (text) {
      if (rulesPre) rulesPre.textContent = text;
    }).catch(function (e) {
      if (rulesPre) rulesPre.textContent = 'could not load the rules file: ' + e.message;
    });
  }
  function showWindowsUdev() {
    if (lead) lead.classList.add('hidden');
    if (rulesPre) rulesPre.classList.add('hidden');
    if (winNote) winNote.classList.remove('hidden');
    if (section) {
      var ol = section.querySelector('ol');
      var details = section.querySelector('details.apps-panel');
      if (ol) ol.classList.add('hidden');
      if (details) details.classList.add('hidden');
    }
  }
  var platformP = window.FLIP2_NATIVE && window.FLIP2_NATIVE.nativePlatform
    ? window.FLIP2_NATIVE.nativePlatform()
    : Promise.resolve({ platform: 'browser', udevSupported: true });
  platformP.then(function (info) {
    if (info && info.platform === 'win32') showWindowsUdev();
    else showLinuxUdev();
  }).catch(function () { showLinuxUdev(); });
  if (window.FLIP2_NATIVE) {
    var nbtn = $('udev-native'), nmsg = $('udev-native-msg');
    window.FLIP2_NATIVE.nativePlatform().then(function (info) {
      if (!info.udevSupported) {
        if (nbtn) nbtn.classList.add('hidden');
        return;
      }
      if (nbtn) nbtn.classList.remove('hidden');
    }).catch(function () {
      if (nbtn) nbtn.classList.remove('hidden');
    });
    if (nbtn) nbtn.addEventListener('click', function () {
      nbtn.disabled = true;
      nmsg.textContent = 'waiting for the password prompt…';
      nmsg.className = 'status wait';
      window.FLIP2_NATIVE.udevStatus().then(function (st) {
        if (st.installed) return { ok: true, message: 'Rules are already in place.' };
        return window.FLIP2_NATIVE.installUdev();
      }).then(function (r) {
        nmsg.textContent = r.message;
        nmsg.className = 'status ' + (r.ok ? 'ok' : 'bad');
      }).catch(function (e) {
        nmsg.textContent = e.message;
        nmsg.className = 'status bad';
      }).then(function () { nbtn.disabled = false; });
    });
  }
}

// --- 4 · connect ----------------------------------------------------------------

// The phone's USB interface is exclusive: when another adb server already holds
// it, claiming fails with a bare DOMException that names a browser API and says
// nothing a person can act on. Say which process to stop instead.
function usbError(e, opts) {
  var m = (e && e.message) || String(e);
  var fastboot = opts && opts.fastboot;
  var companion = !!(window.FLIP2_NATIVE);
  if (e && e.name === 'NotFoundError') {
    if (companion) {
      return fastboot
        ? 'No fastboot USB device appeared. The Companion waits automatically (no picker). ' +
          'Confirm the phone is in fastboot after Start watching, VCOM/MTK drivers are installed, ' +
          'and Device Manager shows MediaTek 0E8D:201C — then press Connect to the phone again.'
        : 'No phone USB device appeared yet. The Companion selects automatically when exactly one ' +
          'allowed phone is plugged in (no browser picker). Replug the phone and try Connect again.';
    }
    return 'Device picker closed — plug in the phone and press Connect phone again.';
  }
  if (/No device selected/i.test(m)) {
    if (companion && fastboot) {
      return 'Fastboot was not selected in time. Leave the phone in fastboot, replug USB if needed, ' +
        'and press Connect to the phone again.';
    }
    return 'No USB device chosen. Press Connect to the phone again and pick the fastboot entry (not the preloader). Leave the picker open until you select one.';
  }
  if (/claimInterface/i.test(m) || /Unable to claim/i.test(m)) {
    return 'Another program is using the phone: the adb server on this computer. ' +
      'Run "adb kill-server" in a terminal, replug the phone, and press Pick phone again.';
  }
  return m;
}

function enableUsbContinue(message, cls) {
  setStatus('usb-msg', message, cls || 'ok');
  $('usb-next').disabled = false;
}

function onWebUsbAdbReady() {
  stripLastReady = { ok: true };
  setStatus('strip-phone', 'phone ready (WebUSB)', 'ok');
  var hint = $('strip-hint');
  if (hint) {
    hint.textContent =
      'Connected over WebUSB. Set up continues below; install needs root on the phone.';
  }
  setStripBox('caught');
  updateGetReadyCollapse();
  if (shownStep === 'download') updateCreditStatusRows();
  if (typeof refreshDeviceTransport === 'function') refreshDeviceTransport();
}

function onWebUsbLost() {
  if (window.FLIP2_NATIVE) return;
  stripLastReady = null;
  var hasWebUsb = typeof navigator !== 'undefined' && navigator.usb;
  setStatus('strip-phone', hasWebUsb ? 'no device — Connect phone' : 'needs Chrome or Companion', 'wait');
  var hint = $('strip-hint');
  if (hint) {
    hint.textContent = hasWebUsb
      ? 'WebUSB dropped. Expand Get ready and press Connect phone again.'
      : 'Use Chrome on Linux, or open this site inside Flip 2 Companion for host adb.';
  }
  setStripBox('live');
  updateGetReadyCollapse();
  if (typeof refreshDeviceTransport === 'function') refreshDeviceTransport();
}

window.flip2OnWebUsbLost = onWebUsbLost;

var webUsbConnectGen = 0;
var WEBUSB_CONNECT_MS = 90000;

function connectWebUsbAdb(options) {
  options = options || {};
  var showChooser = options.showChooserOnEmpty !== false;
  var getReady = !!options.getReady;
  var statusEl = getReady ? null : (options.statusEl || 'usb-msg');
  var gen = ++webUsbConnectGen;
  adbAuthUiShown = false;
  if (!navigator.usb) {
    if (!options.silent) {
      if (getReady) setStatus('strip-phone', 'needs Chrome or Companion', 'bad');
      else setStatus(statusEl, 'This browser has no WebUSB. Use Chrome on Linux.', 'bad');
    }
    if (typeof refreshDeviceTransport === 'function') refreshDeviceTransport();
    return Promise.reject(new Error('no WebUSB'));
  }
  if (!options.silent) {
    var connecting = options.connectingMsg || 'connecting…';
    if (getReady) setStatus('strip-phone', connecting, 'wait');
    else setStatus(statusEl, connecting, 'wait');
  }
  var work = ADBKEY.load().then(function () {
    if (gen !== webUsbConnectGen) return Promise.reject(new Error('superseded'));
    var pickP = showChooser ? ADB.pick() : ADB.pickFromGranted();
    return pickP.then(function () {
      if (gen !== webUsbConnectGen) return Promise.reject(new Error('superseded'));
      var logEl = $('usb-log');
      if (logEl) logEl.classList.remove('hidden');
      var grLog = $('get-ready-adb-log');
      if (getReady && grLog) {
        grLog.textContent = '';
        grLog.classList.remove('hidden');
      }
      ADB.log = adbLog;
      return ADB.connect();
    });
  }).then(function () {
    if (gen !== webUsbConnectGen) return false;
    if (!options.silent) {
      if (!getReady && statusEl === 'usb-msg') enableUsbContinue('Connected over ADB.', 'ok');
    }
    probeRooted();
    if (!window.FLIP2_NATIVE) onWebUsbAdbReady();
    return true;
  }).catch(function (e) {
    if (gen !== webUsbConnectGen) return false;
    if (e && e.noGranted) {
      if (!options.silent) {
        if (getReady) setStatus('strip-phone', 'no device — Connect phone', 'wait');
        else {
          setStatus(statusEl, 'No phone selected — plug in, pick the device, allow USB debugging.', 'wait');
        }
      }
      if (typeof refreshDeviceTransport === 'function') refreshDeviceTransport();
      return false;
    }
    if (e && e.message === 'superseded') return false;
    if (!options.silent) {
      var msg = usbError(e);
      if (window.FLIP2_NATIVE && window.FLIP2_NATIVE.wizardHostAdbReady) {
        msg += ' Or press Check host adb — Companion install does not need WebUSB.';
      }
      if (getReady) setStatus('strip-phone', 'no device — Connect phone', 'wait');
      else setStatus(statusEl, msg, 'bad');
    }
    if (typeof refreshDeviceTransport === 'function') refreshDeviceTransport();
    return Promise.reject(e);
  });
  var deadline = new Promise(function (_, reject) {
    setTimeout(function () {
      reject(new Error('Connect timed out — accept USB debugging on the phone, or run adb kill-server and try again.'));
    }, WEBUSB_CONNECT_MS);
  });
  return Promise.race([work, deadline]).catch(function (e) {
    if (gen !== webUsbConnectGen) return false;
    if (e && e.message === 'superseded') return false;
    if (!options.silent && e) {
      var msg = usbError(e);
      if (getReady) setStatus('strip-phone', 'no device — Connect phone', 'wait');
      else setStatus(statusEl, msg, 'bad');
    }
    if (typeof refreshDeviceTransport === 'function') refreshDeviceTransport();
    throw e;
  });
}

function autoConnectWebUsbOnLoad() {
  if (window.FLIP2_NATIVE || !navigator.usb) return;
  connectWebUsbAdb({
    silent: true,
    showChooserOnEmpty: false,
    getReady: true
  }).catch(function () {});
}

function checkHostAdb() {
  var N = window.FLIP2_NATIVE;
  if (!N || !N.wizardHostAdbReady) {
    return Promise.reject(new Error('host adb check requires Flip 2 Companion'));
  }
  setStatus('usb-msg', 'checking host adb…', 'wait');
  return N.wizardHostAdbReady().then(function (r) {
    if (r.ok) {
      enableUsbContinue(r.message || 'Phone ready over host adb.', 'ok');
      probeRootedHost(true);
      return;
    }
    setStatus('usb-msg', r.message || 'Phone not ready over adb.', 'bad');
    $('usb-next').disabled = true;
  });
}

function probeRootedHost(force) {
  var banner = $('usb-rooted-banner');
  if (!banner || !window.FLIP2_NATIVE || !window.FLIP2_NATIVE.wizardHostShell) return;
  if (hostRootProbeDone && !force) return;
  hostRootProbeDone = true;
  window.FLIP2_NATIVE.wizardHostShell({ cmd: "su 0 sh -c 'id'", timeoutMs: 15000 })
    .then(function (r) {
      if (r.ok && /uid=0/.test(r.stdout || '')) banner.classList.remove('hidden');
    })
    .catch(function () {});
}

function initUsb() {
  var hostBtn = $('usb-host-btn');
  var hint = $('usb-companion-hint');
  if (window.FLIP2_NATIVE && window.FLIP2_NATIVE.wizardHostAdbReady) {
    if (hint) hint.classList.remove('hidden');
    if (hostBtn) hostBtn.classList.remove('hidden');
    if (hostBtn) {
      hostBtn.addEventListener('click', function () {
        hostBtn.disabled = true;
        checkHostAdb().finally(function () { hostBtn.disabled = false; });
      });
    }
    // Do not call checkHostAdb() on load — it probes su and stacks with Device Refresh / strip.
  }
  $('usb-btn').addEventListener('click', function () {
    var btn = $('usb-btn');
    btn.disabled = true;
    connectWebUsbAdb({
      connectingMsg: 'picking…',
      showChooserOnEmpty: true
    }).finally(function () { btn.disabled = false; });
  });
  $('usb-next').addEventListener('click', function () { showStep('install'); });
  autoConnectWebUsbOnLoad();
}

function initGetReady() {
  var connectBtn = $('get-ready-connect');
  if (!connectBtn) return;
  connectBtn.addEventListener('click', function (ev) {
    ev.preventDefault();
    ev.stopPropagation();
    if (window.FLIP2_NATIVE) return;
    connectBtn.disabled = true;
    connectWebUsbAdb({
      connectingMsg: 'connecting…',
      showChooserOnEmpty: true,
      getReady: true
    }).finally(function () { connectBtn.disabled = false; });
  });
  updateGetReadyConnectButton();
  var resetKeyBtn = $('get-ready-reset-adb-key');
  if (resetKeyBtn && !window.FLIP2_NATIVE) {
    resetKeyBtn.addEventListener('click', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      resetKeyBtn.disabled = true;
      webUsbConnectGen++;
      ADBKEY.resetStoredKey()
        .then(function () {
          setStatus('strip-phone', 'new adb key', 'ok');
        })
        .catch(function () {
          setStatus('strip-phone', 'Could not reset key', 'bad');
        })
        .finally(function () { resetKeyBtn.disabled = false; });
    });
  } else if (resetKeyBtn && window.FLIP2_NATIVE) {
    resetKeyBtn.classList.add('hidden');
  }
}

// --- 5 · install ------------------------------------------------------------------

function initInstall() {
  var modal = $('inst-modal');
  $('inst-btn').addEventListener('click', function () {
    if (typeof openInstallModal === 'function') openInstallModal();
    else if (modal) modal.classList.remove('hidden');
  });
  if ($('inst-modal-cancel')) {
    $('inst-modal-cancel').addEventListener('click', function () {
      if (modal) modal.classList.add('hidden');
    });
  }
  if ($('inst-modal-go')) {
    $('inst-modal-go').addEventListener('click', function () {
      if (modal) modal.classList.add('hidden');
      runPushAndInstall();
    });
  }
  $('inst-retry').addEventListener('click', function () {
    this.classList.add('hidden');
    hideInstallErrorPanel();
    setStatus('inst-msg', '', '');
    var skip = $('inst-skip-verify');
    var hint = $('inst-wipe-hint');
    if (skip) skip.classList.add('hidden');
    if (hint) hint.classList.add('hidden');
    runPushAndInstall();
  });
  var instFreeSpace = $('inst-free-space');
  if (instFreeSpace) {
    instFreeSpace.addEventListener('click', function () {
      var btn = this;
      var log = makeLog('inst-log');
      log.classList.remove('hidden');
      btn.disabled = true;
      setStatus('inst-msg', 'Freeing space on phone…', 'wait');
      PIPE.freeStorage({ trimCaches: true }, log).then(function (r) {
        var freed = r && r.lines && r.lines.length ? r.lines.join(' ') : '';
        setStatus('inst-msg', 'Space freed. Tap Retry to push and install again.', 'ok');
        if (freed) log('done: ' + freed);
      }).catch(function (e) {
        setStatus('inst-msg', e.message || String(e), 'bad');
        log('error: ' + (e.message || e));
      }).then(function () {
        btn.disabled = false;
      });
    });
  }
  $('inst-next').addEventListener('click', function () { showStep('verify'); });
  var skipBtn = $('inst-skip-verify');
  if (skipBtn) {
    skipBtn.addEventListener('click', function () { showStep('verify'); });
  }
}

// --- 6 · verify ---------------------------------------------------------------------

function rebootDisconnectLooksOk(err) {
  var m = String((err && err.message) || err || '');
  if (/shell\s+reboot/i.test(m) && /command failed|device offline|no devices|ECONNRESET|broken pipe|EPIPE/i.test(m)) {
    return true;
  }
  return false;
}

function rebootSentStatus(onStatus) {
  if (onStatus) {
    onStatus('Restart sent — the phone rebooted and USB disconnected briefly (normal).', 'ok');
  }
}

function rebootPhone(onStatus) {
  var N = window.FLIP2_NATIVE;
  if (N && N.wizardHostShell) {
    return N.wizardHostShell({ cmd: 'reboot', timeoutMs: 60000 }).then(function (r) {
      rebootSentStatus(onStatus);
      return r;
    }).catch(function (e) {
      if (rebootDisconnectLooksOk(e)) {
        rebootSentStatus(onStatus);
        return;
      }
      throw e;
    });
  }
  return ADB.shell('reboot', function () {}).then(function () {
    rebootSentStatus(onStatus);
  }).catch(function (e) {
    if (rebootDisconnectLooksOk(e)) {
      rebootSentStatus(onStatus);
      return;
    }
    throw e;
  });
}

function initVerify() {
  var finish = $('ver-finish');
  function runVerify() {
    $('ver-btn').disabled = true;
    $('ver-recheck').classList.add('hidden');
    if (finish) finish.classList.add('hidden');
    updateVerifyCelebrate(false);
    var useHost = window.FLIP2_NATIVE && window.FLIP2_NATIVE.wizardHostVerify;
    setStatus('ver-msg', 'Checking phone…', 'wait');
    var logPre = $('ver-log');
    if (logPre) logPre.textContent = '';
    var log = makeLog('ver-log');
    var verifyShText = typeof VERIFY_SH === 'string' ? VERIFY_SH : new TextDecoder().decode(VERIFY_SH);
    var verifyP = useHost ? PIPE.hostVerify(verifyShText, log) : PIPE.verify(verifyShText, log);
    verifyP.then(function () {
      setStatus('ver-msg', 'All checks passed.', 'ok');
      updateVerifyCelebrate(true, logPre);
      if (finish) finish.classList.remove('hidden');
    }).catch(function (e) {
      setStatus('ver-msg', e.message, 'bad');
      updateVerifyCelebrate(false);
      $('ver-recheck').classList.remove('hidden');
    }).then(function () {
      $('ver-btn').disabled = false;
      unlockAdvancedFooter();
    });
  }
  $('ver-btn').addEventListener('click', runVerify);
  $('ver-recheck').addEventListener('click', runVerify);
  var rebootBtn = $('ver-reboot');
  if (rebootBtn) {
    rebootBtn.addEventListener('click', function () {
      rebootBtn.disabled = true;
      setStatus('ver-reboot-msg', 'Sending restart…', 'wait');
      rebootPhone(function (msg, cls) { setStatus('ver-reboot-msg', msg, cls); })
        .catch(function (e) {
          setStatus('ver-reboot-msg', e.message || String(e), 'bad');
        })
        .then(function () { rebootBtn.disabled = false; });
    });
  }
}

// --- rooting slice (erase-gated, not on the step bar) ----------------------------------

// Plain-language view of the mode the phone is in, from the companion's
// read-only USB scan. The same 120 s window BOOTROM.boot waits for.
var WATCH_MS = 120000;

// A transfer that stopped halfway leaves the bootloader waiting for a payload
// that will never arrive. It still shows up on USB exactly like a healthy one,
// so the only way to tell is that it stops answering. Nothing was written, and
// only a power cycle clears it.
var silentWake = false;

var PHONE_VIEW = {
  android:  { box: 'live',   cls: 'ok',   label: 'Android is running',
              hint: 'Nothing to do yet. Take the battery out and put it back in.' },
  absent:   { box: 'live',   cls: 'wait', label: 'phone is off USB',
              hint: 'Expected for a moment right after the battery comes out. This is the good sign.' },
  preloader:{ box: 'caught', cls: 'ok',   label: 'startup mode caught',
              hint: 'Keep the cable in — the wizard is taking over now.' },
  fastboot: { box: 'caught', cls: 'ok',   label: 'flashing mode',
              hint: 'The hard part is done. Continue below.' },
  bootrom:  { box: 'bad',    cls: 'bad',  label: 'wrong startup mode',
              hint: 'Do not continue. Unplug the cable, put the battery back, and start over.' },
  stuck:    { box: 'bad',    cls: 'bad',  label: 'not responding normally',
              hint: 'Hold the power button for about 10 seconds until it restarts, then let Android come up.' },
  conflict: { box: 'bad',    cls: 'bad',  label: 'two phone modes at once',
              hint: 'Unplug any other phone, then wait for this panel to settle.' },
  recovery: { box: 'bad',    cls: 'bad',  label: 'recovery, not a flash mode',
              hint: 'Reboot the phone to Android. Do not flash from this screen.' },
  mtp:      { box: 'live',   cls: 'wait', label: 'file transfer only',
              hint: 'Switch the USB mode or turn on USB debugging. This is not a flash mode.' },
  unknown:  { box: 'bad',    cls: 'bad',  label: 'cannot read USB',
              hint: 'The companion could not list USB devices.' }
};

// What to tell someone when the phone is not in a state the wizard can use.
// Each entry is a numbered list of physical actions; the panel replaces itself
// the moment the phone answers, so nobody has to know what to look for.
var WAKE = {
  stuck: {
    title: 'Wake the phone first',
    hint: 'The phone is in a mode nothing can use. This takes about a minute.',
    steps: [
      'Hold the phone\u2019s power button down for about 10 seconds, until the screen goes dark.',
      'Let go, then wait for the home screen to come back.',
      'Leave the USB cable plugged in. This panel changes on its own when the phone is ready.'
    ]
  },
  bootrom: {
    title: 'Phone is in the wrong mode',
    hint: 'Nothing was written to the phone. Get it back to Android before continuing.',
    steps: [
      'Unplug the USB cable.',
      'Hold the power button for about 10 seconds, until the screen goes dark.',
      'Plug the cable back in and wait for the home screen. This panel changes on its own.'
    ]
  },
  silent: {
    title: 'The phone stopped answering',
    hint: 'Nothing was written to the phone. A power cycle gets it back — then start the catch step again.',
    steps: [
      'Unplug the USB cable.',
      'Take the battery out, wait a moment, and put it back in.',
      'Leave the cable out until the phone has finished starting normally.',
      'Plug the cable back in and wait for this panel to say the phone is running Android.',
      'Then press Start watching again and repeat the catch step.'
    ]
  },
  conflict: {
    title: 'Two phones on USB',
    hint: 'The wizard cannot tell which device to use.',
    steps: [
      'Unplug every other phone or USB device.',
      'Leave this Flip 2\u2019s cable plugged in. This panel changes on its own.'
    ]
  },
  unknown: {
    title: 'Cannot see the phone',
    hint: 'The companion could not read the USB device list.',
    steps: [
      'Unplug the phone and plug it back in.',
      'If this does not clear, restart the Companion app.'
    ]
  }
};

var watching = false;
// Which wake card is on screen. The state poller runs once a second, and
// rebuilding the list every tick would fight the user's scroll and flash the
// panel; only rewrite it when the card actually changes.
var wakeShown = null;

// Only one stage of the rooting step is ever on screen. Showing catch, flash
// and finish together was the reason it was hard to know what to read.
var stageName = null;

// One place decides which part of the rooting step is on screen: the current
// stage, unless a wake card is up. Splitting this out means a wake card can
// take over from any stage and hand control straight back when it clears,
// instead of leaving two panels side by side to compete for attention.
function renderStage() {
  var woken = !$('wake-box').classList.contains('hidden');
  var name = stageName || 'backup';
  var stageBackup = $('stage-backup');
  if (stageBackup) stageBackup.classList.toggle('hidden', woken || name !== 'backup');
  $('stage-catch').classList.toggle('hidden', woken || name !== 'catch');
  $('stage-flash').classList.toggle('hidden', woken || name !== 'flash');
  $('after-box').classList.toggle('hidden', woken || name !== 'done');
  // Reloading the page clears VERIFIED, so someone can arrive at the install
  // stage with nothing checked and only find out when the button refuses. Say
  // it up front instead, pointing back at the file step that sets it.
  $('fb-need').classList.toggle('hidden', name !== 'flash' || !!VERIFIED['neutron']);
  if (name === 'flash') {
    updateFbBootBar();
    if (typeof probeNeutronForFlash === 'function') probeNeutronForFlash();
  }
}

function setStage(name) {
  stageName = name;
  renderStage();
}

function showWake(mode) {
  var w = WAKE[mode];
  $('wake-box').classList.remove('hidden');
  renderStage();
  // Listening cannot succeed from here, so do not offer the button.
  $('boot-btn').disabled = true;
  if (wakeShown === mode) return;
  wakeShown = mode;
  $('wake-title').textContent = w.title;
  $('wake-title').className = 'status bad';
  $('wake-hint').textContent = w.hint;
  var ol = $('wake-steps');
  ol.textContent = '';
  w.steps.forEach(function (text) {
    var li = document.createElement('li');
    li.textContent = text;
    ol.appendChild(li);
  });
}

function hideWake() {
  $('wake-box').classList.add('hidden');
  wakeShown = null;
  renderStage();
  $('boot-btn').disabled = watching;
}

// The phone passes through Android, off-USB, preloader and fastboot in about a
// second during the handover, and each of those used to repaint the status line
// on its own tick. Hold a mode for a moment before publishing it so the label
// on screen is still true when someone reads it.
var MODE_SETTLE_MS = 900;
var shownMode = null, pendingMode = null, pendingSince = 0;

function showPhoneState(state) {
  var mode = (state && state.mode) || 'unknown';
  var now = Date.now();
  if (mode !== pendingMode) { pendingMode = mode; pendingSince = now; }
  if (mode !== shownMode && now - pendingSince < MODE_SETTLE_MS) return;
  if (mode === shownMode) return;
  shownMode = mode;

  // Leaving fastboot means the power cycle happened, so the next fastboot is a
  // fresh one. Clear the flag rather than keeping it for the rest of the session.
  if (mode !== 'fastboot') silentWake = false;

  // Once the phone has been caught, stage 2 has its own status line and this
  // panel is off screen. Do not narrate USB modes for a stage nobody can see.
  if (stageName === 'flash' || stageName === 'done') return;

  var view = PHONE_VIEW[mode] || PHONE_VIEW.unknown;
  var box = $('now-box');
  box.className = 'now' + (view.box ? ' ' + view.box : '');
  setStatus('phone-now', view.label, view.cls);
  $('phone-hint').textContent = view.hint;
  // A wedged bootloader is still on USB looking exactly like a healthy one; the
  // only difference is that it stopped answering. Once a command has timed out,
  // show the power-cycle card instead of telling anyone it is ready to flash.
  if (silentWake && mode === 'fastboot') {
    showWake('silent');
    return;
  }
  // Stage 1 needs Web Serial (Start watching), not adb visibility. On Windows the
  // companion often cannot list preloader; unknown/absent/android are expected during
  // the battery pull — do not cover the catch panel with a wake card.
  var catchStage = stageName === 'catch' || stageName === 'backup' || stageName === null;
  var catchOkModes = { absent: 1, android: 1, unknown: 1 };
  if (catchStage && catchOkModes[mode]) {
    hideWake();
  } else if (WAKE[mode]) showWake(mode); else hideWake();
  if (mode === 'fastboot') showFastbootSection();
}

// The preloader repeats READY while it hands over, so the confirm read can
// finish on a reply the page rejects even though the phone has already jumped
// to flashing mode. USB is the authority: if the phone is in fastboot, open
// the next stage and retire any stale listening error instead of stranding the
// user on it.
function showFastbootSection() {
  if (stageName === 'flash' || stageName === 'done') return;
  watching = false;
  stopWatchClock(true);
  setStage('flash');
  clearStripInstall();
  setStatus('boot-msg', 'The phone is in flashing mode.', 'ok');
  // Whatever went wrong before the power cycle no longer describes this phone.
  setStatus('fb-msg', '', '');
  $('boot-btn').disabled = true;
}

function pollPhoneState() {
  if (!window.FLIP2_NATIVE || !window.FLIP2_NATIVE.phoneState) {
    setStatus('phone-now', 'not visible in a plain browser', 'wait');
    $('phone-hint').textContent = 'Open this page in the Flip 2 Companion app to see the live phone state.';
    hideWake();
    return;
  }
  window.FLIP2_NATIVE.phoneState().then(showPhoneState).catch(function () {
    setStatus('phone-now', 'cannot read USB', 'bad');
    hideWake();
  });
}

var watchTimer = null;
var phonePoller = null;
var stripPoller = null;
var stripGen = 0;
var stripShownMode = null;
var stripPendingMode = null;
var stripPendingSince = 0;
var stripReadyInFlight = false;
var stripLastReady = null;
// One shot per adb-ready session — repeated su 0 polls spam Magisk superuser prompts.
var hostRootProbeDone = false;
var STRIP_SETTLE_MS = 900;
var STRIP_IPC_MS = 8000;

function ipcWithTimeout(promise, ms, label) {
  return new Promise(function (resolve, reject) {
    var done = false;
    var timer = setTimeout(function () {
      if (done) return;
      done = true;
      reject(new Error((label || 'Companion') + ' timed out after ' + ms + ' ms'));
    }, ms);
    Promise.resolve(promise).then(function (v) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(v);
    }, function (e) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      reject(e);
    });
  });
}

// Everyday copy. The rooting panel still owns the battery-pull wording.
var STRIP_COPY = {
  absent: { box: 'live', cls: 'wait', label: 'no Flip2 on USB',
    hint: 'Plug the phone in. This bar stays at the top while you scroll.' },
  recovery: { box: 'bad', cls: 'bad', label: 'recovery',
    hint: 'Reboot the phone to Android. Do not flash from this screen.' },
  mtp: { box: 'live', cls: 'wait', label: 'file transfer only',
    hint: 'Switch the USB mode or turn on USB debugging. This is not a flash mode.' },
  preloader: { box: 'bad', cls: 'bad', label: 'preloader',
    hint: 'The phone is in the preloader. Power it back to Android. Do not flash from this screen.' },
  fastboot: { box: 'caught', cls: 'ok', label: 'flashing mode',
    hint: 'Continue below: Connect to the phone, then Install boot image. Prepare install is for after Android boots with root.' },
  bootrom: { box: 'bad', cls: 'bad', label: 'bootrom',
    hint: 'The phone is in the bootrom. Power it back to Android. Do not flash from this screen.' },
  stuck: { box: 'bad', cls: 'bad', label: 'not in Android',
    hint: 'Power-cycle the phone back to Android. Do not flash from this screen.' },
  conflict: { box: 'bad', cls: 'bad', label: 'more than one phone',
    hint: 'Unplug the other phone so only one Flip2 is on USB.' },
  unknown: { box: 'live', cls: 'wait', label: 'USB not recognized',
    hint: 'Companion could not match this USB device.' }
};

function setStripBox(box) {
  var strip = $('live-strip');
  if (!strip) return;
  strip.classList.remove('live', 'caught', 'bad');
  strip.classList.add(box || 'live');
}

function paintStripPhone(mode, ready) {
  var copy = STRIP_COPY[mode] || STRIP_COPY.unknown;
  var label = copy.label;
  var hint = copy.hint;
  var cls = copy.cls;
  var box = copy.box;
  if (mode === 'android') {
    if (ready && ready.ok) {
      label = 'phone ready';
      hint = 'USB debugging is allowed. Phone, Profile, Bundled Apps, and Prepare stay on this page. This bar stays at the top while you scroll.';
      cls = 'ok';
      box = 'caught';
    } else if (ready && ready.checking) {
      label = 'checking USB debugging';
      hint = 'Android is on USB. Companion is checking whether debugging is allowed. This is not a wipe.';
      cls = 'wait';
      box = 'live';
    } else {
      label = 'accept the debugging prompt';
      hint = 'Android is on USB, but adb is not allowed yet. Accept the prompt on the phone. This is not a wipe.';
      cls = 'wait';
      box = 'live';
    }
  }
  setStatus('strip-phone', label, cls);
  var hintEl = $('strip-hint');
  if (hintEl) hintEl.textContent = hint;
  setStripBox(box);
  if (mode === 'fastboot' && isRootingFlashStage()) clearStripInstall();
  updateGetReadyCollapse();
  if (shownStep === 'download') updateCreditStatusRows();
}

function pollStripPhone() {
  var N = window.FLIP2_NATIVE;
  if (!N || !N.phoneState) {
    if ((stripLastReady && stripLastReady.ok) || (typeof ADB !== 'undefined' && ADB && ADB.connected)) {
      return;
    }
    var hasWebUsb = typeof navigator !== 'undefined' && navigator.usb;
    setStatus('strip-phone', hasWebUsb ? 'plug in — Connect phone' : 'needs Chrome or Companion', 'wait');
    var plain = $('strip-hint');
    if (plain) {
      plain.textContent = hasWebUsb
        ? 'Expand Get ready and press Connect phone (WebUSB), or use Set up → Connect. Companion gives host adb, Managed Apply, and easier downloads.'
        : 'Use Chrome on Linux, or open this site inside Flip 2 Companion for host adb.';
    }
    setStripBox('live');
    return;
  }
  var gen = ++stripGen;
  ipcWithTimeout(N.phoneState(), STRIP_IPC_MS, 'USB check').then(function (state) {
    if (gen !== stripGen) return;
    var mode = (state && state.mode) || 'unknown';
    var now = Date.now();
    if (mode !== stripShownMode) {
      if (mode !== stripPendingMode) {
        stripPendingMode = mode;
        stripPendingSince = now;
      }
      if (stripShownMode && (now - stripPendingSince) < STRIP_SETTLE_MS) return;
    }
    stripShownMode = mode;
    stripPendingMode = mode;
    if (mode !== 'android') {
      stripLastReady = null;
      hostRootProbeDone = false;
      stripAutoRefreshDone = false;
      paintStripPhone(mode, null);
      return;
    }
    if (!N.wizardHostAdbReady) {
      paintStripPhone('android', { ok: false });
      return;
    }
    // A one-second tick must not cancel an adb check that is still running,
    // and it must not paint "phone ready" from the USB mode alone.
    paintStripPhone('android', stripLastReady || { checking: true });
    if (stripReadyInFlight) return;
    stripReadyInFlight = true;
    ipcWithTimeout(N.wizardHostAdbReady(), STRIP_IPC_MS, 'adb check').then(function (ready) {
      stripReadyInFlight = false;
      if (stripShownMode !== 'android') return;
      var prevReady = stripLastReady;
      stripLastReady = (ready && ready.ok) ? { ok: true } : { ok: false };
      paintStripPhone('android', stripLastReady);
      maybeRefreshPhoneOnStripReady(prevReady, stripLastReady);
      // Root is checked inside refreshPhone(); no separate su probe here.
    }).catch(function () {
      stripReadyInFlight = false;
      if (stripShownMode !== 'android') return;
      var prevReady = stripLastReady;
      stripLastReady = { ok: false };
      paintStripPhone('android', stripLastReady);
      maybeRefreshPhoneOnStripReady(prevReady, stripLastReady);
    });
  }).catch(function () {
    if (gen !== stripGen) return;
    setStatus('strip-phone', 'cannot read USB', 'bad');
    var hintEl = $('strip-hint');
    if (hintEl) hintEl.textContent = 'Companion could not list USB devices.';
    setStripBox('bad');
  });
}

var stripAutoRefreshBusy = false;
var stripAutoRefreshDone = false;

function maybeRefreshPhoneOnStripReady(prevReady, nextReady) {
  if (!nextReady || !nextReady.ok) return;
  var gainedReady = !prevReady || !prevReady.ok;
  if (!gainedReady) return;
  if (typeof refreshPhone !== 'function') return;
  if (stripAutoRefreshBusy) return;
  if (stripAutoRefreshDone) return;
  stripAutoRefreshBusy = true;
  stripAutoRefreshDone = true;
  refreshPhone(true);
  setTimeout(function () { stripAutoRefreshBusy = false; }, 2500);
}

function startStripPoller() {
  if (stripPoller) return;
  pollStripPhone();
  stripPoller = setInterval(pollStripPhone, 1000);
}

function startWatchClock() {
  var started = Date.now();
  stopWatchClock();
  var bar = $('boot-bar'), count = $('boot-count');
  bar.classList.remove('run');
  bar.style.width = '0%';
  count.classList.remove('hidden');
  watchTimer = setInterval(function () {
    var left = Math.max(WATCH_MS - (Date.now() - started), 0);
    bar.style.width = Math.round((WATCH_MS - left) / WATCH_MS * 100) + '%';
    count.textContent = 'Listening for the phone — ' + Math.ceil(left / 1000) +
      ' s left. ' + (left > 0 ? 'Take the battery out and put it back in now.' : '');
  }, 200);
}

function stopWatchClock(caught) {
  if (watchTimer) { clearInterval(watchTimer); watchTimer = null; }
  var bar = $('boot-bar'), count = $('boot-count');
  if (caught) {
    bar.classList.add('run');
    bar.style.width = '100%';
    count.textContent = 'Caught it.';
  } else {
    count.textContent = '';
    count.classList.add('hidden');
    bar.style.width = '0%';
  }
}

function initPreloaderDriversWin() {
  var note = $('preloader-drivers-win-note');
  var vcomBtn = $('preloader-vcom-guide');
  var devmgrBtn = $('preloader-device-manager');
  var msg = $('preloader-drivers-msg');
  if (!window.FLIP2_NATIVE || !note) return;
  window.FLIP2_NATIVE.nativePlatform().then(function (info) {
    if (!info || info.platform !== 'win32') return;
    note.classList.remove('hidden');
    if (vcomBtn) vcomBtn.classList.remove('hidden');
    if (devmgrBtn) devmgrBtn.classList.remove('hidden');
  }).catch(function () {});
  function wire(btn, fn) {
    if (!btn) return;
    btn.addEventListener('click', function () {
      btn.disabled = true;
      if (msg) {
        msg.textContent = '…';
        msg.className = 'status wait';
      }
      fn().then(function (r) {
        if (msg) {
          msg.textContent = r.message;
          msg.className = 'status ' + (r.ok ? 'ok' : 'bad');
        }
      }).catch(function (e) {
        if (msg) {
          msg.textContent = e.message;
          msg.className = 'status bad';
        }
      }).then(function () { btn.disabled = false; });
    });
  }
  if (vcomBtn) {
    vcomBtn.addEventListener('click', function () {
      openVcomInstallModal(VCOM_DIR_HINT);
    });
  }
  wire(devmgrBtn, function () { return window.FLIP2_NATIVE.openWindowsDeviceManager(); });
}

function initRoot() {
  initPreloaderDriversWin();
  $('root-link').addEventListener('click', function (ev) {
    ev.preventDefault();
    showStep('root');
    pollPhoneState();
  });
  $('erase-input').addEventListener('input', function () {
    $('root-open').disabled = this.value.trim() !== 'erase';
  });
  $('root-open').addEventListener('click', function () {
    $('root-body').classList.remove('hidden');
    $('wake-box').classList.add('hidden');
    $('boot-btn').disabled = false;
    // A fresh run starts at stage 1 with clean status lines. Anything left over
    // from an earlier attempt — a red failure, a "Caught it" from last time —
    // describes a phone that is no longer where it was.
    stageName = null;
    wakeShown = null;
    shownMode = null;
    pendingMode = null;
    silentWake = false;
    watching = false;
    setStatus('boot-msg', '', '');
    setStatus('fb-msg', '', '');
    setStatus('phone-now', 'checking…', '');
    $('phone-hint').textContent = '';
    $('boot-count').textContent = '';
    $('boot-count').classList.add('hidden');
    $('boot-bar').classList.remove('run');
    $('boot-bar').style.width = '0%';
    $('boot-log').textContent = '';
    $('boot-log').classList.add('hidden');
    $('fb-log').textContent = '';
    $('fb-log').classList.add('hidden');
    setStage('backup');
    if (typeof window.refreshAllBackupInfo === 'function') window.refreshAllBackupInfo(false);
    pollPhoneState();
    if (!phonePoller) phonePoller = setInterval(pollPhoneState, 1000);
  });
  var rootBackupNext = $('root-backup-next');
  if (rootBackupNext) {
    rootBackupNext.addEventListener('click', function () {
      setStage('catch');
      pollPhoneState();
    });
  }
  $('boot-btn').addEventListener('click', function () {
    if (!navigator.serial) {
      setStatus('boot-msg', 'This browser cannot talk to USB serial. Use the Companion app.', 'bad');
      return;
    }
    watching = true;
    this.disabled = true;
    $('boot-log').classList.remove('hidden');
    setStatus('boot-msg', window.FLIP2_NATIVE
      ? 'listening… Companion will auto-connect when the preloader (0e8d:2000) appears — remove battery, reinsert'
      : 'listening… pick the preloader in the port chooser — do not Cancel', 'wait');
    startWatchClock();
    BOOTROM.log = makeLog('boot-log');
    BOOTROM.boot('FASTBOOT').then(function () {
      watching = false;
      stopWatchClock(true);
      setStatus('boot-msg', 'Caught the phone. It is in flashing mode.', 'ok');
      setStage('flash');
    }).catch(function (e) {
      watching = false;
      stopWatchClock(false);
      $('boot-log').classList.remove('hidden');
      $('boot-log').textContent += e.message + '\n';
      if (e.message.indexOf('HARD STOP') === 0) {
        setStatus('boot-msg', 'Stopped: the phone answered unexpectedly. Nothing was written. Do not retry.', 'bad');
        return;
      }
      setStatus('boot-msg', 'Did not catch it. Try again — take the battery out and put it back in.', 'bad');
      $('boot-btn').disabled = false;
    });
  });
}

// --- fastboot (erase-gated slice, step 2 after the bootrom handshake) ---

function initFastboot() {
  var log = makeLog('fb-log');
  FASTBOOT.log = log;
  function stage(name) {
    ['fb-pick', 'fb-unlock', 'fb-flash', 'fb-reboot'].forEach(function (id) {
      $(id).disabled = true;
    });
    $(name).disabled = false;
  }
  $('fb-pick').addEventListener('click', function () {
    if (!navigator.usb) {
      setStatus('fb-msg', 'This browser has no WebUSB. Use Chrome on Linux.', 'bad');
      return;
    }
    // The factory slice points FASTBOOT.log at its own pane when it connects and
    // nothing puts it back, so a rooting flash after a factory run would write
    // its download and flash lines into the other slice's log.
    FASTBOOT.log = log;
    setStatus('fb-msg', 'connecting…', 'wait');
    FASTBOOT.pick().then(function () {
      return FASTBOOT.connect();
    }).then(function () {
      // Read the phone's identity and lock state before offering any write.
      // The serial is shown, never assumed, so a second phone on the bus cannot
      // be flashed by mistake.
      return FASTBOOT.getvar('serialno').then(function (serial) {
        var s = String(serial || '').trim();
        log('serialno: ' + (s || '(none reported)'));
        return FASTBOOT.getvar('unlocked').then(function (u) {
          var unlocked = /yes/i.test(String(u || ''));
          log('unlocked: ' + (unlocked ? 'yes' : 'no'));
          if (unlocked) {
            setStatus('fb-msg', 'Connected. This phone is already unlocked, so it does not need to be erased again — go straight to installing the boot image.', 'ok');
            stage('fb-flash');
            return;
          }
          setStatus('fb-msg', 'Connected. Unlock next: the phone will ask you to confirm on its keypad.', 'ok');
          stage('fb-unlock');
        });
      });
    }).catch(function (e) {
      setStatus('fb-msg', usbError(e, { fastboot: true }), 'bad');
      stage('fb-pick');
      // A timed-out command means the bootloader is still there but no longer
      // reading. Only a power cycle clears that, so show the card that says so
      // instead of leaving a bare error on the line.
      if (e && e.stopped) {
        silentWake = true;
        showWake('silent');
      }
    });
  });
  $('fb-unlock').addEventListener('click', function () {
    setStatus('fb-msg', 'Confirm on the phone keypad…', 'wait');
    FASTBOOT.unlock(function (line) { log('INFO: ' + line); }).then(function () {
      return FASTBOOT.release();
    }).then(function () {
      setStatus('fb-msg', 'Unlocked and erased. Press Connect to the phone again — the phone may have rebooted into fastboot.', 'ok');
      log('Released WebUSB after unlock. Connect again if flash buttons stay disabled.');
      stage('fb-pick');
    }).catch(function (e) {
      setStatus('fb-msg', usbError(e, { fastboot: true }), 'bad');
      if (e && e.stopped) {
        silentWake = true;
        showWake('silent');
      }
    });
  });
  $('fb-flash').addEventListener('click', function () {
    var neutron = VERIFIED['neutron'];
    if (!neutron) {
      setStatus('fb-msg', 'Boot image is not verified — use Download & verify or Choose file… above.', 'bad');
      return;
    }
    setStatus('fb-msg', 'installing the boot image…', 'wait');
    FASTBOOT.flashBoot(new Uint8Array(neutron), function (line) { log('INFO: ' + line); },
      function (sent, total) { setStatus('fb-msg', 'sending ' + Math.round(sent / 1024) + ' / ' + Math.round(total / 1024) + ' KiB…', 'wait'); })
      .then(function () {
        setStatus('fb-msg', 'Boot image installed.', 'ok');
        stage('fb-reboot');
      }).catch(function (e) {
        setStatus('fb-msg', usbError(e, { fastboot: true }), 'bad');
      });
  });
  $('fb-reboot').addEventListener('click', function () {
    setStatus('fb-msg', 'restarting…', 'wait');
    FASTBOOT.reboot().then(function () {
      setStatus('fb-msg', 'Restarted.', 'ok');
      // The phone is wiped and will not answer adb for a few minutes, so the
      // remaining work happens on the phone itself. Show it instead of prose.
      setStage('done');
    }).catch(function (e) {
      setStatus('fb-msg', usbError(e, { fastboot: true }), 'bad');
    });
  });
  var getBtn = $('fb-boot-get');
  var pickBtn = $('fb-boot-pick');
  var fileInput = $('fb-boot-file');
  if (getBtn) {
    getBtn.addEventListener('click', function () {
      setStatus('fb-boot-msg', 'downloading…', 'wait');
      fetchOne('neutron', getBtn, { skipGate: true }).then(function (res) {
        if (res.ok) {
          setStatus('fb-boot-msg', 'verified.', 'ok');
        } else {
          setStatus('fb-boot-msg', res.msg || 'download failed', 'bad');
        }
        updateFbBootBar();
      });
    });
  }
  if (pickBtn && fileInput) {
    pickBtn.addEventListener('click', function () { fileInput.click(); });
    fileInput.addEventListener('change', function () {
      var files = Array.prototype.slice.call(this.files);
      this.value = '';
      if (!files.length) return;
      setStatus('fb-boot-msg', 'checking…', 'wait');
      checkDownloads(files).then(function () {
        if (VERIFIED['neutron']) {
          setStatus('fb-boot-msg', 'verified.', 'ok');
        } else {
          setStatus('fb-boot-msg', 'No matching pinned neutron.img in selection.', 'bad');
        }
        updateFbBootBar();
      });
    });
  }
  updateFbBootBar();
  stage('fb-pick');
}

// --- return-to-factory slice (factory-gated, not on the step bar) -------------

// The image this slice writes is this phone's own boot partition, saved by the
// wizard on this visit or an earlier one. It has no upstream pin, so it must
// never satisfy the rooting path, and neutron.img must never satisfy this one.
// Only a copy re-read off disk and re-hashed in step 2 lands in FACTORY_VERIFIED.
var FACTORY_PICKED = null;    // the copy chosen in step 1, with its recorded hash
var FACTORY_VERIFIED = null;  // { bytes, sha256, path } after the disk re-check
var FACTORY_CURRENT = null;   // this phone's identity, after a fresh dump
var FACTORY_COPIES = [];      // copies found on this computer, newest first
var factoryStageName = null;

var FACTORY_STAGES = ['backup', 'verify', 'flash', 'reboot', 'wipe', 'done'];

// The 4058G boot partition is 24 MiB. The device rejects anything larger in the
// DATA phase anyway, but refusing here keeps a wrong file off the wire entirely.
var BOOT_PARTITION = 25165824;

// The same one-thing-on-screen rule the rooting step uses, kept as its own
// stage machine so a half-finished run in either slice cannot leak across.
function facStage(name) {
  factoryStageName = name;
  FACTORY_STAGES.forEach(function (s) {
    $('fac-stage-' + s).classList.toggle('hidden', s !== name);
  });
  $('fac-need-copy').classList.toggle('hidden', name !== 'flash' || !!FACTORY_VERIFIED);
}

function facWhen(iso) {
  var d = new Date(iso);
  return isNaN(d.getTime()) ? 'date not recorded' : d.toLocaleString();
}

// One line per saved copy: when it was taken, and off which phone.
function facCopyLabel(c) {
  var bits = [facWhen(c.takenAt)];
  if (c.model) bits.push(c.model);
  bits.push(c.serial || 'phone not recorded');
  return bits.join(' · ') + ' — ' + Math.round(c.size / 1024) + ' KiB';
}

function factRow(box, label, value, cls) {
  var row = document.createElement('div');
  row.className = 'now-row';
  var l = document.createElement('span');
  l.className = 'now-label';
  l.textContent = label;
  var v = document.createElement('span');
  v.className = 'status' + (cls ? ' ' + cls : '');
  v.textContent = value;
  row.appendChild(l);
  row.appendChild(v);
  box.appendChild(row);
}

function initFactory() {
  // Typing the word is not enough on its own: three separate things have to be
  // acknowledged, so nobody arrives here holding one of them and guessing.
  function gate() {
    var word = $('factory-input').value.trim() === 'factory';
    var acks = $('fac-ack-copy').checked && $('fac-ack-wipe').checked && $('fac-ack-state').checked;
    $('factory-open').disabled = !(word && acks);
    $('factory-gate-msg').textContent = !word
      ? 'Type the word to unlock the steps.'
      : (acks ? '' : 'Tick all three boxes to continue.');
  }

  $('factory-link').addEventListener('click', function (ev) {
    ev.preventDefault();
    showStep('factory');
    // A fresh visit starts locked at step 1 with nothing carried over from a
    // previous run — a copy checked in a run that ended somewhere else would be
    // a false promise about what is about to be written.
    $('factory-body').classList.add('hidden');
    FACTORY_PICKED = null;
    FACTORY_VERIFIED = null;
    FACTORY_CURRENT = null;
    FACTORY_COPIES = [];
    $('factory-input').value = '';
    ['fac-ack-copy', 'fac-ack-wipe', 'fac-ack-state'].forEach(function (id) { $(id).checked = false; });
    ['fac-backup-msg', 'fac-copies-msg', 'fac-verify-msg', 'fac-flash-msg', 'fac-reboot-msg', 'fac-check-msg']
      .forEach(function (id) { setStatus(id, '', ''); });
    ['fac-backup-facts', 'fac-picked', 'fac-facts'].forEach(function (id) {
      $(id).classList.add('hidden');
      $(id).textContent = '';
      $(id).className = 'now hidden';
    });
    $('fac-copies-wrap').classList.add('hidden');
    $('fac-copies').textContent = '';
    $('fac-backup-next').disabled = true;
    $('fac-verify-next').disabled = true;
    $('fac-flash').disabled = true;
    ['fac-verify-log', 'fac-flash-log'].forEach(function (id) {
      $(id).textContent = '';
      $(id).classList.add('hidden');
    });
    gate();
    facStage('backup');
  });

  $('factory-input').addEventListener('input', gate);
  ['fac-ack-copy', 'fac-ack-wipe', 'fac-ack-state'].forEach(function (id) {
    $(id).addEventListener('change', gate);
  });

  $('factory-open').addEventListener('click', function () {
    $('factory-body').classList.remove('hidden');
    facStage('backup');
  });

  // Copies already on this computer, so a phone that will not start can still be
  // restored from a copy saved on an earlier visit. Newest first.
  function loadCopies() {
    if (!window.FLIP2_NATIVE || !window.FLIP2_NATIVE.factoryListBackups) {
      setStatus('fac-copies-msg', 'Open this page in the Flip 2 Companion app to look for saved copies.', 'bad');
      return Promise.resolve();
    }
    setStatus('fac-copies-msg', 'looking…', 'wait');
    return window.FLIP2_NATIVE.factoryListBackups().then(function (list) {
      FACTORY_COPIES = Array.isArray(list) ? list : [];
      var sel = $('fac-copies');
      sel.textContent = '';
      FACTORY_COPIES.forEach(function (c, i) {
        var opt = document.createElement('option');
        opt.value = String(i);
        opt.textContent = facCopyLabel(c);
        sel.appendChild(opt);
      });
      $('fac-copies-wrap').classList.toggle('hidden', !FACTORY_COPIES.length);
      setStatus('fac-copies-msg', FACTORY_COPIES.length
        ? FACTORY_COPIES.length + (FACTORY_COPIES.length === 1 ? ' saved copy found.' : ' saved copies found.')
        : 'No copies saved on this computer yet. Save one from the phone above.', FACTORY_COPIES.length ? 'ok' : '');
      if (FACTORY_COPIES.length) selectCopy();
    }).catch(function (e) {
      setStatus('fac-copies-msg', cleanErr(e), 'bad');
    });
  }

  function selectCopy() {
    var c = FACTORY_COPIES[Number($('fac-copies').value || 0)];
    if (!c) return;
    FACTORY_PICKED = c;
    FACTORY_VERIFIED = null;
    $('fac-backup-next').disabled = false;
    setStatus('fac-copies-msg', 'Chosen: ' + facWhen(c.takenAt) + ' from ' + (c.serial || 'a phone whose serial was not recorded') + '. It is checked in step 2.', 'ok');
  }

  // 1 · save the boot image the phone is running now, or choose one already on
  // this computer. A copy is what step 3 puts back, so nothing else opens until
  // one has been chosen.
  $('fac-backup').addEventListener('click', function () {
    var btn = this;
    if (!window.FLIP2_NATIVE || !window.FLIP2_NATIVE.factoryBackupBoot) {
      setStatus('fac-backup-msg', 'Open this page in the Flip 2 Companion app — a plain browser cannot copy files off the phone.', 'bad');
      return;
    }
    btn.disabled = true;
    setStatus('fac-backup-msg', 'copying the boot image off the phone…', 'wait');
    Promise.all([
      window.FLIP2_NATIVE.factoryIdentity(),
      window.FLIP2_NATIVE.factoryBackupBoot()
    ]).then(function (r) {
      FACTORY_CURRENT = r[0];
      var info = r[1];
      var box = $('fac-backup-facts');
      box.textContent = '';
      box.className = 'now';
      box.classList.remove('hidden');
      var okHeader = info.magic === 'ANDROID!';
      factRow(box, 'Phone serial', info.serial);
      factRow(box, 'Model', info.model || '(not reported)');
      factRow(box, 'Build', info.fingerprint || '(not reported)');
      factRow(box, 'Saved file', info.path);
      factRow(box, 'Size', info.size + ' bytes');
      factRow(box, 'SHA-256', info.sha256);
      factRow(box, 'Header', okHeader ? 'boot image (ANDROID!)' : info.magic, okHeader ? 'ok' : 'bad');
      factRow(box, 'Root right now', info.rooted ? 'rooted — a copy taken now comes back rooted' : 'no root');
      if (!okHeader) {
        setStatus('fac-backup-msg', 'That file is not a boot image, so it is not a way to bring this phone back. Nothing was written to the phone.', 'bad');
        btn.disabled = false;
        return;
      }
      FACTORY_PICKED = info;
      FACTORY_VERIFIED = null;
      $('fac-backup-next').disabled = false;
      // The copy just saved belongs in the list too, so it can be chosen later
      // even if the phone cannot be read on that visit.
      loadCopies().catch(function () {});
      setStatus('fac-backup-msg', 'Saved. That is the image step 3 puts back, and it stays on this computer for next time.', 'ok');
      btn.disabled = false;
    }).catch(function (e) {
      setStatus('fac-backup-msg', cleanErr(e), 'bad');
      btn.disabled = false;
    });
  });

  $('fac-refresh').addEventListener('click', function () { loadCopies(); });
  $('fac-copies').addEventListener('change', selectCopy);

  // 1 · carry the chosen copy into step 2 and show exactly what was chosen, so
  // the person can see the date and the phone it came off before it is checked.
  $('fac-backup-next').addEventListener('click', function () {
    if (!FACTORY_PICKED) {
      setStatus('fac-copies-msg', 'Choose a copy first.', 'bad');
      return;
    }
    FACTORY_VERIFIED = null;
    $('fac-verify-next').disabled = true;
    var box = $('fac-picked');
    box.textContent = '';
    box.className = 'now';
    box.classList.remove('hidden');
    factRow(box, 'Saved', facWhen(FACTORY_PICKED.takenAt));
    factRow(box, 'From', FACTORY_PICKED.model || '(model not recorded)');
    factRow(box, 'Phone serial', FACTORY_PICKED.serial || 'not recorded');
    factRow(box, 'Build when saved', FACTORY_PICKED.fingerprint || '(not recorded)');
    factRow(box, 'File', FACTORY_PICKED.path);
    factRow(box, 'Size', FACTORY_PICKED.size + ' bytes');
    factRow(box, 'Recorded SHA-256', FACTORY_PICKED.sha256);
    factRow(box, 'Root in that copy', FACTORY_PICKED.rooted
      ? 'yes — the phone comes back rooted'
      : (FACTORY_PICKED.rooted === false ? 'no — the phone comes back unrooted' : 'not recorded'));
    facStage('verify');
  });

  // 2 · read the copy off this computer again and check it. Header, size against
  // the real boot partition, and the hash recorded when it was saved. Anything
  // that has changed since then is refused, before fastboot exists.
  $('fac-verify').addEventListener('click', function () {
    $('fac-verify-log').textContent = '';
    var log = makeLog('fac-verify-log');
    FACTORY_VERIFIED = null;
    $('fac-verify-next').disabled = true;

    if (!FACTORY_PICKED) {
      setStatus('fac-verify-msg', 'Choose a copy in step 1 first — without one there is nothing to put back.', 'bad');
      return;
    }
    if (!window.FLIP2_NATIVE || !window.FLIP2_NATIVE.factoryReadBackup) {
      setStatus('fac-verify-msg', 'Open this page in the Flip 2 Companion app — a plain browser cannot read the copy.', 'bad');
      return;
    }

    // A copy chosen from the list arrives with no live reading of the phone, so
    // ask it now. A phone that will not start is expected here; that failure is
    // reported and the build comparison is skipped rather than treated as an error.
    var current = FACTORY_CURRENT
      ? Promise.resolve(FACTORY_CURRENT)
      : (window.FLIP2_NATIVE.factoryIdentity
        ? window.FLIP2_NATIVE.factoryIdentity().catch(function () { return null; })
        : Promise.resolve(null));

    setStatus('fac-verify-msg', 'reading the copy off this computer…', 'wait');
    Promise.all([window.FLIP2_NATIVE.factoryReadBackup(FACTORY_PICKED.path), current])
      .then(function (r) {
      var got = r[0];
      var now = r[1];
      if (now) FACTORY_CURRENT = now;
      var bytes = new Uint8Array(got.bytes);
      var magic = '';
      for (var i = 0; i < 8 && i < bytes.length; i++) magic += String.fromCharCode(bytes[i]);
      log('header: ' + (magic === 'ANDROID!' ? 'ANDROID!' : magic || '(empty file)'));
      log('size: ' + bytes.length + ' bytes (partition holds ' + BOOT_PARTITION + ')');
      log('sha256 now: ' + got.sha256);
      log('sha256 when saved: ' + FACTORY_PICKED.sha256);
      if (magic !== 'ANDROID!') {
        throw new Error('That file does not start with a boot image header, so it cannot be installed. Nothing was written.');
      }
      if (bytes.length > BOOT_PARTITION) {
        throw new Error('That file is ' + bytes.length + ' bytes, larger than the boot partition (' + BOOT_PARTITION + ' bytes). Nothing was written.');
      }
      if (got.sha256 !== FACTORY_PICKED.sha256) {
        throw new Error('The file has changed since it was saved, so it is not the copy that was checked. Nothing was written.');
      }
      var expect = FACTORY_PICKED.fingerprint;
      var here = (now && now['ro.build.fingerprint']) || '';
      if (expect && here && expect !== here) {
        log('this phone: ' + here);
        log('copy came from: ' + expect);
        throw new Error('That copy came from a different build, so it is refused. Nothing was written.');
      }
      if (expect && here) log('build: matches this phone');
      else log('build: not compared — ' + (here
        ? 'the copy does not record one'
        : 'the phone cannot be read right now, which is what this is for'));
      FACTORY_VERIFIED = { bytes: bytes, sha256: got.sha256, path: got.path };
      setStatus('fac-verify-msg', 'Checked. This is the copy that was saved, unchanged.', 'ok');
      $('fac-verify-next').disabled = false;
    }).catch(function (e) {
      log(e.message);
      setStatus('fac-verify-msg', e.message, 'bad');
    });
  });

  $('fac-verify-back').addEventListener('click', function () { facStage('backup'); });
  $('fac-verify-next').addEventListener('click', function () {
    if (!FACTORY_VERIFIED) {
      setStatus('fac-verify-msg', 'Check the copy first.', 'bad');
      return;
    }
    facStage('flash');
  });

  // 3 · connect to the bootloader and confirm it is the same phone the copy came
  // from. Serial is read from the device, never assumed; a copy with no serial
  // recorded cannot be compared, so that is said rather than guessed.
  $('fac-pick').addEventListener('click', function () {
    if (!navigator.usb) {
      setStatus('fac-flash-msg', 'This browser has no WebUSB. Use the Flip 2 Companion app.', 'bad');
      return;
    }
    var want = (FACTORY_PICKED && FACTORY_PICKED.serial) || '';
    $('fac-flash').disabled = true;
    setStatus('fac-flash-msg', 'connecting to the bootloader…', 'wait');
    FASTBOOT.log = makeLog('fac-flash-log');
    FASTBOOT.pick().then(function () {
      return FASTBOOT.connect();
    }).then(function () {
      return FASTBOOT.getvar('serialno');
    }).then(function (s) {
      var got = String(s || '').trim();
      FASTBOOT.log('serialno: ' + (got || '(none reported)'));
      if (want && got !== want) {
        throw new Error('This is a different phone (' + (got || 'no serial') + '), not the one the copy came from (' + want + '). Unplug it and connect the right one. Nothing was written.');
      }
      if (!want) FASTBOOT.log('the copy has no serial recorded, so there is nothing to compare it with');
      setStatus('fac-flash-msg', 'Connected to ' + (got || 'the phone') + '. The copy can be installed now.', 'ok');
      $('fac-flash').disabled = false;
    }).catch(function (e) {
      setStatus('fac-flash-msg', cleanErr(e), 'bad');
    });
  });

  $('fac-flash').addEventListener('click', function () {
    var btn = this;
    if (!FACTORY_VERIFIED) {
      setStatus('fac-flash-msg', 'The copy was not checked, so nothing is sent.', 'bad');
      return;
    }
    btn.disabled = true;
    setStatus('fac-flash-msg', 'installing the copy…', 'wait');
    FASTBOOT.flashBoot(new Uint8Array(FACTORY_VERIFIED.bytes), function (line) {
      FASTBOOT.log('INFO: ' + line);
    }, function (sent, total) {
      setStatus('fac-flash-msg', 'sending ' + Math.round(sent / 1024) + ' / ' + Math.round(total / 1024) + ' KiB…', 'wait');
    }).then(function () {
      setStatus('fac-flash-msg', 'The copy is installed.', 'ok');
      facStage('reboot');
    }).catch(function (e) {
      setStatus('fac-flash-msg', cleanErr(e), 'bad');
      btn.disabled = false;
    });
  });

  $('fac-reboot').addEventListener('click', function () {
    var btn = this;
    btn.disabled = true;
    setStatus('fac-reboot-msg', 'restarting…', 'wait');
    FASTBOOT.reboot().then(function () {
      setStatus('fac-reboot-msg', 'Restarted.', 'ok');
      facStage('wipe');
      btn.disabled = false;
    }).catch(function (e) {
      setStatus('fac-reboot-msg', cleanErr(e), 'bad');
      btn.disabled = false;
    });
  });

  $('fac-wipe-next').addEventListener('click', function () { facStage('done'); });

  // 6 · ask the phone what it is now and compare it with the copy that was put
  // back. Root is not a separate thing to check: it lives in that image's
  // ramdisk, so the honest question is whether the phone came back as the copy.
  $('fac-check').addEventListener('click', function () {
    var btn = this;
    if (!window.FLIP2_NATIVE || !window.FLIP2_NATIVE.factoryState) {
      setStatus('fac-check-msg', 'Open this page in the Flip 2 Companion app to ask the phone what it is now.', 'bad');
      return;
    }
    btn.disabled = true;
    setStatus('fac-check-msg', 'asking the phone…', 'wait');
    var copy = FACTORY_PICKED || {};
    var expected = copy.fingerprint || (FACTORY_CURRENT && FACTORY_CURRENT['ro.build.fingerprint']) || '';
    window.FLIP2_NATIVE.factoryState(expected).then(function (st) {
      var box = $('fac-facts');
      // A copy with no recorded root state cannot be compared, so it is not
      // counted against the run — only a definite mismatch is a failure.
      var rootAgrees = typeof copy.rooted !== 'boolean' || st.rooted === copy.rooted;
      var buildAgrees = !expected || st.buildMatches;
      var happy = rootAgrees && buildAgrees;
      box.textContent = '';
      box.className = 'now' + (happy ? ' caught' : ' bad');
      box.classList.remove('hidden');
      factRow(box, 'Phone serial', st.serial);
      factRow(box, 'Model', st.model || '(not reported)');
      factRow(box, 'Build', st.fingerprint || '(not reported)', buildAgrees ? 'ok' : 'bad');
      factRow(box, 'Security patch', st.patch || '(not reported)');
      factRow(box, 'Root', st.rooted ? 'rooted' : 'no root', rootAgrees ? 'ok' : 'bad');
      factRow(box, 'Root in the copy', typeof copy.rooted === 'boolean'
        ? (copy.rooted ? 'rooted' : 'no root')
        : '(not recorded)', rootAgrees ? 'ok' : 'bad');
      factRow(box, 'Apps installed', st.packages < 0 ? 'could not count them' : String(st.packages));
      factRow(box, 'Bootloader', st.flashLocked === '1' ? 'locked' : 'unlocked (expected)', '');
      factRow(box, 'Verified boot', st.verifiedBootState || '(not reported)', '');
      setStatus('fac-check-msg', happy
        ? 'The phone came back as the copy that was saved.'
        : 'Not quite there — read the rows above.', happy ? 'ok' : 'bad');
      btn.disabled = false;
    }).catch(function (e) {
      setStatus('fac-check-msg', cleanErr(e), 'bad');
      btn.disabled = false;
    });
  });

  facStage('backup');
  gate();
}

// --- back navigation --------------------------------------------------------
// Every step's Back button carries data-back="<previous step>". One delegated
// handler means a step cannot be added without a way out of it.
function initBackNav() {
  document.addEventListener('click', function (ev) {
    var btn = ev.target.closest ? ev.target.closest('[data-back]') : null;
    if (!btn) return;
    ev.preventDefault();
    showStep(btn.getAttribute('data-back'));
  });
}

// --- boot -------------------------------------------------------------------------------

function init() {
  loadCatalog().then(function () {
    return PROFILES.load();
  }).then(function () {
    startStripPoller();
    if (typeof initFrontNav !== 'function') throw new Error('manager.js did not load');
    buildCreditTable();
    initGate();
    initBackNav();
    initDownloads();
    initUdev();
    initUsb();
    initInstall();
    initVerify();
    initRoot();
    initFastboot();
    initFactory();
    initFrontNav();
    initGettingStarted();
    initGetReady();
    initPhone();
    initProfile();
    initApps();
    if (typeof initPersonalBackup === 'function') initPersonalBackup();
    if (typeof initDevice !== 'function') throw new Error('device.js did not load');
    initDevice();
    if (window.FLIP2_NATIVE) {
      unlockAdvancedFooter();
      var fw = $('footer-wipe-always');
      if (fw) fw.classList.remove('hidden');
    }
    initStepCollapsibles();
    showStep('start');
    return Promise.all([
      fetch('../device/install.sh').then(function (r) { return r.text(); }),
      fetch('../device/verify.sh').then(function (r) { return r.text(); })
    ]).then(function (t) { INSTALL_SH = t[0]; VERIFY_SH = t[1]; });
  }).catch(function (e) {
    document.body.insertBefore(document.createTextNode(
      'The wizard failed to initialize: ' + e.message), document.body.firstChild);
  });
}

init();
