# Server baseline: 2026-08-04

## Recovery source

The cleanup backup exists only on the local Windows machine:

```text
E:\ECS_Servers\backups\paseo-netbird-cleanup\20260804T072510Z\paseo-server-retirement-20260804T072510Z.tar.gz
SHA-256 7d53257ca7c968aadf63a4f34c4fb7355bd711ebb70473182e05f34a1854699d
```

The archive manifest and required database, volume, configuration, and inventory entries were
checked before cleanup. No recovery archive remains on ECS.

## Active release

```text
Release  20260804T093900Z
Artifact E:\workspace_agent_runtime\paseo-access\artifacts\netbird-server\20260804T093900Z.tar.gz
SHA-256 6bb775e84d0daed46c09502b8ae9efb844cedb881e04cc4657bc453c6857bd5d
```

`/opt/veic/netbird/current` points to this release. ECS loaded all images from the uploaded archive;
it did not build or pull them.

| Container           | Pinned image digest                                                |
| ------------------- | ------------------------------------------------------------------ |
| `netbird-server`    | `ec97e2fcdf9666af849c293eeaaf0f4ff742f4f6e886d8873f129de8f4f6b7ef` |
| `netbird-dashboard` | `558d95770a4a8c50712a6b6efbd1280cab2090b2e7e777911ba3b018604aefce` |
| `netbird-nginx`     | `65645c7bb6a0661892a8b03b89d0743208a18dd2f3f17a54ef4b76fb8e2f2a10` |

The release also installed the checksum-pinned Docker Compose v5.4.0 CLI. The incompatible
`docker-compose` v1 package was removed.

Secret-bearing files are root-owned with mode `0600` under `/opt/veic/netbird/shared`. The shared
directory is mode `0700`. The NetBird SQLite volume remains
`veic_netbird_staging_netbird_data`.

## Reset state

The authenticated API check after deployment reported:

| Object             | Count |
| ------------------ | ----: |
| Peers              |     0 |
| Setup keys         |     0 |
| Policies           |     0 |
| Networks           |     0 |
| Custom groups      |     0 |
| System `All` group |     1 |

The active release passed ECS-origin checks for the Dashboard API, Management API, HTTP/2 ALPN,
Management gRPC, Signal gRPC, Proxy gRPC, Relay upgrade route, Nginx configuration, container names,
and image digests.

## Windows client acceptance

An installed NetBird 0.74.7 Windows client completed a temporary one-off registration through the
public network. It reported:

```text
Management: Connected to https://nb-mgmt.veic.tech:443
Signal: Connected to https://nb-mgmt.veic.tech:443
Relay: rels://nb-mgmt.veic.tech:443 Available via ws
```

The client received an overlay address. No Policy, Network, Route, DNS, or other Peer existed during
the test. It was deregistered afterward, and the temporary setup key and peer were deleted. The API
then reported zero peers, setup keys, policies, networks, and custom groups again.

Do not use a generic HTTPS GET as the acceptance test for this endpoint. Windows curl and Python
HTTP clients reset when requesting `https://nb-mgmt.veic.tech/api/instance`, while the real NetBird
Go client completes Management gRPC, Signal, and Relay connections over the same host and port.

## Remaining external cleanup

`api.veic.tech` remains in the remotely managed Cloudflare Tunnel and points to the removed
`127.0.0.1:18080` service, so it returns `502` and generates Cloudflared errors. Removing that public
hostname requires Cloudflare dashboard access or a scoped API token. No corresponding credential is
stored on ECS or in the local deployment environment. This stale route does not affect NetBird.
