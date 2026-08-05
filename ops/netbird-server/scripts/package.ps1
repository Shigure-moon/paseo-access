[CmdletBinding()]
param(
    [string]$ReleaseId = (Get-Date).ToUniversalTime().ToString("yyyyMMddTHHmmssZ"),
    [string]$OutputRoot,
    [string]$ComposeBinary,
    [switch]$SkipPull
)

$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

$opsRoot = Split-Path -Parent $PSScriptRoot
$repoRoot = Split-Path -Parent (Split-Path -Parent $opsRoot)
if (-not $OutputRoot) {
    $OutputRoot = Join-Path $repoRoot "artifacts\netbird-server"
}

if ($ReleaseId -notmatch '^[A-Za-z0-9._-]+$') {
    throw "ReleaseId contains unsupported characters"
}

$releaseDir = Join-Path $OutputRoot $ReleaseId
$archivePath = Join-Path $OutputRoot "$ReleaseId.tar.gz"
if ((Test-Path $releaseDir) -or (Test-Path $archivePath)) {
    throw "Release output already exists: $ReleaseId"
}

$dockerOs = docker version --format '{{.Server.Os}}'
if ($LASTEXITCODE -ne 0 -or $dockerOs.Trim() -ne "linux") {
    throw "Docker Desktop must be running Linux containers"
}

$images = @(
    [ordered]@{
        Name = "netbird-server"
        Ref = "netbirdio/netbird-server@sha256:ec97e2fcdf9666af849c293eeaaf0f4ff742f4f6e886d8873f129de8f4f6b7ef"
    },
    [ordered]@{
        Name = "netbird-dashboard"
        Ref = "netbirdio/dashboard@sha256:558d95770a4a8c50712a6b6efbd1280cab2090b2e7e777911ba3b018604aefce"
    },
    [ordered]@{
        Name = "nginx"
        Ref = "nginx@sha256:65645c7bb6a0661892a8b03b89d0743208a18dd2f3f17a54ef4b76fb8e2f2a10"
    }
)
$composeVersion = "v5.4.0"
$composeSha256 = "837fd1d35bf6a494f41b5b5988269a7be79de337cf1a1a6ff0e45ab51bb4e9be"
$composeUri = "https://github.com/docker/compose/releases/download/$composeVersion/docker-compose-linux-x86_64"

New-Item -ItemType Directory -Path $releaseDir | Out-Null
New-Item -ItemType Directory -Path (Join-Path $releaseDir "images") | Out-Null
Copy-Item -Path (Join-Path $opsRoot "release\*") -Destination $releaseDir -Recurse

$composePath = Join-Path $releaseDir "tools\docker-compose"
New-Item -ItemType Directory -Path (Split-Path -Parent $composePath) | Out-Null
if ($ComposeBinary) {
    $composeSource = Get-Item -LiteralPath $ComposeBinary -ErrorAction Stop
    if ($composeSource.PSIsContainer) {
        throw "ComposeBinary must be a file"
    }
    Copy-Item -LiteralPath $composeSource.FullName -Destination $composePath
}
else {
    Invoke-WebRequest -Uri $composeUri -OutFile $composePath -Headers @{ "User-Agent" = "paseo-access-release" }
}
$actualComposeSha256 = (Get-FileHash -Algorithm SHA256 -LiteralPath $composePath).Hash.ToLowerInvariant()
if ($actualComposeSha256 -ne $composeSha256) {
    throw "Docker Compose checksum mismatch"
}

$manifestImages = @()
foreach ($image in $images) {
    if (-not $SkipPull) {
        docker pull --platform linux/amd64 $image.Ref
        if ($LASTEXITCODE -ne 0) {
            throw "Failed to pull $($image.Ref)"
        }
    }

    $imageId = docker image inspect --format '{{.Id}}' $image.Ref
    if ($LASTEXITCODE -ne 0) {
        throw "Pinned image is unavailable locally: $($image.Ref)"
    }

    $imageArchive = Join-Path $releaseDir "images\$($image.Name).tar"
    docker save --output $imageArchive $image.Ref
    if ($LASTEXITCODE -ne 0) {
        throw "Failed to export $($image.Ref)"
    }

    $manifestImages += [ordered]@{
        name = $image.Name
        reference = $image.Ref
        imageId = $imageId.Trim()
        archive = "images/$($image.Name).tar"
    }
}

$releaseManifest = [ordered]@{
    releaseId = $ReleaseId
    createdAt = (Get-Date).ToUniversalTime().ToString("o")
    platform = "linux/amd64"
    composeProject = "veic_netbird_staging"
    dockerCompose = [ordered]@{
        version = $composeVersion
        sha256 = $composeSha256
    }
    images = $manifestImages
}
$releaseManifest | ConvertTo-Json -Depth 6 | Set-Content -Encoding utf8NoBOM (Join-Path $releaseDir "release.json")

$checksumLines = Get-ChildItem -Path $releaseDir -Recurse -File |
    Where-Object { $_.Name -ne "MANIFEST.sha256" } |
    Sort-Object FullName |
    ForEach-Object {
        $relative = [IO.Path]::GetRelativePath($releaseDir, $_.FullName).Replace('\', '/')
        $hash = (Get-FileHash -Algorithm SHA256 -LiteralPath $_.FullName).Hash.ToLowerInvariant()
        "$hash  $relative"
    }
[IO.File]::WriteAllLines((Join-Path $releaseDir "MANIFEST.sha256"), $checksumLines)

tar -czf $archivePath -C $OutputRoot $ReleaseId
if ($LASTEXITCODE -ne 0) {
    throw "Failed to create release archive"
}

$archiveHash = (Get-FileHash -Algorithm SHA256 -LiteralPath $archivePath).Hash.ToLowerInvariant()
[IO.File]::WriteAllText("$archivePath.sha256", "$archiveHash  $ReleaseId.tar.gz`n")

Write-Host "Release: $archivePath"
Write-Host "SHA-256: $archiveHash"
