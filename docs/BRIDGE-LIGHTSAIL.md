# Matrix bridge on AWS Lightsail

Run **Synapse + mautrix bridges** on a single Lightsail instance — same `pipeline/bridge-kit` as VPS/EC2, **without** CloudFormation ALB (~$16/mo saved). Caddy on the VM terminates **Let's Encrypt** on ports **80** and **443**.

## When to use this

| Path | Best for |
|------|-----------|
| **Lightsail (this doc)** | Fixed ~$24/mo (4 GB), simple ops, `bridge.flip2burn.online` → static IP |
| [BRIDGE-FLIP2BURN-ONLINE.md](BRIDGE-FLIP2BURN-ONLINE.md) | ALB + Spot/on-demand EC2, SSM secrets, multi-AZ ALB |

## Prerequisites

- AWS account, Lightsail enabled
- Route 53 (or DNS) for your hostname — e.g. `bridge.flip2burn.online`
- On your PC: `flip2` repo, `flip2 bridges rotate-creds` for `.env` secrets (never commit)

## 1. Create the instance

1. Lightsail → **Create instance**
2. **Platform:** Linux/Unix
3. **Blueprint:** Amazon Linux 2023 or Ubuntu 22.04
4. **Plan:** **$24/mo** — 4 GB RAM, 2 vCPU (recommended for Synapse + Postgres + 3 mautrix)
5. **Name:** e.g. `flip2-matrix-bridge`
6. Create instance → attach a **Static IP** (same region)
7. **Networking → Firewall:** allow **HTTP 80**, **HTTPS 443**, **SSH 22** (restrict SSH to your IP if you can)

## 2. DNS

Create an **A** record:

| Name | Type | Value |
|------|------|--------|
| `bridge` (or FQDN) | A | Lightsail **static IP** |

Propagation: a few minutes. Caddy will not get a certificate until DNS points here.

## 3. Pack and copy the bridge kit (from your PC)

```bash
cd ~/.local/share/flip2   # or your clone
flip2 bridges pack
# dist/flip2-bridge-kit-*.tar.gz

scp dist/flip2-bridge-kit-*.tar.gz ubuntu@<STATIC_IP>:/tmp/
# or Lightsail browser SSH + upload
```

On the instance:

```bash
sudo mkdir -p /opt/flip2-bridge
sudo tar -xzf /tmp/flip2-bridge-kit-*.tar.gz -C /opt/flip2-bridge --strip-components=1
```

## 4. Secrets (`.env` on the server)

On your **PC**:

```bash
SYNAPSE_SERVER_NAME=bridge.flip2burn.online flip2 bridges rotate-creds
# writes pipeline/bridge-kit/.env
```

Copy to the server (scp or paste into `nano`):

```bash
sudo install -m 600 .env /opt/flip2-bridge/.env
```

Required in `.env`:

- `SYNAPSE_SERVER_NAME=bridge.flip2burn.online`
- `SYNAPSE_REGISTRATION_SHARED_SECRET` — for Companion **Create Matrix account**
- `POSTGRES_PASSWORD`

Optional: `cp images.env.example images.env` and pin tags ([BRIDGE-SECURITY-UPDATES.md](BRIDGE-SECURITY-UPDATES.md)).

## 5. Bootstrap (one command)

```bash
cd /opt/flip2-bridge
sudo bash bootstrap-lightsail.sh
```

This installs Docker + Compose, **2 GiB swap**, generates Synapse config if missing, patches homeserver volume, and starts:

```text
docker compose -f compose.synapse.yml -f compose.vps.yml -f compose.lightsail.yml \
  --profile synapse --profile bridges up -d
```

First HTTPS request may take ~60s while Caddy obtains a certificate.

## 6. Verify

```bash
curl -sS https://bridge.flip2burn.online/_matrix/client/versions
```

FluffyChat homeserver URL: `https://bridge.flip2burn.online`

## 7. Wizard onboarding (Chrome or Companion)

**Chrome** ([flip2burn.online](https://flip2burn.online) → **Bridged chat**): no Companion required for account creation if `flip2-register` is running (see `pipeline/bridge-kit/README.md`). The wizard calls `POST /_flip2/v1/register`; credentials are stored in this browser’s localStorage until you export a backup.

1. **Get ready** (WebUSB) or use **Flip 2 Companion** — needed to install FluffyChat and push Hydrate/session files.
2. **Bridged chat** tab → install FluffyChat → **Create chat account** → step 3 **Put sign-in file on phone** (Hydrate JSON via WebUSB or Companion).
3. Pair bridges: FluffyChat DM to `@whatsappbot`, `@signalbot`, `@gvoicebot` (after `scripts/register-bridges.sh` on the host).

**Companion-only extras:** paste fields on the phone clipboard, WhatsApp QR projector, native file picker for backups.

After updating Caddy or `flip2-register`, rebuild and recreate:

```bash
cd /opt/flip2-bridge
docker compose -f compose.synapse.yml -f compose.vps.yml -f compose.lightsail.yml \
  --profile synapse build flip2-register
docker compose -f compose.synapse.yml -f compose.vps.yml -f compose.lightsail.yml \
  --profile synapse up -d
docker compose exec caddy caddy reload --config /etc/caddy/Caddyfile
```

Register mautrix bridges: `scripts/register-bridges.sh` on the host after Synapse is healthy.

## Compose overlays (reference)

| Overlay | Use |
|---------|-----|
| `compose.synapse.yml` | Postgres + Synapse |
| `compose.vps.yml` | mautrix WA / Signal / GV |
| `compose.lightsail.yml` | Caddy **:80/:443**, `Caddyfile.lightsail` |
| `compose.prod.yml` | EC2 behind **ALB** only — **not** used on Lightsail |

## Backup

Enable **Lightsail snapshots** on the instance, or back up Docker volumes:

- `flip2-bridge_synapse-postgres-data`
- `flip2-bridge_synapse-data`
- mautrix `*-data` volumes

Before image upgrades: snapshot + `docker compose … pull` + `up -d` ([BRIDGE-SECURITY-UPDATES.md](BRIDGE-SECURITY-UPDATES.md)).

## Troubleshooting

| Symptom | Check |
|---------|--------|
| Certificate errors | DNS A → static IP; ports 80/443 open; `docker compose logs caddy` |
| 502 from Caddy | `docker compose logs synapse`; Postgres healthy |
| Companion registration fails | `SYNAPSE_REGISTRATION_SHARED_SECRET` matches Synapse homeserver.yaml in volume |
| Out of memory | Use 4 GB plan + swap; do not run all bridges on 2 GB |

## Cost (approx.)

| Item | ~USD/mo |
|------|---------|
| Lightsail 4 GB | ~24 |
| Static IP | included with attached instance |
| Route 53 hosted zone | ~0.50 (if not already used for flip2burn.online) |
| **No ALB** | saves ~16+ vs EC2 template |

## Related

- [BRIDGE-HOSTING.md](BRIDGE-HOSTING.md)
- [BRIDGE-FLIP2BURN-ONLINE.md](BRIDGE-FLIP2BURN-ONLINE.md) — EC2/ALB path
- [BRIDGE-SECURITY-UPDATES.md](BRIDGE-SECURITY-UPDATES.md)
- [COMPANION-ONBOARDING.md](COMPANION-ONBOARDING.md)
- `pipeline/bridge-kit/README.md`
