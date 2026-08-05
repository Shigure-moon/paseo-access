import { createNetBirdClient, type NetBirdClient } from "./client.js";

export const NETBIRD_STATUS_IPC_CHANNEL = "paseo:netbird:getStatus";

interface IpcHandlerRegistry {
  handle(channel: string, listener: (event: unknown, ...args: unknown[]) => unknown): void;
}

export function registerNetBirdIpcHandlers(
  ipc: IpcHandlerRegistry,
  options: {
    client?: NetBirdClient;
  } = {},
): void {
  const client = options.client ?? createNetBirdClient();

  ipc.handle(NETBIRD_STATUS_IPC_CHANNEL, () => client.getStatus());
}
