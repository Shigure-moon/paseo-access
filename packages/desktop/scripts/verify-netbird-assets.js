const childProcess = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const NETBIRD_VERSION = "0.74.7";
const NETBIRD_ASSETS = [
  {
    fileName: "netbird.exe",
    sha256: "F5A844F46F89B9B00F8AA3D6A9BB849D8218BA9DD67F6703B80076779A791D96",
  },
  {
    fileName: "netbird_installer_0.74.7_windows_amd64.msi",
    sha256: "1BE9CE80767A728A8682BC3C114256B224B8D6657400AC031E458A05B5E5942D",
  },
];
const DEFAULT_ASSETS_DIRECTORY = path.resolve(__dirname, "../assets/netbird");

function sha256File(filePath) {
  const hash = crypto.createHash("sha256");
  const file = fs.readFileSync(filePath);
  hash.update(file);
  return hash.digest("hex").toUpperCase();
}

function assertAsset(assetDirectory, asset) {
  const filePath = path.join(assetDirectory, asset.fileName);
  if (!fs.existsSync(filePath)) {
    throw new Error(`NetBird asset is missing: ${filePath}`);
  }

  const actualHash = sha256File(filePath);
  if (actualHash !== asset.sha256) {
    throw new Error(
      `NetBird asset checksum mismatch for ${asset.fileName}: expected ${asset.sha256}, got ${actualHash}`,
    );
  }
  return filePath;
}

function assertCliVersion(cliPath) {
  let output;
  try {
    output = childProcess.execFileSync(cliPath, ["version"], {
      encoding: "utf8",
      timeout: 5_000,
      windowsHide: true,
    });
  } catch (error) {
    const details = error instanceof Error ? error.message : String(error);
    throw new Error(`Unable to read bundled NetBird version: ${details}`, { cause: error });
  }

  const version = output.trim();
  if (version !== NETBIRD_VERSION) {
    throw new Error(
      `Bundled NetBird version mismatch: expected ${NETBIRD_VERSION}, got ${version || "<empty>"}`,
    );
  }
}

function verifyNetBirdAssets({
  assetsDirectory = DEFAULT_ASSETS_DIRECTORY,
  verifyVersion = process.platform === "win32",
} = {}) {
  const resolvedAssetsDirectory = path.resolve(assetsDirectory);
  const files = NETBIRD_ASSETS.map((asset) => ({
    ...asset,
    path: assertAsset(resolvedAssetsDirectory, asset),
  }));

  const cliPath = files.find((asset) => asset.fileName === "netbird.exe").path;
  if (verifyVersion) {
    assertCliVersion(cliPath);
  }

  return {
    directory: resolvedAssetsDirectory,
    version: NETBIRD_VERSION,
    files,
  };
}

if (require.main === module) {
  const result = verifyNetBirdAssets();
  console.log(`Verified NetBird ${result.version} assets in ${result.directory}`);
}

module.exports = {
  NETBIRD_ASSETS,
  NETBIRD_VERSION,
  verifyNetBirdAssets,
};
