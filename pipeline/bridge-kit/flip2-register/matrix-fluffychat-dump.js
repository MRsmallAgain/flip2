/**
 * FluffyChat Hydrate JSON (same as companion/lib/matrix-fluffychat-dump.js).
 */
const crypto = require('crypto');

const IMPORT_DUMP_BOX_KEYS = [
  'box_client',
  'box_account_data',
  'box_rooms',
  'box_preload_room_states',
  'box_non_preload_room_states',
  'box_room_members',
  'box_to_device_queue',
  'box_room_account_data',
  'box_inbound_group_sessions',
  'box_inbound_group_sessions_upload_queue',
  'box_outbound_group_sessions',
  'box_olm_session',
  'box_device_keys_list',
  'box_last_sent_olm_messages',
  'box_ssss_cache',
  'box_presences',
  'box_timeline_fragments',
  'box_seen_device_ids',
  'box_seen_device_keys',
];

const DB_VERSION = '12';

function randomDeviceId() {
  return crypto.randomBytes(10).toString('hex').toUpperCase();
}

function emptyDumpMap() {
  const out = {};
  for (const k of IMPORT_DUMP_BOX_KEYS) out[k] = {};
  return out;
}

function buildFluffychatImportDumpJson(session) {
  const hs = String(session.homeserverUrl || '').replace(/\/$/, '');
  const userId = String(session.userId || '');
  const token = String(session.accessToken || session.token || '');
  if (!hs || !userId || !token) {
    throw new Error('homeserverUrl, userId, and accessToken required for FluffyChat dump');
  }
  const deviceId = session.deviceId ? String(session.deviceId) : randomDeviceId();

  const boxClient = {
    version: DB_VERSION,
    homeserver_url: hs,
    user_id: userId,
    token: token,
    device_id: deviceId,
  };
  const refresh = session.refreshToken ? String(session.refreshToken) : '';
  if (refresh) boxClient.refresh_token = refresh;
  if (session.tokenExpiresMs != null && session.tokenExpiresMs !== '') {
    boxClient.token_expires_at = String(session.tokenExpiresMs);
  }

  const dataMap = emptyDumpMap();
  dataMap.box_client = boxClient;
  return JSON.stringify(dataMap);
}

async function matrixPasswordLogin(fetchFn, opts) {
  const hs = String(opts.homeserverUrl || opts.homeserverInternal || '').replace(/\/$/, '');
  let userId = String(opts.userId || '').trim();
  const password = String(opts.password || '');
  if (!hs || !password) {
    return { ok: false, error: 'homeserverUrl and password required' };
  }
  if (!userId) {
    return { ok: false, error: 'userId or username required' };
  }
  const localpart = userId.startsWith('@') && userId.includes(':')
    ? userId
    : userId.replace(/^@/, '').split(':')[0];
  const identifier = { type: 'm.id.user', user: localpart };

  const deviceId = opts.deviceId ? String(opts.deviceId) : randomDeviceId();
  const loginUrl = hs + '/_matrix/client/v3/login';
  let res;
  try {
    res = await fetchFn(loginUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'm.login.password',
        identifier: identifier,
        password: password,
        initial_device_display_name: 'Flip2 Wizard',
        device_id: deviceId,
      }),
    });
  } catch (e) {
    return { ok: false, error: 'Login request failed: ' + ((e && e.message) || String(e)) };
  }

  let body;
  try {
    body = await res.json();
  } catch (_e) {
    return { ok: false, error: 'Invalid login response (HTTP ' + res.status + ')' };
  }

  if (!res.ok) {
    const err = String(body.error || body.errcode || 'HTTP ' + res.status);
    return { ok: false, error: err, errcode: body.errcode, httpStatus: res.status };
  }

  const accessToken = body.access_token;
  if (!accessToken) {
    return { ok: false, error: 'Login succeeded but no access_token in response' };
  }

  return {
    ok: true,
    homeserverUrl: hs,
    userId: body.user_id || userId,
    accessToken: accessToken,
    deviceId: body.device_id || deviceId,
    refreshToken: body.refresh_token || undefined,
    expiresInMs: body.expires_in_ms != null ? body.expires_in_ms : undefined,
  };
}

async function buildFluffychatDumpFromPasswordLogin(fetchFn, creds) {
  const login = await matrixPasswordLogin(fetchFn, {
    homeserverUrl: creds.homeserverInternal,
    userId: creds.userId,
    password: creds.password,
    deviceId: creds.deviceId,
  });
  if (!login.ok) return login;

  let tokenExpiresMs;
  if (login.expiresInMs != null) {
    tokenExpiresMs = String(Date.now() + Number(login.expiresInMs));
  }

  const publicHs = creds.homeserverPublic || login.homeserverUrl;
  const dump = buildFluffychatImportDumpJson({
    homeserverUrl: publicHs,
    userId: login.userId,
    accessToken: login.accessToken,
    deviceId: login.deviceId,
    refreshToken: login.refreshToken,
    tokenExpiresMs: tokenExpiresMs,
  });

  return {
    ok: true,
    dump: dump,
    userId: login.userId,
    deviceId: login.deviceId,
    homeserverUrl: publicHs,
    hint:
      'Fresh login session for FluffyChat Hydrate. Each export performs a new device login on the homeserver.',
  };
}

module.exports = {
  buildFluffychatImportDumpJson,
  matrixPasswordLogin,
  buildFluffychatDumpFromPasswordLogin,
};
