import { execFile as execFileWithCallback, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { isIP } from "node:net";
import path from "node:path";
import { promisify } from "node:util";
import { NETBIRD_DASHBOARD_URL, NETBIRD_MANAGEMENT_URL } from "./config.js";
import type {
  NetBirdDaemonState,
  NetBirdPeer,
  NetBirdPeerConnectionState,
  NetBirdPeerConnectionType,
  NetBirdStatus,
} from "./types.js";

const execFile = promisify(execFileWithCallback);
const STATUS_ARGS = ["status", "--json"] as const;
const CONNECT_ARGS = [
  "up",
  "--management-url",
  NETBIRD_MANAGEMENT_URL,
  "--admin-url",
  NETBIRD_DASHBOARD_URL,
] as const;
const STATUS_TIMEOUT_MS = 5_000;
const STATUS_MAX_BUFFER_BYTES = 512 * 1024;

export interface NetBirdStatusCommandInput {
  command: string;
  args: readonly ["status", "--json"];
  timeoutMs: number;
  maxBufferBytes: number;
  shell: false;
  windowsHide: true;
}

export interface NetBirdConnectCommandInput {
  command: string;
  args: typeof CONNECT_ARGS;
  shell: false;
  windowsHide: true;
  detached: true;
  stdio: "ignore";
}

interface NetBirdCommandResult {
  stdout: string;
  stderr: string;
}

export interface NetBirdClient {
  getStatus(): Promise<NetBirdStatus>;
  connect(): void;
}

export interface NetBirdClientOptions {
  platform?: NodeJS.Platform;
  resourcesPath?: string;
  exists?: (path: string) => boolean;
  run?: (input: NetBirdStatusCommandInput) => Promise<NetBirdCommandResult>;
  start?: (input: NetBirdConnectCommandInput) => void;
}

interface RawNetBirdStatus {
  cliVersion?: unknown;
  daemonVersion?: unknown;
  daemonStatus?: unknown;
  management?: unknown;
  signal?: unknown;
  relays?: unknown;
  netbirdIp?: unknown;
  peers?: unknown;
}

function createUnavailableStatus(
  state: NetBirdStatus["runtime"]["state"],
  error: string | null,
): NetBirdStatus {
  return {
    runtime: {
      state,
      cliVersion: null,
      daemonVersion: null,
      error,
    },
    dashboard: {
      url: NETBIRD_DASHBOARD_URL,
    },
    daemon: {
      state: "unknown",
      ip: null,
    },
    management: {
      url: null,
      connected: false,
    },
    signal: {
      url: null,
      connected: false,
    },
    relays: {
      total: 0,
      available: 0,
    },
    peers: {
      total: 0,
      connected: 0,
      items: [],
    },
  };
}

function getRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

function getString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function getIpAddress(value: unknown): string | null {
  const candidate = getString(value);
  if (!candidate) return null;

  const [address, prefix, ...rest] = candidate.split("/");
  const version = isIP(address);
  if (version === 0 || rest.length > 0) return null;
  if (prefix === undefined) return address;

  const maxPrefix = version === 4 ? 32 : 128;
  if (!/^\d+$/.test(prefix)) return null;
  const prefixLength = Number(prefix);
  return prefixLength <= maxPrefix ? address : null;
}

function getCount(value: unknown): number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : 0;
}

function getBoolean(value: unknown): boolean {
  return value === true;
}

function normalizeDaemonState(value: unknown): NetBirdDaemonState {
  const normalized = getString(value)
    ?.toLowerCase()
    .replaceAll(/[\s_-]/g, "");
  if (normalized === "connected") return "connected";
  if (normalized === "connecting") return "connecting";
  if (normalized === "needslogin" || normalized === "loginrequired") return "needs-login";
  if (normalized === "disconnected") return "disconnected";
  return "unknown";
}

function normalizePeerConnectionState(value: unknown): NetBirdPeerConnectionState {
  const normalized = getString(value)?.toLowerCase();
  if (normalized === "connected") return "connected";
  if (normalized === "connecting") return "connecting";
  if (normalized === "idle") return "idle";
  return "unknown";
}

function normalizePeerConnectionType(value: unknown): NetBirdPeerConnectionType {
  const normalized = getString(value)?.toLowerCase();
  if (normalized === "p2p") return "p2p";
  if (normalized === "relayed") return "relayed";
  return "unknown";
}

function parsePeer(value: unknown): NetBirdPeer | null {
  const record = getRecord(value);
  if (!record) return null;
  const name = getString(record.fqdn) ?? getString(record.name) ?? getString(record.hostname);
  const ip = getIpAddress(record.netbirdIp) ?? getIpAddress(record.ip);
  if (!name && !ip) return null;
  return {
    name,
    ip,
    os: getString(record.os) ?? getString(record.operatingSystem),
    connection: normalizePeerConnectionState(record.status ?? record.connectionStatus),
    connectionType: normalizePeerConnectionType(record.connectionType),
  };
}

function parseStatus(stdout: string): NetBirdStatus {
  const parsed: unknown = JSON.parse(stdout);
  const raw = getRecord(parsed) as RawNetBirdStatus | null;
  if (!raw) {
    throw new Error("NetBird returned an invalid status response");
  }

  const management = getRecord(raw.management);
  const signal = getRecord(raw.signal);
  const relays = getRecord(raw.relays);
  const peers = getRecord(raw.peers);
  const peerDetails = Array.isArray(peers?.details) ? peers.details : [];

  return {
    runtime: {
      state: "ready",
      cliVersion: getString(raw.cliVersion),
      daemonVersion: getString(raw.daemonVersion),
      error: null,
    },
    dashboard: {
      url: NETBIRD_DASHBOARD_URL,
    },
    daemon: {
      state: normalizeDaemonState(raw.daemonStatus),
      ip: getIpAddress(raw.netbirdIp),
    },
    management: {
      url: getString(management?.url),
      connected: getBoolean(management?.connected),
    },
    signal: {
      url: getString(signal?.url),
      connected: getBoolean(signal?.connected),
    },
    relays: {
      total: getCount(relays?.total),
      available: getCount(relays?.available),
    },
    peers: {
      total: getCount(peers?.total),
      connected: getCount(peers?.connected),
      items: peerDetails.map(parsePeer).filter((peer): peer is NetBirdPeer => peer !== null),
    },
  };
}

function bundledNetBirdPath(resourcesPath: string, platform: NodeJS.Platform): string | null {
  if (platform !== "win32") return null;
  return path.win32.join(resourcesPath, "netbird", "netbird.exe");
}

async function runStatusCommand(input: NetBirdStatusCommandInput): Promise<NetBirdCommandResult> {
  const result = await execFile(input.command, [...input.args], {
    timeout: input.timeoutMs,
    maxBuffer: input.maxBufferBytes,
    shell: input.shell,
    windowsHide: input.windowsHide,
  });
  return {
    stdout: result.stdout,
    stderr: result.stderr,
  };
}

function startConnectionCommand(input: NetBirdConnectCommandInput): void {
  const child = spawn(input.command, [...input.args], {
    detached: input.detached,
    shell: input.shell,
    stdio: input.stdio,
    windowsHide: input.windowsHide,
  });
  child.unref();
}

export function createNetBirdClient(options: NetBirdClientOptions = {}): NetBirdClient {
  const platform = options.platform ?? process.platform;
  const resourcesPath = options.resourcesPath ?? process.resourcesPath;
  const exists = options.exists ?? existsSync;
  const run = options.run ?? runStatusCommand;
  const start = options.start ?? startConnectionCommand;
  const binaryPath = bundledNetBirdPath(resourcesPath, platform);

  return {
    async getStatus(): Promise<NetBirdStatus> {
      if (!binaryPath) {
        return createUnavailableStatus(
          "unsupported",
          "NetBird companion is available on Windows only.",
        );
      }
      if (!exists(binaryPath)) {
        return createUnavailableStatus(
          "not-installed",
          "Bundled NetBird runtime is not installed.",
        );
      }

      try {
        const result = await run({
          command: binaryPath,
          args: STATUS_ARGS,
          timeoutMs: STATUS_TIMEOUT_MS,
          maxBufferBytes: STATUS_MAX_BUFFER_BYTES,
          shell: false,
          windowsHide: true,
        });
        return parseStatus(result.stdout);
      } catch {
        return createUnavailableStatus("error", "Unable to read NetBird status.");
      }
    },

    connect(): void {
      if (!binaryPath) {
        throw new Error("NetBird companion is available on Windows only.");
      }
      if (!exists(binaryPath)) {
        throw new Error("Bundled NetBird runtime is not installed.");
      }

      start({
        command: binaryPath,
        args: CONNECT_ARGS,
        shell: false,
        windowsHide: true,
        detached: true,
        stdio: "ignore",
      });
    },
  };
}
