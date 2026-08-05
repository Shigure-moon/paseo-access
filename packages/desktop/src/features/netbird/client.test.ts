import { describe, expect, it } from "vitest";
import { createNetBirdClient } from "./client.js";

const resourcesPath = "C:\\Paseo\\resources";
const binaryPath = "C:\\Paseo\\resources\\netbird\\netbird.exe";

describe("NetBird desktop client", () => {
  it("reports that the companion is unavailable when the bundled runtime is absent", async () => {
    const client = createNetBirdClient({
      platform: "win32",
      resourcesPath,
      exists: () => false,
    });

    await expect(client.getStatus()).resolves.toEqual({
      runtime: {
        state: "not-installed",
        cliVersion: null,
        daemonVersion: null,
        error: "Bundled NetBird runtime is not installed.",
      },
      dashboard: {
        url: "https://netbird.veic.tech",
      },
      daemon: { state: "unknown", ip: null },
      management: { url: null, connected: false },
      signal: { url: null, connected: false },
      relays: { total: 0, available: 0 },
      peers: { total: 0, connected: 0, items: [] },
    });
  });

  it("reports unsupported platforms without invoking the command runner", async () => {
    let calls = 0;
    const client = createNetBirdClient({
      platform: "darwin",
      resourcesPath,
      exists: () => true,
      run: async () => {
        calls += 1;
        return { stdout: "{}", stderr: "" };
      },
    });

    const status = await client.getStatus();

    expect(status.runtime).toEqual({
      state: "unsupported",
      cliVersion: null,
      daemonVersion: null,
      error: "NetBird companion is available on Windows only.",
    });
    expect(status.dashboard).toEqual({
      url: "https://netbird.veic.tech",
    });
    expect(calls).toBe(0);
  });

  it("runs only the fixed JSON status command and removes sensitive status fields", async () => {
    const commands: unknown[] = [];
    const client = createNetBirdClient({
      platform: "win32",
      resourcesPath,
      exists: (candidate) => candidate === binaryPath,
      run: async (input) => {
        commands.push(input);
        return {
          stdout: JSON.stringify({
            cliVersion: "0.74.7",
            daemonVersion: "0.74.7",
            daemonStatus: "Connected",
            management: { url: "https://nb-mgmt.example.test:443", connected: true },
            signal: { url: "https://nb-mgmt.example.test:443", connected: true },
            relays: { total: 2, available: 1, details: [{ uri: "rels://internal" }] },
            netbirdIp: "100.64.0.3/16",
            publicKey: "private-to-the-local-device",
            events: [{ message: "not exposed to renderer" }],
            peers: {
              total: 2,
              connected: 1,
              details: [
                {
                  fqdn: "workstation.example.test",
                  netbirdIp: "100.64.0.10",
                  os: "Windows",
                  status: "connected",
                  connectionType: "P2P",
                },
                {
                  fqdn: "offline.example.test",
                  netbirdIp: "100.64.0.11",
                  status: "idle",
                  connectionType: "Relayed",
                },
              ],
            },
          }),
          stderr: "",
        };
      },
    });

    await expect(client.getStatus()).resolves.toEqual({
      runtime: {
        state: "ready",
        cliVersion: "0.74.7",
        daemonVersion: "0.74.7",
        error: null,
      },
      dashboard: {
        url: "https://netbird.veic.tech",
      },
      daemon: {
        state: "connected",
        ip: "100.64.0.3",
      },
      management: {
        url: "https://nb-mgmt.example.test:443",
        connected: true,
      },
      signal: {
        url: "https://nb-mgmt.example.test:443",
        connected: true,
      },
      relays: {
        total: 2,
        available: 1,
      },
      peers: {
        total: 2,
        connected: 1,
        items: [
          {
            name: "workstation.example.test",
            ip: "100.64.0.10",
            os: "Windows",
            connection: "connected",
            connectionType: "p2p",
          },
          {
            name: "offline.example.test",
            ip: "100.64.0.11",
            os: null,
            connection: "idle",
            connectionType: "relayed",
          },
        ],
      },
    });
    expect(commands).toEqual([
      {
        command: binaryPath,
        args: ["status", "--json"],
        timeoutMs: 5_000,
        maxBufferBytes: 512 * 1024,
        shell: false,
        windowsHide: true,
      },
    ]);
  });

  it("starts NetBird with the fixed self-hosted endpoints", () => {
    const commands: unknown[] = [];
    const client = createNetBirdClient({
      platform: "win32",
      resourcesPath,
      exists: (candidate) => candidate === binaryPath,
      start: (input) => {
        commands.push(input);
      },
    });

    client.connect();

    expect(commands).toEqual([
      {
        command: binaryPath,
        args: [
          "up",
          "--management-url",
          "https://nb-mgmt.veic.tech:443",
          "--admin-url",
          "https://netbird.veic.tech",
        ],
        shell: false,
        windowsHide: true,
        detached: true,
        stdio: "ignore",
      },
    ]);
  });

  it("returns a generic error when NetBird status cannot be read", async () => {
    const client = createNetBirdClient({
      platform: "win32",
      resourcesPath,
      exists: () => true,
      run: async () => {
        throw new Error("C:\\ProgramData\\Netbird\\client.log");
      },
    });

    await expect(client.getStatus()).resolves.toMatchObject({
      runtime: {
        state: "error",
        error: "Unable to read NetBird status.",
      },
    });
  });
});
