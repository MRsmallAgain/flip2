# Bridge kit — VPS / homelab templates (v1)

Docker Compose **fragments** for Matrix bridges (WhatsApp, Signal, Google Voice). **No secrets in git** — copy `.env.example` to `.env` on the server only.

## Phase 0 spike checklist

1. Choose homeserver: Beeper HS vs own Synapse (`compose.synapse.yml` optional).
2. Prove one inbound message per network into the Matrix user FluffyChat uses.
3. Record whether FluffyChat can log into Beeper HS with standard credentials.

## Files

| File | Purpose |
|------|---------|
| `compose.vps.yml` | Bridge services (profile `bridges`) |
| `compose.synapse.yml` | Optional minimal Synapse + Postgres (profile `synapse`) |
| `compose.lightsail.yml` | Caddy **:80/:443** on single VM (no ALB) — use with `caddy/Caddyfile.lightsail` |
| `compose.prod.yml` | EC2 behind **ALB** only — Caddy :8080 |
| `.env.example` | Placeholder variables — copy to `.env` on host |
| `images.env.example` | Pin image tags — copy to `images.env` on host; source before compose |
| `bootstrap-lightsail.sh` | First boot on Lightsail / single-VM (dnf or apt) |
| `bootstrap-ec2.sh` | First boot on EC2 after CloudFormation |
| `flip2-register/` | Browser-safe registration broker (shared secret server-side only) |

## Browser registration broker (`flip2-register`)

Chrome onboarding on [flip2burn.online](https://flip2burn.online) must **not** ship `SYNAPSE_REGISTRATION_SHARED_SECRET` to the browser. The wizard calls:

- `GET https://<bridge-host>/_flip2/health`
- `POST https://<bridge-host>/_flip2/v1/register` with `{ "username", "password?" }`

Caddy (`Caddyfile.lightsail`) strips the `/_flip2` prefix and proxies to `flip2-register:8091`. The broker calls Synapse admin register on the **Docker network** (`http://synapse:8008`) and returns the public homeserver URL to the client.

Required on the host (in `.env`, same value as in Synapse `homeserver.yaml`):

- `SYNAPSE_REGISTRATION_SHARED_SECRET`
- `SYNAPSE_SERVER_NAME` / `SYNAPSE_HOMESERVER_URL` (public URL in API responses)

`compose.lightsail.yml` adds the `flip2-register` service when using profile `synapse`. Matrix `/_matrix/client/*` needs CORS from `https://flip2burn.online` for password login and FluffyChat Hydrate in the wizard (handled in the Lightsail Caddyfile).

Smoke after deploy:

```sh
curl -sS "https://bridge.flip2burn.online/_flip2/health"
curl -sS -X POST "https://bridge.flip2burn.online/_flip2/v1/register" \
  -H 'Content-Type: application/json' \
  -d '{"username":"smoketest","password":"change-me-please"}'
```

## Lightsail (tier 2, recommended cost)

See `docs/BRIDGE-LIGHTSAIL.md`. After extract + `.env`:

```sh
sudo bash bootstrap-lightsail.sh
```

Compose: `compose.synapse.yml` + `compose.vps.yml` + `compose.lightsail.yml`.

## Usage (tier 2, generic)

```sh
cp .env.example .env
# Edit: SYNAPSE_SERVER_NAME, secrets, bridge registration tokens
docker compose -f compose.vps.yml --profile bridges up -d
```

With local Synapse:

```sh
docker compose -f compose.synapse.yml -f compose.vps.yml --profile synapse --profile bridges up -d
```

Upstream docs:

- [mautrix-whatsapp](https://github.com/mautrix/whatsapp)
- [mautrix-signal](https://github.com/mautrix/signal)
- [mautrix-gvoice](https://github.com/mautrix/gvoice)

User-facing flow: `docs/BRIDGES-FLIP2.md`, `docs/BRIDGE-HOSTING.md`.
