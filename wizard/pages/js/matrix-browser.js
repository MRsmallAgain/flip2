// Matrix password login + FluffyChat Hydrate dump (browser — no Companion).
// Mirrors companion/lib/matrix-fluffychat-dump.js (client-safe subset).

var MATRIX_DB_VERSION = '12';
var MATRIX_IMPORT_DUMP_BOX_KEYS = [
  'box_client', 'box_account_data', 'box_rooms', 'box_preload_room_states',
  'box_non_preload_room_states', 'box_room_members', 'box_to_device_queue',
  'box_room_account_data', 'box_inbound_group_sessions',
  'box_inbound_group_sessions_upload_queue', 'box_outbound_group_sessions',
  'box_olm_session', 'box_device_keys_list', 'box_last_sent_olm_messages',
  'box_ssss_cache', 'box_presences', 'box_timeline_fragments',
  'box_seen_device_ids', 'box_seen_device_keys'
];

function matrixBrowserRandomDeviceId() {
  var bytes = new Uint8Array(10);
  if (window.crypto && window.crypto.getRandomValues) {
    window.crypto.getRandomValues(bytes);
  } else {
    for (var i = 0; i < 10; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  var hex = '';
  for (var j = 0; j < bytes.length; j++) {
    var h = bytes[j].toString(16);
    if (h.length < 2) h = '0' + h;
    hex += h;
  }
  return hex.toUpperCase();
}

function matrixBrowserEmptyDumpMap() {
  var out = {};
  var k;
  for (k = 0; k < MATRIX_IMPORT_DUMP_BOX_KEYS.length; k++) {
    out[MATRIX_IMPORT_DUMP_BOX_KEYS[k]] = {};
  }
  return out;
}

function matrixBrowserBuildFluffychatImportDumpJson(session) {
  var hs = String(session.homeserverUrl || '').replace(/\/$/, '');
  var userId = String(session.userId || '');
  var token = String(session.accessToken || session.token || '');
  if (!hs || !userId || !token) {
    throw new Error('homeserverUrl, userId, and accessToken required for FluffyChat dump');
  }
  var deviceId = session.deviceId ? String(session.deviceId) : matrixBrowserRandomDeviceId();
  var boxClient = {
    version: MATRIX_DB_VERSION,
    homeserver_url: hs,
    user_id: userId,
    token: token,
    device_id: deviceId
  };
  if (session.refreshToken) boxClient.refresh_token = String(session.refreshToken);
  if (session.tokenExpiresMs != null && session.tokenExpiresMs !== '') {
    boxClient.token_expires_at = String(session.tokenExpiresMs);
  }
  var dataMap = matrixBrowserEmptyDumpMap();
  dataMap.box_client = boxClient;
  return JSON.stringify(dataMap);
}

function matrixBrowserPasswordLogin(opts) {
  var hs = String(opts.homeserverUrl || '').replace(/\/$/, '');
  var userId = String(opts.userId || '');
  var password = String(opts.password || '');
  if (!hs || !userId || !password) {
    return Promise.resolve({ ok: false, error: 'homeserverUrl, userId, and password required' });
  }
  var deviceId = opts.deviceId ? String(opts.deviceId) : matrixBrowserRandomDeviceId();
  var loginUrl = hs + '/_matrix/client/v3/login';
  return fetch(loginUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'omit',
    body: JSON.stringify({
      type: 'm.login.password',
      identifier: { type: 'm.id.user', user: userId },
      password: password,
      initial_device_display_name: 'Flip2 Wizard',
      device_id: deviceId
    })
  }).then(function (res) {
    return res.json().then(function (body) {
      if (!res.ok) {
        var err = String(body.error || body.errcode || 'HTTP ' + res.status);
        return { ok: false, error: err, errcode: body.errcode, httpStatus: res.status };
      }
      if (!body.access_token) {
        return { ok: false, error: 'Login succeeded but no access_token in response' };
      }
      return {
        ok: true,
        homeserverUrl: hs,
        userId: body.user_id || userId,
        accessToken: body.access_token,
        deviceId: body.device_id || deviceId,
        refreshToken: body.refresh_token,
        expiresInMs: body.expires_in_ms
      };
    });
  }).catch(function (e) {
    return { ok: false, error: 'Login request failed: ' + ((e && e.message) || String(e)) };
  });
}

function matrixBrowserBuildFluffychatDumpFromPasswordLogin(creds) {
  return matrixBrowserPasswordLogin(creds).then(function (login) {
    if (!login.ok) return login;
    var tokenExpiresMs;
    if (login.expiresInMs != null) {
      tokenExpiresMs = String(Date.now() + Number(login.expiresInMs));
    }
    var dump = matrixBrowserBuildFluffychatImportDumpJson({
      homeserverUrl: login.homeserverUrl,
      userId: login.userId,
      accessToken: login.accessToken,
      deviceId: login.deviceId,
      refreshToken: login.refreshToken,
      tokenExpiresMs: tokenExpiresMs
    });
    return {
      ok: true,
      dump: dump,
      userId: login.userId,
      deviceId: login.deviceId,
      homeserverUrl: login.homeserverUrl,
      hint: 'Fresh login session for FluffyChat Hydrate. Each export registers a new device on the homeserver.'
    };
  });
}

function bridgesFlip2ApiBase() {
  var def = (window.FLIP2_BRIDGE_DEFAULTS && window.FLIP2_BRIDGE_DEFAULTS.registerApi) || '';
  if (def) return def.replace(/\/v1\/register\/?$/, '').replace(/\/$/, '');
  var hs = (typeof bridgesHomeserverUrl === 'function') ? bridgesHomeserverUrl() : '';
  if (!hs) hs = 'https://bridge.flip2burn.online';
  return hs.replace(/\/$/, '') + '/_flip2';
}

function bridgesRegisterApiUrl() {
  return bridgesFlip2ApiBase() + '/v1/register';
}

function bridgesHydrateApiUrl() {
  return bridgesFlip2ApiBase() + '/v1/hydrate';
}

/** Server-side login + dump — same CORS surface as register. */
function bridgesBrowserHydrateFluffychat(creds) {
  var url = bridgesHydrateApiUrl();
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'omit',
    body: JSON.stringify({
      userId: creds.userId,
      password: creds.password
    })
  }).then(function (res) {
    return res.json().then(function (body) {
      if (!body || typeof body !== 'object') {
        return { ok: false, error: 'Invalid response from bridge service' };
      }
      if (!body.ok && res.status === 429) {
        body.error = body.error || 'Too many requests — wait a minute.';
      }
      return body;
    });
  }).catch(function (e) {
    return { ok: false, error: 'Cannot reach bridge service: ' + ((e && e.message) || String(e)) };
  });
}

function bridgesBootstrapBotsApiUrl() {
  return bridgesFlip2ApiBase() + '/v1/bootstrap-bots';
}

/** Open DM with each bridge bot and send pairing starter (login qr / link / login). */
function bridgesBrowserBootstrapBots(creds) {
  var url = bridgesBootstrapBotsApiUrl();
  var bots;
  if (window.FLIP2_BRIDGE_DEFAULTS && window.FLIP2_BRIDGE_DEFAULTS.bots) {
    bots = window.FLIP2_BRIDGE_DEFAULTS.bots.map(function (b) {
      return { id: b.id, mxid: b.mxid, cmd: b.cmd, label: b.label };
    });
  }
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'omit',
    body: JSON.stringify({
      userId: creds.userId,
      password: creds.password,
      bots: bots
    })
  }).then(function (res) {
    return res.json().then(function (body) {
      if (!body || typeof body !== 'object') {
        return { ok: false, error: 'Invalid response from bridge service' };
      }
      if (!body.ok && res.status === 429) {
        body.error = body.error || 'Too many requests — wait a minute.';
      }
      return body;
    });
  }).catch(function (e) {
    return { ok: false, error: 'Cannot reach bridge service: ' + ((e && e.message) || String(e)) };
  });
}

function bridgesPairWhatsappQrApiUrl() {
  return bridgesFlip2ApiBase() + '/v1/pair/whatsapp-qr';
}

function bridgesPairBridgeLinkApiUrl() {
  return bridgesFlip2ApiBase() + '/v1/pair/bridge-link';
}

function flip2BrokerJsonPost(url, body) {
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'omit',
    body: JSON.stringify(body)
  }).then(function (res) {
    return res.json().then(function (parsed) {
      if (!parsed || typeof parsed !== 'object') {
        return { ok: false, error: 'Invalid response from bridge service' };
      }
      if (!parsed.ok && res.status === 429) {
        parsed.error = parsed.error || 'Too many requests — wait a minute.';
      }
      return parsed;
    });
  }).catch(function (e) {
    return { ok: false, error: 'Cannot reach bridge service: ' + ((e && e.message) || String(e)) };
  });
}

/** WhatsApp QR on this computer — broker talks to mautrix bot (no FluffyChat on Flip for pairing). */
function bridgesBrowserPairWhatsappQr(creds) {
  var bots;
  if (window.FLIP2_BRIDGE_DEFAULTS && window.FLIP2_BRIDGE_DEFAULTS.bots) {
    bots = window.FLIP2_BRIDGE_DEFAULTS.bots.map(function (b) {
      return { id: b.id, mxid: b.mxid, cmd: b.cmd, label: b.label };
    });
  }
  return flip2BrokerJsonPost(bridgesPairWhatsappQrApiUrl(), {
    userId: creds.userId,
    password: creds.password,
    bots: bots,
    timeoutMs: creds.timeoutMs || 120000
  });
}

/** Signal / Google Voice link steps in the browser. */
function bridgesBrowserPairBridgeLink(creds, bridgeId) {
  var bots;
  if (window.FLIP2_BRIDGE_DEFAULTS && window.FLIP2_BRIDGE_DEFAULTS.bots) {
    bots = window.FLIP2_BRIDGE_DEFAULTS.bots.map(function (b) {
      return { id: b.id, mxid: b.mxid, cmd: b.cmd, label: b.label };
    });
  }
  return flip2BrokerJsonPost(bridgesPairBridgeLinkApiUrl(), {
    userId: creds.userId,
    password: creds.password,
    bridgeId: bridgeId,
    bots: bots,
    timeoutMs: creds.timeoutMs || 90000
  });
}

function bridgesPairGvoicePrepareApiUrl() {
  return bridgesFlip2ApiBase() + '/v1/pair/gvoice-prepare';
}

function bridgesPairGvoiceCookiesApiUrl() {
  return bridgesFlip2ApiBase() + '/v1/pair/gvoice-cookies';
}

function bridgePairPostBody(creds) {
  var bots;
  if (window.FLIP2_BRIDGE_DEFAULTS && window.FLIP2_BRIDGE_DEFAULTS.bots) {
    bots = window.FLIP2_BRIDGE_DEFAULTS.bots.map(function (b) {
      return { id: b.id, mxid: b.mxid, cmd: b.cmd, label: b.label };
    });
  }
  return {
    userId: creds.userId,
    password: creds.password,
    bots: bots,
    timeoutMs: creds.timeoutMs || 90000
  };
}

/** Step 1: tell GV bot login; wizard shows voice.google.com + cookie paste. */
function bridgesBrowserGvoicePrepare(creds) {
  return flip2BrokerJsonPost(bridgesPairGvoicePrepareApiUrl(), bridgePairPostBody(creds));
}

/** Step 2: broker forwards cookie JSON or cURL to the bot. */
function bridgesBrowserGvoiceSubmitCookies(creds, cookiesText) {
  return flip2BrokerJsonPost(bridgesPairGvoiceCookiesApiUrl(), {
    userId: creds.userId,
    password: creds.password,
    cookies: cookiesText
  });
}

function bridgesBrowserRegisterUser(payload) {
  var url = bridgesRegisterApiUrl();
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'omit',
    body: JSON.stringify({
      username: payload.username,
      password: payload.password || undefined
    })
  }).then(function (res) {
    return res.json().then(function (body) {
      if (!body || typeof body !== 'object') {
        return { ok: false, error: 'Invalid response from registration service' };
      }
      if (!body.ok && res.status === 429) {
        body.error = body.error || 'Too many requests — wait a minute.';
      }
      return body;
    });
  }).catch(function (e) {
    return { ok: false, error: 'Cannot reach registration service: ' + ((e && e.message) || String(e)) };
  });
}
