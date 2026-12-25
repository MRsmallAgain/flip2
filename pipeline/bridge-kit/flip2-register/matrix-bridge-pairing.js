/**
 * Browser broker: Matrix login + bot DM pairing (WA QR, Signal/GV link text).
 * Mirrors companion/lib/matrix-wa-qr.js — credentials only, no admin secret.
 */
const { botMxid, DEFAULT_BOTS } = require('./matrix-bot-bootstrap');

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
      initial_device_display_name: 'Flip2 Wizard pairing',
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

async function findDmRoom(fetchFn, base, accessToken, botMxidStr) {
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
    if (joined.length === 2 && joined.includes(botMxidStr)) return roomId;
  }
  return null;
}

async function createDmRoom(fetchFn, base, accessToken, botMxidStr) {
  const res = await fetchFn(base + '/_matrix/client/v3/createRoom', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + accessToken,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      preset: 'trusted_private_chat',
      is_direct: true,
      invite: [botMxidStr],
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) return { ok: false, error: body.error || body.errcode || 'Could not open DM with bridge bot' };
  return { ok: true, roomId: body.room_id };
}

async function ensureBotDm(fetchFn, base, accessToken, botMxidStr) {
  let roomId = await findDmRoom(fetchFn, base, accessToken, botMxidStr);
  if (roomId) return { ok: true, roomId };
  const created = await createDmRoom(fetchFn, base, accessToken, botMxidStr);
  if (!created.ok) return created;
  await sleep(2000);
  return { ok: true, roomId: created.roomId };
}

async function sendText(fetchFn, base, accessToken, roomId, bodyText) {
  const txn = 'flip2-pair-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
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

async function pollQrImage(fetchFn, base, accessToken, roomId, timeoutMs) {
  const deadline = Date.now() + (timeoutMs || 120000);
  let from;
  while (Date.now() < deadline) {
    const url =
      base +
      '/_matrix/client/v3/rooms/' +
      encodeURIComponent(roomId) +
      '/messages?dir=b&limit=40' +
      (from ? '&from=' + encodeURIComponent(from) : '');
    const res = await fetchFn(url, {
      headers: { Authorization: 'Bearer ' + accessToken },
    });
    if (res.ok) {
      const data = await res.json();
      for (const ev of data.chunk || []) {
        if (ev.type !== 'm.room.message') continue;
        const c = ev.content || {};
        if (c.msgtype === 'm.image' && c.url) {
          return { mxc: c.url, mime: c.info && c.info.mimetype };
        }
      }
      from = data.end;
    }
    await sleep(2500);
  }
  return null;
}

async function fetchMxcAsDataUrl(fetchFn, base, accessToken, mxc) {
  const m = /^mxc:\/\/([^/]+)\/(.+)$/.exec(mxc);
  if (!m) return null;
  const mediaUrl =
    base +
    '/_matrix/client/v1/media/download/' +
    encodeURIComponent(m[1]) +
    '/' +
    encodeURIComponent(m[2]);
  const res = await fetchFn(mediaUrl, {
    headers: { Authorization: 'Bearer ' + accessToken },
  });
  if (!res.ok) return null;
  const buf = Buffer.from(await res.arrayBuffer());
  const ct = res.headers.get('content-type') || 'image/png';
  return 'data:' + ct + ';base64,' + buf.toString('base64');
}

function extractLinkFromBody(body) {
  const text = String(body || '');
  const m = text.match(/https?:\/\/[^\s<>"')]+/i);
  return m ? m[0].replace(/[.,;]+$/, '') : null;
}

async function pollBotReply(fetchFn, base, accessToken, roomId, opts) {
  const timeoutMs = opts.timeoutMs || 90000;
  const wantImage = !!opts.wantImage;
  const wantLink = !!opts.wantLink;
  const deadline = Date.now() + timeoutMs;
  const seen = new Set();
  let from;
  while (Date.now() < deadline) {
    const url =
      base +
      '/_matrix/client/v3/rooms/' +
      encodeURIComponent(roomId) +
      '/messages?dir=b&limit=25' +
      (from ? '&from=' + encodeURIComponent(from) : '');
    const res = await fetchFn(url, {
      headers: { Authorization: 'Bearer ' + accessToken },
    });
    if (res.ok) {
      const data = await res.json();
      for (const ev of data.chunk || []) {
        if (seen.has(ev.event_id)) continue;
        seen.add(ev.event_id);
        if (ev.type !== 'm.room.message') continue;
        const c = ev.content || {};
        if (wantImage && c.msgtype === 'm.image' && c.url) {
          return { kind: 'image', mxc: c.url, body: c.body };
        }
        if (c.msgtype === 'm.text' || c.msgtype === 'm.notice') {
          const body = c.body || '';
          if (wantLink) {
            const link = extractLinkFromBody(body);
            if (link) return { kind: 'link', link, body };
          }
          if (!wantImage && body.length > 20) {
            return { kind: 'text', body };
          }
        }
      }
      from = data.end;
    }
    await sleep(2500);
  }
  return null;
}

function defaultWhatsappBot(serverName) {
  return botMxid(serverName, 'whatsappbot');
}

function resolveBot(serverName, bridgeId, customBots) {
  if (customBots && customBots.length) {
    const row = customBots.find((b) => b.id === bridgeId);
    if (row) {
      return {
        id: row.id,
        mxid: row.mxid || botMxid(serverName, row.mxidSuffix || row.id + 'bot'),
        cmd: row.cmd,
        label: row.label || row.id,
      };
    }
  }
  const def = DEFAULT_BOTS.find((b) => b.id === bridgeId);
  if (!def) return null;
  return {
    id: def.id,
    mxid: botMxid(serverName, def.mxidSuffix),
    cmd: def.cmd,
    label: def.id,
  };
}

async function pairWhatsappQr(fetchFn, opts) {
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

  const bot = resolveBot(serverName, 'whatsapp', opts.bots) || {
    id: 'whatsapp',
    mxid: defaultWhatsappBot(serverName),
    cmd: 'login qr',
    label: 'WhatsApp',
  };
  const dm = await ensureBotDm(fetchFn, login.homeserverInternal, login.accessToken, bot.mxid);
  if (!dm.ok) return dm;

  const sent = await sendText(fetchFn, login.homeserverInternal, login.accessToken, dm.roomId, bot.cmd);
  if (!sent.ok) return sent;

  const qr = await pollQrImage(
    fetchFn,
    login.homeserverInternal,
    login.accessToken,
    dm.roomId,
    opts.timeoutMs || 120000
  );
  if (!qr) {
    return {
      ok: false,
      error: 'No QR from WhatsApp bridge yet — wait a minute and try again, or check the bot accepted your invite.',
    };
  }

  const dataUrl = await fetchMxcAsDataUrl(
    fetchFn,
    login.homeserverInternal,
    login.accessToken,
    qr.mxc
  );
  if (!dataUrl) {
    return { ok: false, error: 'QR found but image download failed.', mxc: qr.mxc };
  }

  return {
    ok: true,
    bridge: 'whatsapp',
    qrDataUrl: dataUrl,
    hint: 'On your smartphone: WhatsApp → Settings → Linked devices → Link a device → scan this QR.',
  };
}

async function pairBridgeLink(fetchFn, opts) {
  const bridgeId = opts.bridgeId;
  if (bridgeId !== 'signal' && bridgeId !== 'gvoice') {
    return { ok: false, error: 'bridgeId must be signal or gvoice' };
  }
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

  const bot = resolveBot(serverName, bridgeId, opts.bots);
  if (!bot) return { ok: false, error: 'Unknown bridge: ' + bridgeId };

  const dm = await ensureBotDm(fetchFn, login.homeserverInternal, login.accessToken, bot.mxid);
  if (!dm.ok) return dm;

  const sent = await sendText(fetchFn, login.homeserverInternal, login.accessToken, dm.roomId, bot.cmd);
  if (!sent.ok) return sent;

  const reply = await pollBotReply(fetchFn, login.homeserverInternal, login.accessToken, dm.roomId, {
    timeoutMs: opts.timeoutMs || 90000,
    wantLink: true,
    wantImage: bridgeId === 'signal',
  });

  if (!reply) {
    return {
      ok: false,
      error:
        'No reply from ' +
        bot.label +
        ' bridge yet. Try again in a minute — the bot may still be starting.',
    };
  }

  const out = {
    ok: true,
    bridge: bridgeId,
    body: reply.body,
    hint:
      bridgeId === 'signal'
        ? 'Open the link on a device where Signal is installed (or scan QR if shown). FluffyChat on the Flip only needs your chats after linking.'
        : 'Follow the Google Voice steps in the message above in a browser. Your Flip only reads bridged threads in FluffyChat.',
  };

  if (reply.kind === 'link') {
    out.link = reply.link;
  }
  if (reply.kind === 'image' && reply.mxc) {
    const dataUrl = await fetchMxcAsDataUrl(
      fetchFn,
      login.homeserverInternal,
      login.accessToken,
      reply.mxc
    );
    if (dataUrl) out.qrDataUrl = dataUrl;
  }

  return out;
}

const GVOICE_REQUIRED_COOKIE_KEYS = ['SID', 'HSID', 'SSID', 'OSID', 'APISID', 'SAPISID'];

function parseGvoiceCookiesInput(raw) {
  const s = String(raw || '').trim();
  if (!s) return { ok: false, error: 'Paste Google cookie JSON or a cURL command from your browser.' };

  if (s.startsWith('{')) {
    let obj;
    try {
      obj = JSON.parse(s);
    } catch (_e) {
      return { ok: false, error: 'Cookie JSON is invalid — check brackets and quotes.' };
    }
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
      return { ok: false, error: 'Cookie JSON must be an object with keys like SID, HSID, …' };
    }
    return { ok: true, payload: JSON.stringify(obj), kind: 'json' };
  }

  if (/^curl\s/i.test(s) || s.includes('curl ')) {
    if (!/\bSID=/.test(s)) {
      return { ok: false, error: 'cURL must include Google session cookies (SID, HSID, …).' };
    }
    return { ok: true, payload: s, kind: 'curl' };
  }

  return {
    ok: false,
    error:
      'Paste either a JSON object from the browser (mautrix-manager or devtools) or a full cURL copy.',
  };
}

function gvoiceCookiesMissingKeys(obj) {
  const missing = [];
  for (const k of GVOICE_REQUIRED_COOKIE_KEYS) {
    if (!obj[k] || !String(obj[k]).trim()) missing.push(k);
  }
  return missing;
}

async function pollGvoiceLoginSuccess(fetchFn, base, accessToken, roomId, timeoutMs) {
  const deadline = Date.now() + (timeoutMs || 90000);
  const failRx = /failed|error|invalid|could not|unable to/i;
  const okRx = /logged in|successfully|bridge.*chat|syncing|connected/i;
  let from;
  while (Date.now() < deadline) {
    const url =
      base +
      '/_matrix/client/v3/rooms/' +
      encodeURIComponent(roomId) +
      '/messages?dir=b&limit=15' +
      (from ? '&from=' + encodeURIComponent(from) : '');
    const res = await fetchFn(url, {
      headers: { Authorization: 'Bearer ' + accessToken },
    });
    if (res.ok) {
      const data = await res.json();
      for (const ev of data.chunk || []) {
        if (ev.type !== 'm.room.message') continue;
        const body = (ev.content && ev.content.body) || '';
        if (!body) continue;
        if (failRx.test(body)) return { ok: false, error: body.slice(0, 400) };
        if (okRx.test(body)) return { ok: true, body };
      }
      from = data.end;
    }
    await sleep(2500);
  }
  return {
    ok: true,
    uncertain: true,
    hint: 'Cookies were sent to the bridge. If chats do not appear in FluffyChat within a few minutes, sign in again at voice.google.com and retry.',
  };
}

async function pairGvoicePrepare(fetchFn, opts) {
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

  const bot = resolveBot(serverName, 'gvoice', opts.bots);
  if (!bot) return { ok: false, error: 'Google Voice bot not configured on server.' };

  const dm = await ensureBotDm(fetchFn, login.homeserverInternal, login.accessToken, bot.mxid);
  if (!dm.ok) return dm;

  const sent = await sendText(fetchFn, login.homeserverInternal, login.accessToken, dm.roomId, bot.cmd);
  if (!sent.ok) return sent;

  return {
    ok: true,
    bridge: 'gvoice',
    phase: 'awaiting_cookies',
    voiceUrl: 'https://voice.google.com/',
    hint:
      'Google does not offer a simple link like WhatsApp. Sign in below, copy cookies with mautrix-manager (easiest) or devtools, then paste here — we send them to the bridge for you.',
    steps: [
      'Open voice.google.com in a private/incognito window and sign in with the Google account that has Voice.',
      'Use mautrix-manager (recommended) or browser devtools to export session cookies as JSON.',
      'Paste the JSON (or a cURL that includes cookies) below and tap Finish Google Voice link.',
    ],
    managerUrl: 'https://github.com/mautrix/manager/releases',
    docsUrl: 'https://docs.mau.fi/bridges/go/gvoice/authentication.html',
  };
}

async function pairGvoiceSubmitCookies(fetchFn, opts) {
  const parsed = parseGvoiceCookiesInput(opts.cookies || opts.cookieJson || opts.curl);
  if (!parsed.ok) return parsed;

  if (parsed.kind === 'json') {
    let obj;
    try {
      obj = JSON.parse(parsed.payload);
    } catch (_e) {
      return { ok: false, error: 'Invalid cookie JSON.' };
    }
    const missing = gvoiceCookiesMissingKeys(obj);
    if (missing.length) {
      return {
        ok: false,
        error:
          'Cookie JSON is missing required keys: ' +
          missing.join(', ') +
          '. Export again after signing in at voice.google.com.',
      };
    }
  }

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

  const bot = resolveBot(serverName, 'gvoice', opts.bots);
  if (!bot) return { ok: false, error: 'Google Voice bot not configured on server.' };

  const dm = await ensureBotDm(fetchFn, login.homeserverInternal, login.accessToken, bot.mxid);
  if (!dm.ok) return dm;

  const sent = await sendText(
    fetchFn,
    login.homeserverInternal,
    login.accessToken,
    dm.roomId,
    parsed.payload
  );
  if (!sent.ok) return sent;

  const result = await pollGvoiceLoginSuccess(
    fetchFn,
    login.homeserverInternal,
    login.accessToken,
    dm.roomId,
    opts.timeoutMs || 90000
  );
  if (!result.ok) return { ok: false, bridge: 'gvoice', error: result.error };
  if (result.uncertain) {
    return { ok: true, bridge: 'gvoice', hint: result.hint };
  }
  return {
    ok: true,
    bridge: 'gvoice',
    body: result.body,
    hint: 'Google Voice is linked. Open FluffyChat on the Flip to see bridged SMS threads.',
  };
}

module.exports = {
  pairWhatsappQr,
  pairBridgeLink,
  pairGvoicePrepare,
  pairGvoiceSubmitCookies,
  defaultWhatsappBot,
  matrixPasswordLogin,
};
