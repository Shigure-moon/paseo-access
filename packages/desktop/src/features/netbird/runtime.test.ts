import { describe, expect, it } from "vitest";
import type { NetBirdAccessProxy } from "./access-proxy.js";
import type { NetBirdClient } from "./client.js";
import { startNetBirdCompanion } from "./runtime.js";
import type { NetBirdStatus } from "./types.js";

function createStatus(daemon: NetBirdStatus["daemon"]): NetBirdStatus {
  return {
    runtime: {
      state: "ready",
      cliVersion: "0.74.7",
      daemonVersion: "0.74.7",
      error: null,
    },
    dashboard: { url: "https://netbird.veic.tech" },
    daemon,
    management: { url: "https://nb-mgmt.veic.tech:443", connected: false },
    signal: { url: "https://nb-mgmt.veic.tech:443", connected: false },
    relays: { total: 0, available: 0 },
    peers: { total: 0, connected: 0, items: [] },
  };
}

async function drainMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

describe("NetBird companion runtime", () => {
  it("connects once, binds only after NetBird is connected, and closes on quit", async () => {
    const statuses = [
      createStatus({ state: "needs-login", ip: null }),
      createStatus({ state: "connected", ip: "100.93.188.66" }),
    ];
    let statusIndex = 0;
    let intervalCallback: (() => void) | null = null;
    const clearedIntervals: unknown[] = [];
    const boundAddresses: Array<string | null> = [];
    let closeCalls = 0;
    let connectCalls = 0;
    const client: NetBirdClient = {
      getStatus: async () => statuses[Math.min(statusIndex++, statuses.length - 1)]!,
      connect: () => {
        connectCalls += 1;
      },
    };
    const proxy: NetBirdAccessProxy = {
      sync: async (address) => {
        boundAddresses.push(address);
      },
      close: async () => {
        closeCalls += 1;
      },
    };

    const companion = startNetBirdCompanion({
      client,
      proxy,
      setInterval: ((callback) => {
        intervalCallback = callback;
        return "netbird-poll" as unknown as NodeJS.Timeout;
      }) as typeof global.setInterval,
      clearInterval: ((interval) => {
        clearedIntervals.push(interval);
      }) as typeof global.clearInterval,
    });

    await drainMicrotasks();
    expect(boundAddresses).toEqual([null]);
    expect(connectCalls).toBe(1);

    intervalCallback?.();
    await drainMicrotasks();
    expect(boundAddresses).toEqual([null, "100.93.188.66"]);
    expect(connectCalls).toBe(1);

    companion.stop();
    await drainMicrotasks();
    expect(clearedIntervals).toEqual(["netbird-poll"]);
    expect(closeCalls).toBe(1);
  });
});
