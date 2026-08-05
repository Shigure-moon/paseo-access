export type NetBirdRuntimeState = "ready" | "not-installed" | "unsupported" | "error";

export type NetBirdDaemonState =
  | "connected"
  | "connecting"
  | "needs-login"
  | "disconnected"
  | "unknown";

export type NetBirdPeerConnectionState = "connected" | "connecting" | "idle" | "unknown";

export type NetBirdPeerConnectionType = "p2p" | "relayed" | "unknown";

export interface NetBirdPeer {
  name: string | null;
  ip: string | null;
  os: string | null;
  connection: NetBirdPeerConnectionState;
  connectionType: NetBirdPeerConnectionType;
}

export interface NetBirdStatus {
  runtime: {
    state: NetBirdRuntimeState;
    cliVersion: string | null;
    daemonVersion: string | null;
    error: string | null;
  };
  dashboard: {
    url: string;
  };
  daemon: {
    state: NetBirdDaemonState;
    ip: string | null;
  };
  management: {
    url: string | null;
    connected: boolean;
  };
  signal: {
    url: string | null;
    connected: boolean;
  };
  relays: {
    total: number;
    available: number;
  };
  peers: {
    total: number;
    connected: number;
    items: NetBirdPeer[];
  };
}
