/**
 * Open DM with each mautrix bridge bot and send the pairing starter command.
 * Same flow as companion/lib/matrix-wa-qr.js (login + createRoom + sendText).
 */
function hsHostFromUrl(homeserverUrl) {
  const u = String(homeserverUrl || '').replace(/\/$/, '');
  try {
    return new URL(u).hostname;
  } catch (_e) {
    return u.replace(/^https?:\/\//, '').split('/')[0];
  }
}

function matrixBase(homeserverUrl) {
  return String(homeserverUrl || '').replace(/\/$/, '');
}

const DEFAULT_BOTS = [
  { id: 'whatsapp', mxidSuffix: 'whatsappbot', cmd: 'login qr' },
  { id: 'signal', mxidSuffix: 'signalbot', cmd: 'link' },
  { id: 'gvoice', mxidSuffix: 'gvoicebot', cmd: 'login' },
];

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function matrixPasswordLogin(fetchFn, homeserverInternal, homeserverPublic, userId, password) {
  const base = matrixBase(homeserverInternal);
  let uid = String(userId || '').trim();
  const localpart = uid.includes('@') ? uid.split(':')[0].slice(1) : uid.replace(/^@/, '').split(':')[0];
  const res = await fetchFn(base + '/_matrix/client/v3/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      type: 'm.login.password',
      identifier: { type: 'm.id.user', user: localpart },
      password: String(password || ''),
      initial_device_display_name: 'Flip2 Wizard bootstrap',
    }),
  });
  let body;
  try {
    body = await res.json();
  } catch (_e) {
    return { ok: false, error: 'Invalid login response' };
  }
  if (!res.ok) return { ok: false, error: body.error || body.errcode || 'Login failed' };
  return {
    ok: true,
    accessToken: body.access_token,
    userId: body.user_id,
    homeserverInternal: base,
    homeserverPublic: matrixBase(homeserverPublic || homeserverInternal),
  };
}

async function findDmRoom(fetchFn, base, accessToken, botMxid) {
  const res = await fetchFn(base + '/_matrix/client/v3/joined_rooms', {
    headers: { Authorization: 'Bearer ' + accessToken },
  });
  if (!res.ok) return null;
  const data = await res.json();
  for (const roomId of data.joined_rooms || []) {
    const mres = await fetchFn(
      base + '/_matrix/client/v3/rooms/' + encodeURIComponent(roomId) + '/joined_members',
      { headers: { Authorization: 'Bearer ' + accessToken } }
    );
    if (!mres.ok) continue;
    const members = await mres.json();
    const joined = Object.keys(members.joined || {});
    if (joined.length === 2 && joined.includes(botMxid)) return roomId;
  }
  return null;
}

async function createDmRoom(fetchFn, base, accessToken, botMxid) {
  const res = await fetchFn(base + '/_matrix/client/v3/createRoom', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + accessToken,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      preset: 'trusted_private_chat',
      is_direct: true,
      invite: [botMxid],
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) return { ok: false, error: body.error || body.errcode || 'Could not open DM' };
  return { ok: true, roomId: body.room_id };
}

async function sendText(fetchFn, base, accessToken, roomId, bodyText) {
  const txn = 'flip2-bs-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
  const res = await fetchFn(
    base +
      '/_matrix/client/v3/rooms/' +
      encodeURIComponent(roomId) +
      '/send/m.room.message/' +
      txn,
    {
      method: 'PUT',
      headers: {
        Authorization: 'Bearer ' + accessToken,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ msgtype: 'm.text', body: bodyText }),
    }
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    return { ok: false, error: err.error || err.errcode || 'Send failed' };
  }
  return { ok: true };
}

function botMxid(serverName, suffix) {
  return '@' + suffix + ':' + serverName;
}

async function bootstrapBridgeBots(fetchFn, opts) {
  const serverName =
    opts.serverName ||
    hsHostFromUrl(opts.homeserverPublic || opts.homeserverInternal || 'bridge.flip2burn.online');
  const login = await matrixPasswordLogin(
    fetchFn,
    opts.homeserverInternal,
    opts.homeserverPublic,
    opts.userId,
    opts.password
  );
  if (!login.ok) return login;

  const botList =
    opts.bots && opts.bots.length
      ? opts.bots.map((b) => ({
          id: b.id,
          mxid: b.mxid || botMxid(serverName, b.mxidSuffix || b.id + 'bot'),
          cmd: b.cmd || 'help',
          label: b.label || b.id,
        }))
      : DEFAULT_BOTS.map((b) => ({
          id: b.id,
          mxid: botMxid(serverName, b.mxidSuffix),
          cmd: b.cmd,
          label: b.id,
        }));

  const base = login.homeserverInternal;
  const token = login.accessToken;
  const results = [];

  for (const bot of botList) {
    const row = { id: bot.id, mxid: bot.mxid, cmd: bot.cmd, ok: false };
    try {
      let roomId = await findDmRoom(fetchFn, base, token, bot.mxid);
      if (!roomId) {
        const created = await createDmRoom(fetchFn, base, token, bot.mxid);
        if (!created.ok) {
          row.error = created.error;
          results.push(row);
          continue;
        }
        roomId = created.roomId;
        await sleep(1500);
      }
      row.roomId = roomId;
      const sent = await sendText(fetchFn, base, token, roomId, bot.cmd);
      if (!sent.ok) {
        row.error = sent.error;
        results.push(row);
        continue;
      }
      row.ok = true;
      row.hint = 'Chat started — open FluffyChat and read the bot reply.';
    } catch (e) {
      row.error = (e && e.message) || String(e);
    }
    results.push(row);
    await sleep(800);
  }

  const okCount = results.filter((r) => r.ok).length;
  return {
    ok: okCount > 0,
    results,
    hint:
      okCount === botList.length
        ? 'All three bridge chats are ready in FluffyChat. Finish WhatsApp QR / Signal link / Google Voice sign-in in each room.'
        : okCount > 0
          ? okCount + ' of ' + botList.length + ' bridge chats started. Retry failed bots or open them manually in step 4.'
          : 'Could not start bridge chats — check bridges are registered on the server (register-bridges.sh).',
  };
}

module.exports = { bootstrapBridgeBots, DEFAULT_BOTS, botMxid };
