import { createNetBirdAccessProxy, type NetBirdAccessProxy } from "./access-proxy.js";
import { createNetBirdClient, type NetBirdClient } from "./client.js";

const STATUS_POLL_INTERVAL_MS = 2_000;

export interface NetBirdCompanionLogger {
  warn(message: string, error: unknown): void;
}

export interface NetBirdCompanion {
  stop(): void;
}

export interface NetBirdCompanionOptions {
  client?: NetBirdClient;
  proxy?: NetBirdAccessProxy;
  logger?: NetBirdCompanionLogger;
  setInterval?: typeof global.setInterval;
  clearInterval?: typeof global.clearInterval;
}

export function startNetBirdCompanion(options: NetBirdCompanionOptions = {}): NetBirdCompanion {
  const client = options.client ?? createNetBirdClient();
  const proxy = options.proxy ?? createNetBirdAccessProxy();
  const logger = options.logger ?? console;
  const startInterval = options.setInterval ?? global.setInterval;
  const clearInterval = options.clearInterval ?? global.clearInterval;
  let connectRequested = false;
  let stopped = false;
  let syncInFlight = false;

  async function sync(): Promise<void> {
    if (stopped || syncInFlight) {
      return;
    }
    syncInFlight = true;

    try {
      const status = await client.getStatus();
      if (stopped) {
        return;
      }

      const address = status.daemon.state === "connected" ? status.daemon.ip : null;
      await proxy.sync(address);
      if (stopped) {
        await proxy.close();
        return;
      }

      if (
        connectRequested ||
        status.runtime.state !== "ready" ||
        status.daemon.state === "connected" ||
        status.daemon.state === "connecting"
      ) {
        return;
      }
      connectRequested = true;
      try {
        client.connect();
      } catch (error) {
        connectRequested = false;
        throw error;
      }
    } catch (error) {
      logger.warn("[netbird] companion sync failed", error);
    } finally {
      syncInFlight = false;
    }
  }

  void sync();
  const interval = startInterval(() => {
    void sync();
  }, STATUS_POLL_INTERVAL_MS);

  return {
    stop(): void {
      stopped = true;
      clearInterval(interval);
      void proxy.close().catch((error) => {
        logger.warn("[netbird] access proxy shutdown failed", error);
      });
    },
  };
}
