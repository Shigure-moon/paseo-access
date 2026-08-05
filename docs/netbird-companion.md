# NetBird desktop companion

Paseo Desktop owns the user experience. NetBird owns private networking. Keep the two runtimes
independent and connect them through an Electron-only adapter.

## Product boundary

The Windows installer bundles a pinned upstream NetBird client and installs its system service.
Paseo Desktop reads local NetBird status, lists peers, opens the configured NetBird Dashboard, and
turns a selected peer into a normal Paseo direct Host connection.

Once a Host is saved, the existing Paseo host runtime owns its connection and agent state. NetBird
does not become a Provider, Workspace, agent transport, or second Host registry.

Mobile Paseo remains unchanged and reaches daemons through the official Paseo relay and pairing
flow. A daemon may accept a NetBird direct connection from desktop and a relay connection from
mobile at the same time.

This project does not add an account server, TOTP, device enrollment service, custom Paseo relay,
custom NetBird management plane, or mobile NetBird client.

## Pinned Windows runtime

The first release targets Windows x64 and pins NetBird to `0.74.7`. The desktop package contains two
verified files under `resources/netbird`:

- `netbird.exe` is the fixed executable path used by the Electron adapter for `status --json`.
- `netbird_installer_0.74.7_windows_amd64.msi` installs and upgrades the upstream Windows service.

The pre-build and post-pack checks verify both SHA-256 values. On Windows they also run the bundled
CLI's `version` command and require `0.74.7`. The checksums live beside the resources in
`packages/desktop/assets/netbird/SHA256SUMS`.

The NSIS installer is per-machine because the MSI installs a Windows service. Installation and
updates require UAC approval. Every Paseo install invokes the pinned MSI, allowing the service to be
upgraded or repaired; exit codes `0` and `3010` are accepted. A reboot remains the user's decision
when Windows reports `3010`.

Uninstalling Paseo does not uninstall, log out, or revoke NetBird. NetBird may be shared by another
client on the machine. Revoke device access from the NetBird dashboard.

## Runtime shape

```text
Paseo renderer
    | typed Electron IPC
Paseo desktop main process
    | fixed argv, shell disabled
Upstream netbird.exe
    | local Windows service
Self-hosted NetBird Management / Signal / Relay

Selected peer IP:6767
    |
Existing Paseo direct Host probe and registry
```

The renderer never supplies an executable path or arbitrary command arguments. The desktop main
process owns the bundled binary path, command allowlist, timeouts, output limits, and version
compatibility.

The Dashboard URL is an explicit desktop configuration. Do not infer it from the Management URL:
the Dashboard uses browser OAuth and `nb-mgmt.veic.tech` is not an allowed callback origin.

Desktop startup runs the fixed `netbird up` command. The first connection can open browser SSO;
later launches reconnect the installed NetBird client. When NetBird reports a valid overlay address,
the Electron process binds `<NetBird IP>:6767` and forwards it to the loopback-only Paseo daemon.
No listener is created on LAN or public interfaces. NetBird policy controls which enrolled peers can
reach the proxy.

## Desktop experience

Add one quiet Network status row to the desktop sidebar footer. It opens a desktop-only list/detail
screen that follows the Settings shell.

The peer list shows NetBird reachability. It does not add peers to the Paseo Host list. Selecting a
peer opens the existing direct Host form with the peer address and port 6767 prefilled. Saving uses
the existing Host mutation and registry.

The first release supports:

- NetBird installation and Windows service registration
- local NetBird runtime and connection state
- local NetBird IP and management endpoint
- peer name, IP, operating system, and reachability
- copy IP, open the NetBird dashboard, and create a direct Host form for a selected peer

Login, service controls, policy, Group, Route, DNS, user, and setup-key administration stay in the
upstream NetBird dashboard.

## Server baseline

The ECS host provides only the upstream NetBird stack and the infrastructure it needs:

- NetBird combined server, dashboard, and container reverse proxy
- host Nginx and TLS
- Cloudflared
- Alibaba and system monitoring
- Docker and the operating-system services required by the above

Use `netbird.veic.tech` for the Dashboard and browser authentication. Keep
`nb-mgmt.veic.tech` as the direct, TLS-terminated Management, Signal, and Relay endpoint; it must
not traverse the Cloudflare HTTP tunnel. Its root route returns `404`, so it cannot serve the
Dashboard under an invalid OAuth origin. Remove the old `api.veic.tech` application proxy and let
the default virtual host reject unmatched traffic.

Treat the ECS host as a runtime target. Do not clone source repositories, compile application code,
build Docker images, or pull images there. Build custom images locally. Pull third-party images by
digest locally. Export every deployment image as an OCI/Docker archive, upload it with the compose
and configuration bundle, run `docker load`, then start the validated compose project on ECS.

Remove Alpha staging, its PostgreSQL database, Headscale, Portal Account Server, Portal Signal,
Contact Gateway, Diagnostic Gateway, their compose projects, stopped helper containers, unused
volumes, obsolete Nginx files, and rebuildable release artifacts.

Reset NetBird business state before enrolling the new clients. Delete custom policies, setup keys,
peers, and non-system groups. Preserve the account, administrator authentication, server keys, API
PAT required for the reset, and system groups.

## Server execution gate

Do not delete server state until all of these checks pass:

1. Export PostgreSQL data from each legacy database that still has a readable volume.
2. Stop NetBird briefly and archive its SQLite volume with its configuration and administrator env.
3. Archive Nginx, relevant systemd units, compose files, service configuration, and a Docker
   inventory.
4. Generate SHA-256 checksums and download the backup outside the ECS host.
5. Verify the downloaded checksum and inspect the archive manifest.

Create recovery archives under a temporary root-only directory on ECS. Download them to
`E:\ECS_Servers\backups`, verify the local checksum, then remove the temporary ECS copy before
starting cleanup. The ECS host is not the backup store.

Historical Docker image tarballs, build caches, `.xyd` directories, and source release archives are
rebuildable and stay out of the recovery archive.

## Deployment contract

Each server release is an immutable local artifact containing:

- pinned image archives or locally built image archives
- compose and environment templates
- Nginx configuration owned by the release
- SHA-256 checksums
- a release manifest with image digests and expected container names
- non-interactive deploy, verify, and rollback scripts

The deploy script validates free disk space and checksums before loading images. It never builds an
image, installs a compiler, or pulls an unpinned `latest` tag on ECS. Keep secrets in root-readable
server files outside the uploaded release directory.

After cleanup, verify:

- `https://netbird.veic.tech/api/instance` returns successfully
- Management gRPC, Signal, Relay, and dashboard routes remain available
- custom NetBird peer, setup-key, policy, and group counts are zero
- only the expected NetBird containers remain
- Nginx configuration validates and unmatched hosts return the default response
- removed ports and systemd units are absent

## Delivery phases

1. Produce and verify the server recovery archive.
2. Clean the ECS host and reset NetBird business state.
3. Import the existing Codex custom endpoint changes into this clean Paseo baseline.
4. Add the Electron NetBird adapter and typed preload contract.
5. Add the desktop Network screen and direct Host handoff.
6. Bundle and install the pinned Windows x64 NetBird runtime.
7. Verify clean install, reboot, upgrade, uninstall, direct Host access, and mobile relay regression.
8. Produce the custom Windows installer; add Authenticode signing before public distribution.
