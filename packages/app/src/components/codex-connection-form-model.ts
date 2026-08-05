export interface CodexConnectionFormSnapshot {
  requestUrl: string;
  apiKey: string;
}

export interface CodexConnectionSubmission {
  requestUrl: string;
  apiKey: string;
}

export interface CodexConnectionFormState extends CodexConnectionFormSnapshot {
  apiKeyVisible: boolean;
  canSubmit: boolean;
  inputResetKey: number;
  isDirty: boolean;
  isSubmitting: boolean;
  requestUrlError: "required" | "invalid" | null;
  submitError: string | null;
}

export interface CodexConnectionFormModel {
  getState: () => CodexConnectionFormState;
  subscribe: (listener: () => void) => () => void;
  close: () => void;
  setRequestUrl: (value: string) => void;
  setApiKey: (value: string) => void;
  toggleApiKeyVisibility: () => void;
  beginSubmit: () => CodexConnectionSubmission | null;
  finishSubmit: (submission: CodexConnectionSubmission) => void;
  failSubmit: (message: string) => void;
}

function normalizeSubmission(state: CodexConnectionFormSnapshot): CodexConnectionSubmission {
  return {
    requestUrl: state.requestUrl.trim(),
    apiKey: state.apiKey.trim(),
  };
}

function validateRequestUrl(
  requestUrl: string,
  apiKey: string,
): CodexConnectionFormState["requestUrlError"] {
  const normalizedUrl = requestUrl.trim();
  if (!normalizedUrl) {
    return apiKey.trim() ? "required" : null;
  }

  try {
    const parsed = new URL(normalizedUrl);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? null : "invalid";
  } catch {
    return "invalid";
  }
}

function snapshotsEqual(
  left: CodexConnectionFormSnapshot,
  right: CodexConnectionFormSnapshot,
): boolean {
  return left.requestUrl === right.requestUrl && left.apiKey === right.apiKey;
}

export function openCodexConnectionForm(
  snapshot: CodexConnectionFormSnapshot,
): CodexConnectionFormModel {
  let baseline = normalizeSubmission(snapshot);
  let closed = false;
  let listeners = new Set<() => void>();
  let state: CodexConnectionFormState = deriveState({
    ...baseline,
    apiKeyVisible: false,
    inputResetKey: 0,
    isSubmitting: false,
    submitError: null,
  });

  function deriveState(
    next: Omit<CodexConnectionFormState, "canSubmit" | "isDirty" | "requestUrlError">,
  ): CodexConnectionFormState {
    const requestUrlError = validateRequestUrl(next.requestUrl, next.apiKey);
    const isDirty = !snapshotsEqual(normalizeSubmission(next), baseline);
    return {
      ...next,
      requestUrlError,
      isDirty,
      canSubmit: isDirty && !next.isSubmitting && requestUrlError === null,
    };
  }

  function publish(
    next: Omit<CodexConnectionFormState, "canSubmit" | "isDirty" | "requestUrlError">,
  ): void {
    if (closed) return;
    state = deriveState(next);
    for (const listener of listeners) {
      listener();
    }
  }

  function update(
    patch: Partial<Omit<CodexConnectionFormState, "canSubmit" | "isDirty" | "requestUrlError">>,
  ): void {
    publish({ ...state, ...patch });
  }

  return {
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    close: () => {
      closed = true;
      listeners.clear();
      listeners = new Set();
    },
    setRequestUrl: (requestUrl) => update({ requestUrl, submitError: null }),
    setApiKey: (apiKey) => update({ apiKey, submitError: null }),
    toggleApiKeyVisibility: () => update({ apiKeyVisible: !state.apiKeyVisible }),
    beginSubmit: () => {
      if (!state.canSubmit) return null;
      const submission = normalizeSubmission(state);
      update({ isSubmitting: true, submitError: null });
      return submission;
    },
    finishSubmit: (submission) => {
      baseline = normalizeSubmission(submission);
      publish({
        ...state,
        ...baseline,
        inputResetKey: state.inputResetKey + 1,
        isSubmitting: false,
        submitError: null,
      });
    },
    failSubmit: (submitError) => update({ isSubmitting: false, submitError }),
  };
}
