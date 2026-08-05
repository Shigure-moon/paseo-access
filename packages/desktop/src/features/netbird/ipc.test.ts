import { describe, expect, it } from "vitest";
import { NETBIRD_STATUS_IPC_CHANNEL, registerNetBirdIpcHandlers } from "./ipc.js";
import type { NetBirdClient } from "./client.js";
import type { NetBirdStatus } from "./types.js";

class FakeIpc {
  readonly handlers = new Map<string, (event: unknown, ...args: unknown[]) => unknown>();

  handle(channel: string, listener: (event: unknown, ...args: unknown[]) => unknown): void {
    this.handlers.set(channel, listener);
  }
}

const status: NetBirdStatus = {
  runtime: {
    state: "ready",
    cliVersion: "0.74.7",
    daemonVersion: "0.74.7",
    error: null,
  },
  daemon: {
    state: "needs-login",
    ip: null,
  },
  management: {
    url: "https://nb-mgmt.example.test:443",
    connected: false,
  },
  signal: {
    url: "https://nb-mgmt.example.test:443",
    connected: false,
  },
  relays: {
    total: 1,
    available: 0,
  },
  peers: {
    total: 0,
    connected: 0,
    items: [],
  },
};

describe("NetBird desktop IPC", () => {
  it("registers a status-only handler", async () => {
    const ipc = new FakeIpc();
    const client: NetBirdClient = {
      getStatus: async () => status,
    };

    registerNetBirdIpcHandlers(ipc, { client });

    expect([...ipc.handlers.keys()]).toEqual([NETBIRD_STATUS_IPC_CHANNEL]);
    const handler = ipc.handlers.get(NETBIRD_STATUS_IPC_CHANNEL);
    if (!handler) throw new Error("NetBird status handler was not registered");
    await expect(handler({})).resolves.toEqual(status);
  });
});
