#!/usr/bin/env python3
from __future__ import annotations

import argparse
import hashlib
import os
from pathlib import Path, PurePosixPath
import shlex
import tarfile

import paramiko
from dotenv import dotenv_values


REMOTE_ROOT = PurePosixPath("/opt/veic/netbird")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Publish a local NetBird release to ECS")
    parser.add_argument("--artifact", required=True, type=Path)
    parser.add_argument(
        "--env-file",
        type=Path,
        default=Path(os.environ.get("ECS_ENV_FILE", r"E:\ECS_Servers\.env")),
    )
    parser.add_argument(
        "--require-empty-state",
        action="store_true",
        help="fail unless resettable NetBird business objects are empty",
    )
    return parser.parse_args()


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def validate_artifact(path: Path) -> str:
    if not path.is_file() or not path.name.endswith(".tar.gz"):
        raise ValueError("artifact must be an existing .tar.gz file")

    sidecar = Path(f"{path}.sha256")
    if not sidecar.is_file():
        raise ValueError(f"missing checksum sidecar: {sidecar}")
    expected = sidecar.read_text(encoding="utf-8").split()[0].lower()
    actual = sha256(path)
    if actual != expected:
        raise ValueError("artifact checksum does not match its sidecar")

    with tarfile.open(path, "r:gz") as archive:
        roots: set[str] = set()
        for member in archive.getmembers():
            member_path = PurePosixPath(member.name)
            if member_path.is_absolute() or ".." in member_path.parts:
                raise ValueError(f"unsafe archive member: {member.name}")
            if member_path.parts:
                roots.add(member_path.parts[0])
        if len(roots) != 1:
            raise ValueError("artifact must contain one release root")
        release_id = next(iter(roots))
        required = {
            f"{release_id}/MANIFEST.sha256",
            f"{release_id}/docker-compose.yml",
            f"{release_id}/scripts/deploy.sh",
            f"{release_id}/scripts/verify.sh",
        }
        names = {member.name.rstrip("/") for member in archive.getmembers()}
        missing = required - names
        if missing:
            raise ValueError(f"artifact is missing required files: {sorted(missing)}")
    return release_id


def require_config(env_file: Path) -> dict[str, str]:
    values = dotenv_values(env_file)
    required = ("ECS_HOST", "ECS_USER", "ECS_PORT", "ECS_PASSWORD")
    missing = [name for name in required if not values.get(name)]
    if missing:
        raise ValueError(f"missing ECS settings: {', '.join(missing)}")
    return {name: str(values[name]) for name in required}


def run_remote(client: paramiko.SSHClient, command: str) -> None:
    _, stdout, stderr = client.exec_command(command, timeout=900)
    while not stdout.channel.exit_status_ready():
        if stdout.channel.recv_ready():
            print(stdout.channel.recv(65536).decode("utf-8", errors="replace"), end="")
        if stdout.channel.recv_stderr_ready():
            print(
                stdout.channel.recv_stderr(65536).decode("utf-8", errors="replace"),
                end="",
            )
    print(stdout.read().decode("utf-8", errors="replace"), end="")
    print(stderr.read().decode("utf-8", errors="replace"), end="")
    status = stdout.channel.recv_exit_status()
    if status != 0:
        raise RuntimeError(f"remote deployment exited with status {status}")


def main() -> None:
    args = parse_args()
    artifact = args.artifact.resolve()
    release_id = validate_artifact(artifact)
    config = require_config(args.env_file.resolve())

    client = paramiko.SSHClient()
    client.load_system_host_keys()
    client.set_missing_host_key_policy(paramiko.RejectPolicy())
    client.connect(
        config["ECS_HOST"],
        port=int(config["ECS_PORT"]),
        username=config["ECS_USER"],
        password=config["ECS_PASSWORD"],
        look_for_keys=False,
        allow_agent=False,
        timeout=20,
    )

    remote_archive = REMOTE_ROOT / "incoming" / artifact.name
    remote_partial = PurePosixPath(f"{remote_archive}.part")
    release_dir = REMOTE_ROOT / "releases" / release_id
    quoted_archive = shlex.quote(str(remote_archive))
    quoted_release = shlex.quote(str(release_dir))

    try:
        run_remote(
            client,
            f"mkdir -p {shlex.quote(str(REMOTE_ROOT / 'incoming'))} "
            f"{shlex.quote(str(REMOTE_ROOT / 'releases'))}",
        )
        sftp = client.open_sftp()
        try:
            sftp.put(str(artifact), str(remote_partial), confirm=True)
            sftp.rename(str(remote_partial), str(remote_archive))
        finally:
            sftp.close()

        empty_state_prefix = "REQUIRE_EMPTY_NETBIRD_STATE=1 " if args.require_empty_state else ""
        command = (
            "set -eu; "
            f"test \"$(sha256sum {quoted_archive} | awk '{{print $1}}')\" = "
            f"{shlex.quote(sha256(artifact))}; "
            f"test ! -e {quoted_release}; "
            f"tar -xzf {quoted_archive} -C {shlex.quote(str(REMOTE_ROOT / 'releases'))}; "
            f"chmod 750 {quoted_release}/scripts/*.sh; "
            f"{empty_state_prefix}sh {quoted_release}/scripts/deploy.sh; "
            f"rm -f {quoted_archive}"
        )
        run_remote(client, command)
    finally:
        client.close()

    print(f"Published NetBird release {release_id}")


if __name__ == "__main__":
    main()
