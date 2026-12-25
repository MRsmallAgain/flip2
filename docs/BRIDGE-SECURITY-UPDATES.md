# Bridge stack — security patching & ops

Applies to **tier 2 VPS** (`bridge.flip2burn.online` / homelab) when the Matrix bridge stack is running. As of **2026-12-02** the CloudFormation stack **`flip2burn-bridge`** was deleted for cost; **`flip2burn-site`** (wizard on S3/CloudFront) remains up.

## When the bridge is down

- **No Matrix HS** at `bridge.flip2burn.online` until you redeploy — see [BRIDGE-FLIP2BURN-ONLINE.md](BRIDGE-FLIP2BURN-ONLINE.md).
- Companion **FluffyChat emit** still works against any reachable Synapse; registration shared secret must exist on that host (`SYNAPSE_REGISTRATION_SHARED_SECRET` in host `.env` / SSM).
- Pin and rotate procedures below apply **on next bring-up**, not automatically while EC2 is gone.

## Image pins (do not use bare `:latest` in production)

| Artifact | Role |
|----------|------|
| `pipeline/bridge-kit/images.env.example` | Suggested image tags — copy to `images.env` on host |
| `compose.*.yml` | `${VAR:-default}` — defaults allow dev pull; production should **source `images.env`** |

On the host before `docker compose up`:

```sh
cd /opt/flip2-bridge
set -a && source .env && source images.env && set +a
docker compose -f compose.synapse.yml -f compose.vps.yml -f compose.prod.yml \
  --profile synapse --profile bridges pull
docker compose -f compose.synapse.yml -f compose.vps.yml -f compose.prod.yml \
  --profile synapse --profile bridges up -d
```

**Verify tags** against upstream release notes before pinning (set explicit versions in `images.env` on the host; example file uses Postgres/Caddy pins and mautrix defaults).

## Credential rotation (secrets, not container CVEs)

```sh
flip2 bridges rotate-creds          # writes pipeline/bridge-kit/.env locally
FLIP2_BRIDGE_ROTATE_FORCE=1 flip2 bridges rotate-creds   # overwrite
flip2 bridges push-ssm              # when live — sync to SSM (see scripts/push-env-ssm.sh)
```

On VPS after rotate: patch homeserver volume, restart Postgres + Synapse, re-register admin only with break-glass (`FLIP2_BRIDGE_BREAK_GLASS=1`). **End-user** accounts use shared-secret registration in Companion — not admin API.

## Host & perimeter

| Control | Reference |
|---------|-----------|
| TLS at ALB | ACM on `bridge.flip2burn.online` |
| SSH off | SSM Session Manager only |
| Federation | Off in `synapse/homeserver.yaml.example` until you enable |
| Registration | Disabled in Synapse; users via shared secret |
| EBS orphan volumes | After stack delete, delete unattached ~80 GB gp3 if any |

## Companion & wizard (desktop)

- Production dep **`unzipper`**: `npm audit --omit=dev` — keep at **0** vulns before release pack.
- **Dev** `electron` / `electron-builder`: audit may report `tar`/`node-gyp` chain — fix on intentional Electron bump (test `pack:linux` / Windows CI), not with `npm audit fix --force` blindly.
- After bridge-kit or Companion preload changes: **restart Flip 2 Companion**.

## flip2burn.online (static site)

- S3 + CloudFront — no bridge containers. Security: IAM, bucket policy, ACM cert renewal (automatic), periodic review of deploy credentials (`aws login` per project practice).
- Wizard deploy: follow release workflow; site stack **`flip2burn-site`** `CREATE_COMPLETE`.

## Pick up Matrix + FluffyChat Hydrate (user flow)

1. **Repo:** `git pull origin master` — emit IPC on master (`bridgeFluffychatExportSessionDump`, `bridgeFluffychatPushSessionDumpPhone`).
2. **HS live:** Redeploy bridge stack OR point FluffyChat at another Synapse.
3. **PC:** Companion → Unified messaging → Create account / Show last saved → **Push FluffyChat login bundle to phone**.
4. **Flip:** FluffyChat logged out → **Hydrate** → Download → `.json`.

## Related

- [BRIDGE-HOSTING.md](BRIDGE-HOSTING.md)
- [BRIDGE-FLIP2BURN-ONLINE.md](BRIDGE-FLIP2BURN-ONLINE.md)
- [COMPANION-ONBOARDING.md](COMPANION-ONBOARDING.md)
- `pipeline/bridge-kit/README.md`
