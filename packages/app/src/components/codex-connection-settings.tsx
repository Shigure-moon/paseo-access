import { Eye, EyeOff } from "lucide-react-native";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { useProvidersSnapshot } from "@/hooks/use-providers-snapshot";
import {
  openCodexConnectionForm,
  type CodexConnectionFormSnapshot,
} from "./codex-connection-form-model";

interface CodexConnectionSettingsProps extends CodexConnectionFormSnapshot {
  provider: string;
  serverId: string;
}

const ThemedEye = withUnistyles(Eye, (theme) => ({ color: theme.colors.foregroundMuted }));
const ThemedEyeOff = withUnistyles(EyeOff, (theme) => ({ color: theme.colors.foregroundMuted }));

function requestUrlErrorKey(error: "required" | "invalid" | null): string | null {
  if (error === "required") return "settings.providers.connection.errors.requestUrlRequired";
  if (error === "invalid") return "settings.providers.connection.errors.invalidRequestUrl";
  return null;
}

export function CodexConnectionSettings({
  provider,
  serverId,
  requestUrl,
  apiKey,
}: CodexConnectionSettingsProps) {
  const { t } = useTranslation();
  const isCompact = useIsCompactFormFactor();
  const { patchConfig } = useDaemonConfig(serverId);
  const { refresh } = useProvidersSnapshot(serverId);
  const [model] = useState(() => openCodexConnectionForm({ requestUrl, apiKey }));
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const fieldSize = isCompact ? "md" : "sm";
  const ApiKeyVisibilityIcon = state.apiKeyVisible ? ThemedEyeOff : ThemedEye;
  const translatedRequestUrlError = requestUrlErrorKey(state.requestUrlError);

  useEffect(() => () => model.close(), [model]);

  const handleSave = useCallback(async () => {
    const submission = model.beginSubmit();
    if (!submission) return;

    try {
      const updated = await patchConfig({
        providers: {
          [provider]: {
            env: {
              OPENAI_BASE_URL: submission.requestUrl,
              OPENAI_API_KEY: submission.apiKey,
            },
          },
        },
      });
      if (!updated) {
        throw new Error(t("workspace.terminal.hostDisconnected"));
      }
      await refresh([provider]);
      model.finishSubmit(submission);
    } catch (error) {
      model.failSubmit(
        error instanceof Error
          ? error.message
          : t("settings.providers.connection.errors.failedToSave"),
      );
    }
  }, [model, patchConfig, provider, refresh, t]);

  const handleSubmitEditing = useCallback(() => {
    void handleSave();
  }, [handleSave]);

  return (
    <View style={styles.card}>
      <Field
        label={t("settings.providers.connection.requestUrl")}
        error={translatedRequestUrlError ? t(translatedRequestUrlError) : null}
        testID="codex-request-url-field"
      >
        <FormTextInput
          size={fieldSize}
          initialValue={state.requestUrl}
          resetKey={`codex-request-url-${state.inputResetKey}`}
          onChangeText={model.setRequestUrl}
          placeholder={t("settings.providers.connection.requestUrlPlaceholder")}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          editable={!state.isSubmitting}
          returnKeyType="next"
          testID="codex-request-url-input"
        />
      </Field>
      <Field
        label={t("settings.providers.connection.apiKey")}
        error={state.submitError}
        testID="codex-api-key-field"
      >
        <View style={styles.apiKeyRow}>
          <View style={styles.apiKeyInput}>
            <FormTextInput
              size={fieldSize}
              initialValue={state.apiKey}
              resetKey={`codex-api-key-${state.inputResetKey}`}
              onChangeText={model.setApiKey}
              placeholder={t("settings.providers.connection.apiKeyPlaceholder")}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="off"
              secureTextEntry={!state.apiKeyVisible}
              editable={!state.isSubmitting}
              returnKeyType="done"
              onSubmitEditing={handleSubmitEditing}
              testID="codex-api-key-input"
            />
          </View>
          <Pressable
            style={[
              styles.visibilityButton,
              isCompact ? styles.visibilityButtonCompact : null,
              state.isSubmitting ? styles.disabled : null,
            ]}
            onPress={model.toggleApiKeyVisibility}
            disabled={state.isSubmitting}
            accessibilityRole="button"
            accessibilityLabel={
              state.apiKeyVisible
                ? t("settings.providers.connection.hideApiKey")
                : t("settings.providers.connection.showApiKey")
            }
            testID="codex-api-key-visibility-toggle"
          >
            <ApiKeyVisibilityIcon size={18} />
          </Pressable>
        </View>
      </Field>
      <View style={styles.actions}>
        <Button
          variant="default"
          size="sm"
          onPress={handleSave}
          disabled={!state.canSubmit}
          loading={state.isSubmitting}
          testID="codex-connection-save"
        >
          {state.isSubmitting
            ? t("settings.providers.connection.saving")
            : t("settings.providers.connection.save")}
        </Button>
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  card: {
    padding: theme.spacing[4],
    gap: theme.spacing[4],
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  apiKeyRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  apiKeyInput: {
    flex: 1,
  },
  visibilityButton: {
    width: 32,
    height: 32,
    borderRadius: theme.borderRadius.lg,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.surface2,
  },
  visibilityButtonCompact: {
    width: 44,
    height: 44,
  },
  disabled: {
    opacity: theme.opacity[50],
  },
  actions: {
    flexDirection: "row",
    justifyContent: "flex-end",
  },
}));
