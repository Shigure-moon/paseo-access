# NetBird server releases

This directory owns the reproducible ECS runtime for the NetBird companion. The release boundary is
strict:

- build custom images and pull third-party images on the local Windows machine
- pin every Compose image by digest
- package image archives, runtime configuration, scripts, checksums, and a manifest locally
- upload one validated archive to ECS
- run only `docker load`, Compose, Nginx validation, and health checks on ECS
- keep secret-bearing NetBird files under `/opt/veic/netbird/shared`, outside releases

The release does not include Cloudflared configuration. The tunnel is remotely managed. Its public
hostname routes remain a Cloudflare control-plane responsibility.

Server-side verification is not the client acceptance test. Before enrolling a desktop peer, run
the Management API, gRPC, Signal, Relay, and TLS probes from the Windows network that will use it.
An ECS loopback probe cannot detect an upstream provider blocking a direct public hostname.

## Endpoints

| Endpoint            | Purpose                              | Path to ECS                                |
| ------------------- | ------------------------------------ | ------------------------------------------ |
| `netbird.veic.tech` | Dashboard and browser authentication | Cloudflare tunnel to `127.0.0.1:18081`     |
| `nb-mgmt.veic.tech` | Management, Signal, Relay, and API   | DNS direct to host Nginx on `443`          |
| UDP `3478`          | STUN                                 | DNS direct to the NetBird server container |

Do not merge the two HTTPS endpoints without revalidating gRPC, long-lived Signal connections, and
the desktop client enrollment path.

## Build a release locally

Docker Desktop must be using Linux containers. The package script pulls the three locked images,
saves them as Linux `amd64` archives, downloads the pinned official Docker Compose CLI, creates
checksums, and emits a `.tar.gz` release under the repository's ignored `artifacts/` directory.

```powershell
.\ops\netbird-server\scripts\package.ps1
```

No secrets are read while packaging.

If GitHub is temporarily unavailable, reuse a previously packaged Compose binary only by passing it
explicitly. The package script still verifies the pinned SHA-256 before including it:

```powershell
.\ops\netbird-server\scripts\package.ps1 `
  -ComposeBinary .\artifacts\netbird-server\<release>\tools\docker-compose
```

## Publish from the local machine

The publisher verifies the local sidecar checksum, checks every archive member, uploads through
SSH, extracts the release, and invokes its deploy script. It reads ECS connection values from the
given dotenv file and never prints them.

```powershell
python .\ops\netbird-server\scripts\publish.py `
  --artifact .\artifacts\netbird-server\<release>.tar.gz `
  --env-file E:\ECS_Servers\.env `
  --require-empty-state
```

Use `--require-empty-state` for the first post-reset release only. Later releases must accept enrolled
peers and omit the flag.

The first managed deployment moves the existing `config.yaml` and `dashboard.env` into the shared
directory with mode `0600`. Later releases reuse those files. The uploaded outer archive is removed
from ECS after a successful deployment; the extracted release remains available for rollback.

## Verify and roll back

The deploy script checks all public routes before reporting success. You can rerun it on ECS:

```sh
sh /opt/veic/netbird/current/scripts/verify.sh
```

Roll back to an extracted release ID:

```sh
sh /opt/veic/netbird/current/scripts/rollback.sh <release-id>
```

The local recovery archive under `E:\ECS_Servers\backups` is the disaster-recovery source. Do not
copy it back to ECS unless a restore is required.

See [BASELINE.md](BASELINE.md) for the current deployment record and unresolved external gates.
