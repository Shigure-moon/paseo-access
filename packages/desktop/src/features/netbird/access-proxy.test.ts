import { describe, expect, it } from "vitest";
import { isNetBirdOverlayAddress } from "./access-proxy.js";

describe("NetBird access proxy", () => {
  it("accepts only NetBird CGNAT overlay IPv4 addresses", () => {
    expect(isNetBirdOverlayAddress("100.64.0.1")).toBe(true);
    expect(isNetBirdOverlayAddress("100.127.255.254")).toBe(true);
  });

  it("rejects addresses outside the NetBird overlay range", () => {
    expect(isNetBirdOverlayAddress("100.63.255.255")).toBe(false);
    expect(isNetBirdOverlayAddress("100.128.0.1")).toBe(false);
    expect(isNetBirdOverlayAddress("192.168.1.10")).toBe(false);
    expect(isNetBirdOverlayAddress("not-an-ip")).toBe(false);
  });
});
