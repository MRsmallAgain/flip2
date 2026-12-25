/**
 * Browser-safe Matrix registration broker — holds shared secret server-side only.
 * POST /v1/register with { username, password? } → same shape as Companion register.
 */
const http = require('http');
const { registerMatrixUserSharedSecret } = require('./matrix-register-core');
const { buildFluffychatDumpFromPasswordLogin } = require('./matrix-fluffychat-dump');
const { bootstrapBridgeBots } = require('./matrix-bot-bootstrap');
const {
  pairWhatsappQr,
  pairBridgeLink,
  pairGvoicePrepare,
  pairGvoiceSubmitCookies,
} = require('./matrix-bridge-pairing');

const PORT = Number(process.env.PORT || 8091);
const SECRET = String(process.env.SYNAPSE_REGISTRATION_SHARED_SECRET || '').trim();
// Public HS URL returned to clients; register API calls use internal URL on Docker network.
let HOMESERVER_PUBLIC = String(process.env.SYNAPSE_HOMESERVER_URL || '').trim().replace(/\/$/, '');
if (!HOMESERVER_PUBLIC) {
  const sn = String(process.env.SYNAPSE_SERVER_NAME || 'bridge.flip2burn.online').trim();
  HOMESERVER_PUBLIC = sn.startsWith('http') ? sn.replace(/\/$/, '') : 'https://' + sn;
}
const HOMESERVER_INTERNAL = String(process.env.SYNAPSE_INTERNAL_URL || 'http://synapse:8008').trim().replace(/\/$/, '');

const CORS_ORIGINS = String(
  process.env.FLIP2_REGISTER_CORS_ORIGINS || 'https://flip2burn.online,https://www.flip2burn.online'
)
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const WINDOW_MS = 60 * 1000;
const MAX_PER_WINDOW = Number(process.env.FLIP2_REGISTER_RATE_LIMIT || 12);
const hits = new Map();

function clientIp(req) {
  const xf = req.headers['x-forwarded-for'];
  if (xf) return String(xf).split(',')[0].trim();
  return req.socket.remoteAddress || 'unknown';
}

function rateLimited(ip) {
  const now = Date.now();
  let bucket = hits.get(ip);
  if (!bucket || now - bucket.start > WINDOW_MS) {
    bucket = { start: now, n: 0 };
    hits.set(ip, bucket);
  }
  bucket.n += 1;
  if (hits.size > 5000) {
    for (const [k, v] of hits) {
      if (now - v.start > WINDOW_MS) hits.delete(k);
    }
  }
  return bucket.n > MAX_PER_WINDOW;
}

function corsOrigin(req) {
  const o = req.headers.origin;
  if (!o) return CORS_ORIGINS[0] || '';
  if (CORS_ORIGINS.includes(o)) return o;
  return '';
}

function sendJson(res, status, body, corsAllow) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    'Access-Control-Allow-Origin': corsAllow || '',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    Vary: 'Origin',
  });
  res.end(payload);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let len = 0;
    req.on('data', (c) => {
      len += c.length;
      if (len > 65536) {
        reject(new Error('body too large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const allow = corsOrigin(req);
  const path = (req.url || '').split('?')[0];

  const CORS_POST_PATHS = new Set([
    '/v1/register',
    '/v1/hydrate',
    '/v1/bootstrap-bots',
    '/v1/pair/whatsapp-qr',
    '/v1/pair/bridge-link',
    '/v1/pair/gvoice-prepare',
    '/v1/pair/gvoice-cookies',
    '/health',
  ]);
  if (req.method === 'OPTIONS' && CORS_POST_PATHS.has(path)) {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': allow,
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
      Vary: 'Origin',
    });
    res.end();
    return;
  }

  if (req.method === 'GET' && path === '/health') {
    sendJson(res, 200, { ok: true, homeserver: HOMESERVER_PUBLIC, hasSecret: !!SECRET }, allow);
    return;
  }

  if (req.method === 'POST' && path === '/v1/register') {
    if (!SECRET) {
      sendJson(res, 503, { ok: false, error: 'Registration broker not configured' }, allow);
      return;
    }
    const ip = clientIp(req);
    if (rateLimited(ip)) {
      sendJson(res, 429, { ok: false, error: 'Too many requests — wait a minute and try again.' }, allow);
      return;
    }
    let raw;
    try {
      raw = await readBody(req);
    } catch (e) {
      sendJson(res, 400, { ok: false, error: String(e.message || e) }, allow);
      return;
    }
    let data;
    try {
      data = JSON.parse(raw || '{}');
    } catch (_e) {
      sendJson(res, 400, { ok: false, error: 'Invalid JSON body' }, allow);
      return;
    }
    const result = await registerMatrixUserSharedSecret(fetch, {
      homeserverUrl: HOMESERVER_INTERNAL,
      username: data.username,
      password: data.password,
      registrationSharedSecret: SECRET,
    });
    if (result.ok && result.homeserverUrl) result.homeserverUrl = HOMESERVER_PUBLIC;
    const status = result.ok ? 200 : result.usernameTaken ? 409 : 400;
    sendJson(res, status, result, allow);
    return;
  }

  if (req.method === 'POST' && path === '/v1/hydrate') {
    const ip = clientIp(req);
    if (rateLimited(ip)) {
      sendJson(res, 429, { ok: false, error: 'Too many requests — wait a minute and try again.' }, allow);
      return;
    }
    let raw;
    try {
      raw = await readBody(req);
    } catch (e) {
      sendJson(res, 400, { ok: false, error: String(e.message || e) }, allow);
      return;
    }
    let data;
    try {
      data = JSON.parse(raw || '{}');
    } catch (_e) {
      sendJson(res, 400, { ok: false, error: 'Invalid JSON body' }, allow);
      return;
    }
    const userId = String(data.userId || '').trim();
    const password = String(data.password || '');
    if (!userId || !password) {
      sendJson(res, 400, { ok: false, error: 'userId and password required' }, allow);
      return;
    }
    const result = await buildFluffychatDumpFromPasswordLogin(fetch, {
      homeserverInternal: HOMESERVER_INTERNAL,
      homeserverPublic: HOMESERVER_PUBLIC,
      userId: userId,
      password: password,
    });
    sendJson(res, result.ok ? 200 : 400, result, allow);
    return;
  }

  if (req.method === 'POST' && path === '/v1/bootstrap-bots') {
    const ip = clientIp(req);
    if (rateLimited(ip)) {
      sendJson(res, 429, { ok: false, error: 'Too many requests — wait a minute and try again.' }, allow);
      return;
    }
    let raw;
    try {
      raw = await readBody(req);
    } catch (e) {
      sendJson(res, 400, { ok: false, error: String(e.message || e) }, allow);
      return;
    }
    let data;
    try {
      data = JSON.parse(raw || '{}');
    } catch (_e) {
      sendJson(res, 400, { ok: false, error: 'Invalid JSON body' }, allow);
      return;
    }
    const userId = String(data.userId || '').trim();
    const password = String(data.password || '');
    if (!userId || !password) {
      sendJson(res, 400, { ok: false, error: 'userId and password required' }, allow);
      return;
    }
    const serverName = String(process.env.SYNAPSE_SERVER_NAME || 'bridge.flip2burn.online').trim();
    const result = await bootstrapBridgeBots(fetch, {
      homeserverInternal: HOMESERVER_INTERNAL,
      homeserverPublic: HOMESERVER_PUBLIC,
      serverName: serverName,
      userId,
      password,
      bots: data.bots,
    });
    sendJson(res, result.ok ? 200 : 400, result, allow);
    return;
  }

  function readPairCreds(data) {
    const userId = String(data.userId || '').trim();
    const password = String(data.password || '');
    if (!userId || !password) {
      return { err: { status: 400, body: { ok: false, error: 'userId and password required' } } };
    }
    const serverName = String(process.env.SYNAPSE_SERVER_NAME || 'bridge.flip2burn.online').trim();
    return {
      userId,
      password,
      serverName,
      pairOpts: {
        homeserverInternal: HOMESERVER_INTERNAL,
        homeserverPublic: HOMESERVER_PUBLIC,
        serverName,
        userId,
        password,
        bots: data.bots,
        timeoutMs: data.timeoutMs,
      },
    };
  }

  if (req.method === 'POST' && path === '/v1/pair/whatsapp-qr') {
    const ip = clientIp(req);
    if (rateLimited(ip)) {
      sendJson(res, 429, { ok: false, error: 'Too many requests — wait a minute and try again.' }, allow);
      return;
    }
    let raw;
    try {
      raw = await readBody(req);
    } catch (e) {
      sendJson(res, 400, { ok: false, error: String(e.message || e) }, allow);
      return;
    }
    let data;
    try {
      data = JSON.parse(raw || '{}');
    } catch (_e) {
      sendJson(res, 400, { ok: false, error: 'Invalid JSON body' }, allow);
      return;
    }
    const creds = readPairCreds(data);
    if (creds.err) {
      sendJson(res, creds.err.status, creds.err.body, allow);
      return;
    }
    const result = await pairWhatsappQr(fetch, creds.pairOpts);
    sendJson(res, result.ok ? 200 : 400, result, allow);
    return;
  }

  if (req.method === 'POST' && path === '/v1/pair/bridge-link') {
    const ip = clientIp(req);
    if (rateLimited(ip)) {
      sendJson(res, 429, { ok: false, error: 'Too many requests — wait a minute and try again.' }, allow);
      return;
    }
    let raw;
    try {
      raw = await readBody(req);
    } catch (e) {
      sendJson(res, 400, { ok: false, error: String(e.message || e) }, allow);
      return;
    }
    let data;
    try {
      data = JSON.parse(raw || '{}');
    } catch (_e) {
      sendJson(res, 400, { ok: false, error: 'Invalid JSON body' }, allow);
      return;
    }
    const bridgeId = String(data.bridgeId || '').trim();
    if (bridgeId !== 'signal' && bridgeId !== 'gvoice') {
      sendJson(res, 400, { ok: false, error: 'bridgeId must be signal or gvoice' }, allow);
      return;
    }
    const creds = readPairCreds(data);
    if (creds.err) {
      sendJson(res, creds.err.status, creds.err.body, allow);
      return;
    }
    if (bridgeId === 'gvoice') {
      sendJson(
        res,
        400,
        {
          ok: false,
          error:
            'Use “Start Google Voice link” then paste cookies — Google Voice cannot use a simple link like Signal.',
        },
        allow
      );
      return;
    }
    const result = await pairBridgeLink(fetch, { ...creds.pairOpts, bridgeId });
    sendJson(res, result.ok ? 200 : 400, result, allow);
    return;
  }

  if (req.method === 'POST' && path === '/v1/pair/gvoice-prepare') {
    const ip = clientIp(req);
    if (rateLimited(ip)) {
      sendJson(res, 429, { ok: false, error: 'Too many requests — wait a minute and try again.' }, allow);
      return;
    }
    let raw;
    try {
      raw = await readBody(req);
    } catch (e) {
      sendJson(res, 400, { ok: false, error: String(e.message || e) }, allow);
      return;
    }
    let data;
    try {
      data = JSON.parse(raw || '{}');
    } catch (_e) {
      sendJson(res, 400, { ok: false, error: 'Invalid JSON body' }, allow);
      return;
    }
    const creds = readPairCreds(data);
    if (creds.err) {
      sendJson(res, creds.err.status, creds.err.body, allow);
      return;
    }
    const result = await pairGvoicePrepare(fetch, creds.pairOpts);
    sendJson(res, result.ok ? 200 : 400, result, allow);
    return;
  }

  if (req.method === 'POST' && path === '/v1/pair/gvoice-cookies') {
    const ip = clientIp(req);
    if (rateLimited(ip)) {
      sendJson(res, 429, { ok: false, error: 'Too many requests — wait a minute and try again.' }, allow);
      return;
    }
    let raw;
    try {
      raw = await readBody(req);
    } catch (e) {
      sendJson(res, 400, { ok: false, error: String(e.message || e) }, allow);
      return;
    }
    let data;
    try {
      data = JSON.parse(raw || '{}');
    } catch (_e) {
      sendJson(res, 400, { ok: false, error: 'Invalid JSON body' }, allow);
      return;
    }
    const creds = readPairCreds(data);
    if (creds.err) {
      sendJson(res, creds.err.status, creds.err.body, allow);
      return;
    }
    const cookies = data.cookies != null ? data.cookies : data.cookieJson;
    if (cookies == null || String(cookies).trim() === '') {
      sendJson(res, 400, { ok: false, error: 'cookies required (JSON or cURL)' }, allow);
      return;
    }
    const result = await pairGvoiceSubmitCookies(fetch, {
      ...creds.pairOpts,
      cookies: String(cookies),
    });
    sendJson(res, result.ok ? 200 : 400, result, allow);
    return;
  }

  sendJson(res, 404, { ok: false, error: 'not found' }, allow);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log('flip2-register listening on', PORT, 'public', HOMESERVER_PUBLIC, 'internal', HOMESERVER_INTERNAL);
});
