# Flip 2 as smartphone companion — onboarding & QR

The Flip is a **secondary device**. The **master smartphone** (future app) or **desktop Flip2 Companion** owns QR scanning, OAuth, and registration. The Flip receives **short-lived bundles** over USB, LAN, or hotspot.

**Matrix admin is break-glass only** — never used in wizard, master app, or FluffyChat daily flow. See [COMPANION-MASTER-PHONE.md](COMPANION-MASTER-PHONE.md).

## Goals

| Layer | Master phone / Companion | Flip (companion) |
|-------|--------------------------|------------------|
| Matrix login | Register **end-user** with shared secret (server-side); show password once or token bundle | FluffyChat sign-in |
| WhatsApp | Scan bridge QR on **smartphone** WhatsApp | Matrix room only |
| Signal / GV | Link/OAuth on master device | Bot DM commands on Flip |
| Daily use | Settings, notifications, cursor speed | Inbox + D-pad apps |

## QR / deep-link options (by network)

### Matrix (FluffyChat)

1. **Manual (today):** Homeserver URL + user-chosen username/password on Flip (or registration via trusted Companion using **shared secret**, not admin API).
2. **Bundle v2:** `flip2://matrix-login` or `onboarding.json` with `hs`, `user`, short-lived token — pushed via ADB from master or desktop Companion.
3. **MSC3880 QR (future):** Optional; master phone scanner preferred over Flip camera.

**Today:** Wizard **Bridged chat** tab (top-level on [flip2burn.online](https://flip2burn.online)) — same flows as below.

### Chrome (no Companion required for account + Hydrate build)

1. **Create chat account** — wizard `POST`s to `https://bridge.flip2burn.online/_flip2/v1/register` (broker holds shared secret; never sent to browser).
2. **Load from this browser** — `localStorage` key `flip2-bridge-matrix-creds` after successful register.
3. Password login + FluffyChat Hydrate JSON — direct `/_matrix/client/v3/login` from the wizard origin (CORS on bridge host).
4. **WebUSB** (Get ready): install FluffyChat, push Hydrate file to Download, optional login hint `.txt`.
5. **Export / import login backup** — download or pick `.json` (`flip2.matrix-login-backup` v1) without Companion.

Registration key UI is hidden in Chrome; Companion still supports manual shared secret for self-hosted kits.

### Companion extras

**Create Matrix account** with local shared secret from bridge kit; **Paste homeserver / user / password on phone** via ADB clipboard; **Open sign-in + paste homeserver** opens FluffyChat and preloads the HS URL on the device clipboard. Focus each FluffyChat field, then use the matching Paste on phone button.

**FluffyChat Hydrate** (`client.importDump` JSON — not Flip2 login `.json`):

- **Emit on PC (no typing on Flip):** After **Create Matrix account** or **Show last saved**, use **Push FluffyChat login bundle to phone** (or **Save FluffyChat session for phone…** then copy). Companion performs a real password login, builds minimal matrix-dart-sdk dump (`box_client` + empty room/crypto boxes), and adb-pushes to **Download**. On the Flip: FluffyChat logged out → **Hydrate** → that file. Each emit registers a **new device** on Synapse.
- **Full session from another device:** Export from FluffyChat elsewhere → **Push FluffyChat session backup to phone…** → Hydrate on Flip. Do not import the same dump twice.

Flip2 **Export / Restore Flip2 login (.json)** only reloads homeserver, username, and password into the wizard — not FluffyChat native state.

### WhatsApp (mautrix)

- Bridge posts QR in Matrix room after `login qr`.
- **Master phone / desktop:** Full-size QR display; user scans with smartphone WhatsApp.
- Flip only needs **user** Matrix session.

### Signal / GV

- Bot DM on Flip; sensitive steps on master phone or desktop.

## Signed onboarding bundle (proposed)

```json
{
  "v": 1,
  "hs": "https://bridge.flip2burn.online",
  "user": "alice",
  "login_token": "…",
  "expires": 1730000000,
  "bridges": ["whatsapp", "signal", "gvoice"]
}
```

Delivery: ADB push to staged path; no admin credentials in bundle.

## Phases

| Phase | Deliverable |
|-------|-------------|
| A | Wizard bridges panel |
| B | `rotate-creds`, SSM, break-glass admin on host |
| C | User registration via shared secret (Companion / master app) |
| D | WA QR projector (user Matrix session) |
| E | Master phone: notifications, settings, hotspot — [COMPANION-MASTER-PHONE.md](COMPANION-MASTER-PHONE.md) |

## Security

- `.env` gitignored; SSM on EC2.
- Admin password only for VPS break-glass (`FLIP2_BRIDGE_BREAK_GLASS=1`).

## Related

- [COMPANION-MASTER-PHONE.md](COMPANION-MASTER-PHONE.md)
- [BRIDGES-FLIP2.md](BRIDGES-FLIP2.md)
- [BRIDGE-FLIP2BURN-ONLINE.md](BRIDGE-FLIP2BURN-ONLINE.md)
