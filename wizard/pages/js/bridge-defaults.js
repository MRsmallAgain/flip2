// Single source for Flip2 VPS Matrix + mautrix defaults (wizard + docs parity).
// Companion matrix-wa-qr.js / main.js use the same URL string in native code.
window.FLIP2_BRIDGE_DEFAULTS = {
  homeserver: 'https://bridge.flip2burn.online',
  serverName: 'bridge.flip2burn.online',
  defaultTier: 2,
  bots: [
    { id: 'whatsapp', label: 'WhatsApp', mxid: '@whatsappbot:bridge.flip2burn.online', cmd: 'login qr' },
    { id: 'signal', label: 'Signal', mxid: '@signalbot:bridge.flip2burn.online', cmd: 'link' },
    { id: 'gvoice', label: 'Google Voice', mxid: '@gvoicebot:bridge.flip2burn.online', cmd: 'login' }
  ]
};
