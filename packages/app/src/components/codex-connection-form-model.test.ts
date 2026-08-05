import { describe, expect, it, vi } from "vitest";
import { openCodexConnectionForm } from "./codex-connection-form-model";

describe("openCodexConnectionForm", () => {
  it("starts clean from a normalized saved connection", () => {
    const form = openCodexConnectionForm({
      requestUrl: " https://relay.example.com/v1 ",
      apiKey: " saved-key ",
    });

    expect(form.getState()).toMatchObject({
      requestUrl: "https://relay.example.com/v1",
      apiKey: "saved-key",
      isDirty: false,
      canSubmit: false,
      requestUrlError: null,
    });
  });

  it("requires an HTTP request URL when a key is configured", () => {
    const form = openCodexConnectionForm({ requestUrl: "", apiKey: "" });

    form.setApiKey("new-key");
    expect(form.getState()).toMatchObject({
      requestUrlError: "required",
      canSubmit: false,
    });

    form.setRequestUrl("file:///tmp/responses");
    expect(form.getState()).toMatchObject({
      requestUrlError: "invalid",
      canSubmit: false,
    });

    form.setRequestUrl("http://127.0.0.1:8080/v1");
    expect(form.getState()).toMatchObject({
      requestUrlError: null,
      canSubmit: true,
    });
  });

  it("allows unauthenticated endpoints and clearing a saved override", () => {
    const unauthenticated = openCodexConnectionForm({ requestUrl: "", apiKey: "" });
    unauthenticated.setRequestUrl("https://local.example.com");
    expect(unauthenticated.getState().canSubmit).toBe(true);

    const configured = openCodexConnectionForm({
      requestUrl: "https://relay.example.com/v1",
      apiKey: "saved-key",
    });
    configured.setRequestUrl("");
    configured.setApiKey("");
    expect(configured.getState()).toMatchObject({
      requestUrlError: null,
      canSubmit: true,
    });
  });

  it("publishes submit lifecycle state and resets the saved baseline", () => {
    const form = openCodexConnectionForm({ requestUrl: "", apiKey: "" });
    const listener = vi.fn();
    form.subscribe(listener);
    form.setRequestUrl(" https://relay.example.com/v1 ");
    form.setApiKey(" new-key ");

    const submission = form.beginSubmit();
    expect(submission).toEqual({
      requestUrl: "https://relay.example.com/v1",
      apiKey: "new-key",
    });
    expect(form.getState()).toMatchObject({ isSubmitting: true, canSubmit: false });

    if (!submission) throw new Error("Expected a connection submission");
    form.finishSubmit(submission);
    expect(form.getState()).toMatchObject({
      requestUrl: "https://relay.example.com/v1",
      apiKey: "new-key",
      inputResetKey: 1,
      isSubmitting: false,
      isDirty: false,
      canSubmit: false,
    });
    expect(listener).toHaveBeenCalled();
  });

  it("keeps edits available after a failed save", () => {
    const form = openCodexConnectionForm({ requestUrl: "", apiKey: "" });
    form.setRequestUrl("https://relay.example.com");
    form.beginSubmit();
    form.failSubmit("Unable to save");

    expect(form.getState()).toMatchObject({
      requestUrl: "https://relay.example.com",
      submitError: "Unable to save",
      isSubmitting: false,
      canSubmit: true,
    });
  });
});
