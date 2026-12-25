// Builds the push set from the verified downloads and pushes it over ADB,
// then runs install.sh as root and mirrors its output to the log.
//
// Layout of the published installer zip (verified by unzip -l):
//   payload/modules/{flip2_nav_overlay,flip2_keypad_backspace,flip2burnMouse,
//     flip2_pixel_tag_drawer,flip2_launcher_overlay}-magisk.zip  (module zips)
//   payload/apks/{launcher4.apk,nullkeyboard.apk,…} — may include prefetched
//   forkgram.apk materialfiles.apk when host sources/ were bundled at pack time
// The Tag Drawer module zip is rebuilt here so it embeds the fresh F-Droid
// APK (system/app/PixelTagDrawer/PixelTagDrawer.apk — byte-size identical
// to the catalog's com.iwadjp.pixeltagdrawer_7.apk, so the swap is drop-in).
//
// install.sh expects exactly these names in its incoming directory:
//   5 module zips, launcher4.apk nullkeyboard.apk forkgram.apk intertune.apk
//   bouncy.apk materialfiles.apk … sherpa *.tar.bz2 (see push-manifest.js requiredIncoming)
//
// Paths come from DEVICE_PATHS (pages/js/device-paths.js, generated from
// pipeline/wizard/device-paths.json). The browser cannot write into the stage
// root: adbd's shell user is denied file creation there by SELinux, even at
// mode 0777. So the page stages into a shell-writable directory and
// install.sh — already root — ingests it with `install -m`.
var DP = typeof DEVICE_PATHS !== 'undefined' ? DEVICE_PATHS : null;

/** Android /system/bin/sh breaks on CRLF (syntax error on `in`, empty paths). */
function normalizeDeviceShellText(text) {
  return String(text == null ? '' : text).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

/** Script and list text as bytes: ADB.pushFile takes bytes, never a string. */
function textBytes(text) {
  var s = normalizeDeviceShellText(text);
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(s);
  var out = new Uint8Array(s.length);
  for (var i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 255;
  return out;
}

/** Wizard incoming basenames required for each profile component (install.sh names). */
var INCOMING_FOR_COMPONENT = {
  navoverlay: ['flip2_nav_overlay-magisk.zip'],
  keypad: ['flip2_keypad_backspace-magisk.zip'],
  flip2burn_mouse: ['flip2burnMouse.zip'],
  tagdrawer: ['flip2_pixel_tag_drawer-magisk.zip'],
  launcher_overlay: ['flip2_launcher_overlay-magisk.zip'],
  launcher4: ['launcher4.apk'],
  ime: ['nullkeyboard.apk'],
  forkgram: ['forkgram.apk'],
  fluffychat: ['fluffychat.apk'],
  materialfiles: ['materialfiles.apk'],
  intertune: ['intertune.apk'],
  bouncy: ['bouncy.apk'],
  astro_loop: ['astro-loop.apk'],
  scummvm: ['scummvm.apk'],
  shattered_pd: ['shattered-pixel-dungeon.apk'],
  appshelf: ['appshelf.apk'],
  fdroid_basic: ['fdroid-basic.apk'],
  newpipe: ['newpipe.apk'],
  vlc: ['vlc.apk'],
  'sherpa-en': ['sherpa-onnx-nemo-fast-conformer-transducer-be-de-en-es-fr-hr-it-pl-ru-uk-20k-int8.tar.bz2'],
  'sherpa-uk': ['sherpa-onnx-moonshine-base-uk-quantized-2026-02-27.tar.bz2'],
  wallpaper: ['flip2-wallpaper.png']
};

function incomingAllowedForProfile(componentIds) {
  if (!componentIds || !componentIds.length) return null;
  var allowed = {};
  var i, j, inc;
  for (i = 0; i < componentIds.length; i++) {
    inc = INCOMING_FOR_COMPONENT[componentIds[i]];
    if (!inc) continue;
    for (j = 0; j < inc.length; j++) allowed[inc[j]] = true;
  }
  return allowed;
}

function pushPayloadBytes(raw, label) {
  if (raw == null) throw new Error('push set missing bytes for ' + (label || '(unknown)'));
  if (raw instanceof Uint8Array) return raw;
  if (raw instanceof ArrayBuffer) return new Uint8Array(raw);
  if (ArrayBuffer.isView(raw)) {
    return new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
  }
  throw new Error('push set has invalid data for ' + (label || '(unknown)'));
}

var PIPE = {
  // files: map of catalog id -> Uint8Array (verified contents).
  // componentIds: profile component list — filters requiredIncoming and final push map.
  // When it lists headwind/where, those APKs are added (not in requiredIncoming).
  buildPushSet: function (files, componentIds) {
    var M = typeof PUSH_MANIFEST !== 'undefined' ? PUSH_MANIFEST : null;
    if (!M) throw new Error('PUSH_MANIFEST missing — run pipeline/wizard/gen-pipeline-js.sh');
    var slimM = typeof PUSH_MANIFEST_SLIM !== 'undefined' ? PUSH_MANIFEST_SLIM : null;
    var catId = slimM && files['installer-slim'] ? 'installer-slim' : (M.installerCatalogId || 'installer-full');
    if (!files[catId] && files['installer-full']) catId = 'installer-full';
    var manifest = (catId === 'installer-slim' && slimM) ? slimM : M;
    var installer = fflate.unzipSync(files[catId]);
    var allowed = incomingAllowedForProfile(componentIds);
    var out = {};
    var i, name, path;
    function skipIncoming(basename) {
      return allowed && !allowed[basename];
    }

    for (i = 0; i < manifest.installerModulePaths.length; i++) {
      path = manifest.installerModulePaths[i];
      if (!installer[path]) throw new Error('installer zip is missing ' + path);
      name = path.split('/').pop();
      if (skipIncoming(name)) continue;
      out[name] = installer[path];
    }
    for (i = 0; i < manifest.installerApkPaths.length; i++) {
      path = manifest.installerApkPaths[i];
      name = path.split('/').pop();
      if (skipIncoming(name)) continue;
      if (!installer[path]) {
        if (allowed) continue;
        throw new Error('installer zip is missing ' + path);
      }
      out[name] = installer[path];
    }
    var sherpaPaths = manifest.installerSherpaPaths;
    if (sherpaPaths) {
      for (i = 0; i < sherpaPaths.length; i++) {
        path = sherpaPaths[i];
        if (!installer[path]) {
          // Published installer-full may match slim (no payload/sherpa); catalogRenames fills in.
          continue;
        }
        name = path.split('/').pop();
        if (skipIncoming(name)) continue;
        out[name] = installer[path];
      }
    }

    // Tag Drawer: rebuild the module zip around the fresh F-Droid APK.
    var tdPath = manifest.tagDrawerModulePath;
    var tdBasename = tdPath.split('/').pop();
    if (!allowed || allowed[tdBasename]) {
      var td = fflate.unzipSync(installer[tdPath]);
      var tdEntry = manifest.tagDrawerApkEntry;
      if (!td[tdEntry]) throw new Error('Tag Drawer zip is missing ' + tdEntry);
      td[tdEntry] = files['tagdrawer'];
      out[tdBasename] = fflate.zipSync(td);
    }

    if (manifest.wallpaperPath && installer[manifest.wallpaperPath] &&
        (!allowed || allowed['flip2-wallpaper.png'])) {
      out['flip2-wallpaper.png'] = installer[manifest.wallpaperPath];
    }

    var renames = manifest.catalogRenames;
    var dest;
    var renameId;
    for (renameId in renames) {
      if (!Object.prototype.hasOwnProperty.call(renames, renameId)) continue;
      dest = renames[renameId];
      if (allowed && !allowed[dest]) continue;
      if (out[dest]) continue; // installer zip already supplied stable name (e.g. prefetch bundle)
      if (!files[renameId]) throw new Error('catalog file missing: ' + renameId);
      out[dest] = files[renameId];
    }

    var wantSherpaEn = false;
    var wantSherpaUk = false;
    if (componentIds && componentIds.length) {
      for (i = 0; i < componentIds.length; i++) {
        if (componentIds[i] === 'sherpa-en') wantSherpaEn = true;
        if (componentIds[i] === 'sherpa-uk') wantSherpaUk = true;
      }
    }
    var need = manifest.requiredIncoming ? manifest.requiredIncoming.slice() : [];
    if (!allowed && (wantSherpaEn || wantSherpaUk)) {
      var withVoices = manifest.requiredIncomingWithVoices;
      if (withVoices) need = withVoices.slice();
      else {
        if (wantSherpaEn) need.push('sherpa-onnx-nemo-fast-conformer-transducer-be-de-en-es-fr-hr-it-pl-ru-uk-20k-int8.tar.bz2');
        if (wantSherpaUk) need.push('sherpa-onnx-moonshine-base-uk-quantized-2026-02-27.tar.bz2');
      }
    }
    if (allowed) {
      need = need.filter(function (n) { return allowed[n]; });
    }
    for (i = 0; i < need.length; i++) {
      if (!out[need[i]]) throw new Error('push set incomplete: ' + need[i]);
    }

    // Headwind is not part of requiredIncoming. A base push omits it.
    // Managed lists the headwind component and must include the pinned APK.
    var wantHeadwind = false;
    if (componentIds && componentIds.length) {
      for (i = 0; i < componentIds.length; i++) {
        if (componentIds[i] === 'headwind') wantHeadwind = true;
      }
    }
    var wantWhere = false;
    if (componentIds && componentIds.length) {
      for (i = 0; i < componentIds.length; i++) {
        if (componentIds[i] === 'where') wantWhere = true;
      }
    }
    if (wantHeadwind) {
      if (!files['headwind-launcher']) throw new Error('catalog file missing: headwind-launcher');
      out['headwind.apk'] = files['headwind-launcher'];
    }
    if (wantWhere) {
      if (!files['where-app']) throw new Error('catalog file missing: where-app');
      out['where.apk'] = files['where-app'];
    }
    if (allowed) {
      for (name in out) {
        if (!Object.prototype.hasOwnProperty.call(out, name)) continue;
        if (!allowed[name] && name !== 'headwind.apk' && name !== 'where.apk') delete out[name];
      }
    }
    for (name in out) {
      if (!Object.prototype.hasOwnProperty.call(out, name)) continue;
      out[name] = pushPayloadBytes(out[name], name);
    }
    return out;
  },

  // ADB.shell() reports no exit status, so a fire-and-forget mkdir or rm logs
  // OK even after a Permission denied. Every state-changing step echoes
  // "<marker>:$?" and is rejected unless the marker comes back with 0. That
  // marker also settles the shell: it is the last thing the command prints, and
  // a step that leaves a child holding the pty would otherwise never close.
  shellChecked: function (cmd, marker, onLog) {
    var rc = null;
    var tag = marker + ':';
    function isMarker(line) {
      var at = line.lastIndexOf(tag);
      return at >= 0 && /^[0-9]+$/.test(line.slice(at + tag.length));
    }
    return ADB.shell(cmd + ' 2>&1; echo "' + tag + '$?"', function (line) {
      if (line == null) return;
      if (isMarker(line)) { rc = parseInt(line.slice(line.lastIndexOf(tag) + tag.length), 10); return; }
      if (line) onLog(line);
    }, {
      settleOn: isMarker,
      idleTimeoutMs: 60 * 1000
    }).then(function () {
      if (rc === null) throw new Error('no exit status from: ' + cmd);
      if (rc !== 0) throw new Error('exit ' + rc + ': ' + cmd);
    });
  },

  // pushSet: map name -> Uint8Array. Runs install.sh at the end. onLog gets
  // every progress and script line; stops on the first FAIL line and rejects
  // so main.js can offer Retry. onPhase, when given, gets the same short
  // progress sentences the host path emits, so both paths drive the strip.
  pushAndInstall: function (pushSet, installSh, onLog, profileText, onPhase) {
    if (!DP) {
      return Promise.reject(new Error('DEVICE_PATHS missing — run pipeline/wizard/gen-pipeline-js.sh'));
    }
    function phase(text) {
      if (typeof onPhase === 'function') onPhase(text);
    }
    // adbd's shell user cannot create files under the stage root, so the page
    // prepares the shell-writable staging area and install.sh ingests it.
    phase('preparing staging area…');
    onLog('prepare staging area…');
    var seq = PIPE.shellChecked(
      'rm -rf ' + DP.shellStaging + ' 2>/dev/null; mkdir -p ' + DP.shellStagingIncoming,
      'STAGING', onLog
    ).then(function () { onLog('OK: staging area ready (' + DP.shellStaging + ')'); });
    // profile.list is what makes Arcade install Arcade and Base install Base;
    // without it install.sh treats every component as wanted.
    if (profileText) {
      seq = seq.then(function () {
        var lines = String(profileText).split('\n').filter(function (l) { return l.trim(); });
        onLog('push profile.list (' + lines.length + ' components)');
        return ADB.pushFile(DP.shellStagingProfileList, '0644', textBytes(profileText), null)
          .then(function () { onLog('OK: pushed profile.list'); });
      });
    }
    var names = Object.keys(pushSet);
    var done = 0;
    names.forEach(function (nm) {
      seq = seq.then(function () {
        phase('pushing file ' + (done + 1) + ' of ' + names.length + ': ' + nm + '…');
        var u8 = pushPayloadBytes(pushSet[nm], nm);
        onLog('push ' + nm + ' (' + Math.round(u8.length / 1024) + ' KiB)…');
        return ADB.pushFile(DP.shellStagingIncoming + '/' + nm, '0644', u8, null)
          .then(function () { done++; onLog('OK: pushed ' + nm + ' (' + done + '/' + names.length + ')'); });
      });
    });
    seq = seq.then(function () {
      onLog('push install.sh');
      return ADB.pushFile(DP.shellStagingInstallSh, '0755', textBytes(installSh), null);
    });
    seq = seq.then(function () {
      phase('running install.sh as root — often takes several minutes…');
      onLog('running install.sh as root…');
      // install.sh's last act is "DONE: install complete"; ADB.shell reports no
      // exit status, so that line — or a FAIL — is the verdict. Settle on it:
      // install.sh backgrounds the FlipMouse supervisor, and adbd never closes
      // a pty that a live daemon still holds, so waiting for the close hangs.
      var failed = null;
      var complete = false;
      return ADB.shell("su 0 sh -c 'sh " + DP.shellStagingInstallSh + "'", function (line) {
        if (line == null) return;
        if (/^FAIL:/.test(line)) failed = line;
        if (/^DONE: install complete$/.test(line)) complete = true;
        onLog(line);
      }, {
        settleOn: function (line) { return /^(DONE: install complete|FAIL:)/.test(line); },
        idleTimeoutMs: 15 * 60 * 1000
      }).then(function () {
        if (failed) throw new Error(failed);
        if (!complete) throw new Error('install.sh stopped before DONE — see the log above');
      });
    });
    return seq;
  },

  // verify.sh runs as root too; mirrors SUMMARY and rejects on the first FAIL.
  // Verify is reachable long after install, so cleanup may already have removed
  // the staging dir — recreate it before pushing.
  verify: function (verifySh, onLog) {
    if (!DP) {
      return Promise.reject(new Error('DEVICE_PATHS missing — run pipeline/wizard/gen-pipeline-js.sh'));
    }
    return PIPE.shellChecked('mkdir -p ' + DP.shellStaging, 'STAGING', onLog)
      .then(function () {
        return ADB.pushFile(DP.shellStagingVerifySh, '0755', textBytes(verifySh), null);
      })
      .then(function () {
        var failed = null;
        var summary = false;
        // Same pty contract as install: settle on the SUMMARY line (or the
        // first FAIL) instead of waiting for a close that may never come.
        return ADB.shell("su 0 sh -c 'sh " + DP.shellStagingVerifySh + "'", function (line) {
          if (line == null) return;
          if (/^FAIL:/.test(line)) failed = line;
          if (/^SUMMARY: /.test(line)) summary = true;
          onLog(line);
        }, {
          settleOn: function (line) { return /^(SUMMARY: |FAIL:)/.test(line); },
          idleTimeoutMs: 10 * 60 * 1000
        }).then(function () {
          if (failed) throw new Error(failed);
          if (!summary) throw new Error('verify.sh ended without a SUMMARY line');
        });
      });
  },

  // Root su cleanup matching Companion wizardHostFreeStorage (minus trim).
  _stagingCleanupSuCmd: function () {
    return (
      'rm -rf ' + DP.shellStaging + ' ' + DP.sdcardStaging +
      '; rm -f ' + DP.incomingDir + '/*' +
      ' ' + DP.stageRoot + '/*.apk' +
      ' ' + DP.stageRoot + '/.sherpa-* 2>/dev/null' +
      '; rm -f /sdcard/Download/flip2-matrix-*.txt /sdcard/Download/flip2-matrix-login*.json' +
      ' /sdcard/Download/fluffychat-*.json 2>/dev/null' +
      '; mkdir -p ' + DP.incomingDir
    );
  },

  // Clean incoming/ once install has fully succeeded (install.sh keeps it
  // for Retry until this runs). Root: the shell user cannot unlink under the
  // stage root (SELinux), and the staging area goes too.
  cleanup: function (onLog) {
    if (!DP) return Promise.resolve();
    var inner = PIPE._stagingCleanupSuCmd();
    return PIPE.shellChecked("su 0 sh -c '" + inner + "'", 'CLEAN', onLog)
      .then(function () { onLog('OK: wizard staging cleared'); });
  },

  // WebUSB path when host adb is unavailable (phone connected in browser only).
  webFreeStorage: function (opts, onLog) {
    opts = opts || {};
    if (!DP) {
      return Promise.reject(new Error('DEVICE_PATHS missing'));
    }
    if (typeof ADB === 'undefined' || !ADB || !ADB.connected) {
      return Promise.reject(new Error('Connect the phone in this browser tab first (Connect phone).'));
    }
    onLog = onLog || function () {};
    var seq = PIPE.shellChecked(
      "su 0 sh -c 'df -h /data | head -2; du -sh " + DP.incomingDir + ' ' + DP.shellStaging + " 2>/dev/null || true'",
      'DF', onLog
    );
    seq = seq.then(function () {
      var inner = PIPE._stagingCleanupSuCmd();
      return PIPE.shellChecked("su 0 sh -c '" + inner + "'", 'CLEAN', onLog);
    }).then(function () {
      onLog('OK: wizard staging cleared');
      if (opts.trimCaches) {
        return PIPE.shellChecked(
          "su 0 sh -c 'cmd package trim-caches 5000000000 2>/dev/null || pm trim-caches 5000000000 2>/dev/null || true'",
          'TRIM', onLog
        ).then(function () { onLog('OK: trimmed app caches (up to ~5 GB)'); });
      }
    });
    return seq.then(function () {
      return PIPE.shellChecked(
        "su 0 sh -c 'df -h /data | head -2'",
        'DF2', onLog
      ).then(function () { return { ok: true }; });
    });
  },

  freeStorage: function (opts, onLog) {
    opts = opts || {};
    var N = window.FLIP2_NATIVE;
    if (N && N.wizardHostFreeStorage) {
      return PIPE.hostFreeStorage(opts, onLog).catch(function (e) {
        var m = String(e && e.message ? e.message : e);
        if (/no devices|device offline|unauthorized|adb/i.test(m) &&
            typeof ADB !== 'undefined' && ADB && ADB.connected) {
          if (onLog) onLog('note: host adb unavailable — using WebUSB');
          return PIPE.webFreeStorage(opts, onLog);
        }
        throw e;
      });
    }
    return PIPE.webFreeStorage(opts, onLog);
  },

  // Companion: host adb push (avoids WebUSB sync: timeout on Linux).
  // profileText, when set, is written to /data/local/flip2/profile.list after
  // prepare and before any incoming file. Omitting it keeps today's base push.
  // A missing writer is a hard stop: installing managed without the list
  // would skip Headwind.
  hostPushAndInstall: function (pushSet, installSh, onLog, profileText, onPhase) {
    var N = window.FLIP2_NATIVE;
    if (!N || !N.wizardHostPrepare) {
      return Promise.reject(new Error('host adb install requires Flip 2 Companion'));
    }
    if (profileText && !N.wizardHostWriteProfile) {
      return Promise.reject(new Error('writing the profile list requires Flip 2 Companion'));
    }
    var names = Object.keys(pushSet);
    var done = 0;
    function phase(text) {
      if (typeof onPhase === 'function') onPhase(text);
    }
    return N.wizardHostPrepare().then(function () {
      var seq = Promise.resolve();
      if (profileText) {
        seq = seq.then(function () {
          phase('writing profile.list…');
          onLog('write profile.list');
          return N.wizardHostWriteProfile({ text: profileText }).then(function () {
            onLog('OK: wrote profile.list');
          });
        });
      }
      names.forEach(function (nm, i) {
        seq = seq.then(function () {
          phase('pushing file ' + (i + 1) + ' of ' + names.length + ': ' + nm + '…');
          var raw = pushPayloadBytes(pushSet[nm], nm);
          onLog('push ' + nm + ' (' + Math.round(raw.length / 1024) + ' KiB)…');
          var bin = '';
          for (var j = 0; j < raw.length; j++) bin += String.fromCharCode(raw[j]);
          var b64 = btoa(bin);
          return N.wizardHostPushOne({ name: nm, dataBase64: b64 }).then(function () {
            done++;
            onLog('OK: pushed ' + nm + ' (' + done + '/' + names.length + ')');
          });
        });
      });
      return seq.then(function () {
        phase('running install.sh as root — often takes several minutes. Output appears when the script finishes.');
        onLog('running install.sh as root…');
        return N.wizardHostRunInstall({ installSh: installSh });
      }).then(function (r) {
        if (r.lines) r.lines.forEach(onLog);
        if (!r.ok) throw new Error(r.error || 'install failed');
        if (r.warnings) r.warnings.forEach(function (w) { onLog('note: ' + w); });
      });
    });
  },

  hostCleanup: function (onLog) {
    var N = window.FLIP2_NATIVE;
    if (!N || !N.wizardHostCleanup) return Promise.resolve();
    return N.wizardHostCleanup().then(function (r) {
      if (r.lines) r.lines.forEach(onLog);
      if (r.warning) onLog('note: cleanup non-fatal — ' + r.warning);
    });
  },

  hostFreeStorage: function (opts, onLog) {
    opts = opts || {};
    var N = window.FLIP2_NATIVE;
    if (!N || !N.wizardHostFreeStorage) {
      return Promise.reject(new Error('Free space on phone needs the Flip 2 Companion app with USB debugging authorized.'));
    }
    return N.wizardHostFreeStorage({ trimCaches: !!opts.trimCaches }).then(function (r) {
      if (r.lines) r.lines.forEach(onLog);
      if (r.warning && onLog) onLog('note: ' + r.warning);
      if (!r.ok) throw new Error(r.warning || 'storage cleanup failed');
      return r;
    });
  },

  hostVerify: function (verifySh, onLog) {
    var N = window.FLIP2_NATIVE;
    if (!N || !N.wizardHostVerify) {
      return Promise.reject(new Error('host adb verify requires Flip 2 Companion'));
    }
    return N.wizardHostVerify({ verifySh: verifySh }).then(function (r) {
      if (r.lines) r.lines.forEach(onLog);
      if (!r.ok) throw new Error(r.error || 'verify failed');
    });
  }
};
