import { connect, createServer, type Server, type Socket } from "node:net";
import { NETBIRD_OVERLAY_PORT } from "./config.js";

const LOOPBACK_HOST = "127.0.0.1";

export interface NetBirdAccessProxy {
  sync(address: string | null): Promise<void>;
  close(): Promise<void>;
}

export function isNetBirdOverlayAddress(address: string): boolean {
  const segments = address.split(".");
  if (segments.length !== 4) return false;

  const octets = segments.map((segment) => Number(segment));
  if (octets.some((octet) => !Number.isInteger(octet) || octet < 0 || octet > 255)) {
    return false;
  }

  return octets[0] === 100 && octets[1] >= 64 && octets[1] <= 127;
}

function closeServer(server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    server.close((error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
  });
}

function listenOnOverlayAddress(server: Server, address: string): Promise<void> {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(NETBIRD_OVERLAY_PORT, address, () => {
      server.off("error", reject);
      resolve();
    });
  });
}

function forwardSocket(remote: Socket): void {
  const local = connect({
    host: LOOPBACK_HOST,
    port: NETBIRD_OVERLAY_PORT,
  });

  remote.on("error", () => local.destroy());
  local.on("error", () => remote.destroy());
  remote.pipe(local);
  local.pipe(remote);
}

export function createNetBirdAccessProxy(): NetBirdAccessProxy {
  let server: Server | null = null;
  let boundAddress: string | null = null;

  return {
    async sync(address: string | null): Promise<void> {
      const nextAddress = address && isNetBirdOverlayAddress(address) ? address : null;
      if (boundAddress === nextAddress) {
        return;
      }

      if (server) {
        await closeServer(server);
        server = null;
        boundAddress = null;
      }
      if (!nextAddress) {
        return;
      }

      const nextServer = createServer(forwardSocket);
      await listenOnOverlayAddress(nextServer, nextAddress);
      server = nextServer;
      boundAddress = nextAddress;
    },

    async close(): Promise<void> {
      if (!server) {
        return;
      }
      await closeServer(server);
      server = null;
      boundAddress = null;
    },
  };
}
