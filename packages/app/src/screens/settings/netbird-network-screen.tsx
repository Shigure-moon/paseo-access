import * as Clipboard from "expo-clipboard";
import { useFocusEffect } from "@react-navigation/native";
import { useCallback, useMemo, useState } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, Text, View, type PressableStateCallbackType } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { Copy, RotateCw, Server } from "lucide-react-native";
import { AddHostModal, type AddHostInitialConnection } from "@/components/add-host-modal";
import { BackHeader } from "@/components/headers/back-header";
import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { StatusBadge } from "@/components/ui/status-badge";
import { useToast } from "@/contexts/toast-context";
import { getDesktopHost, type DesktopNetBirdStatus } from "@/desktop/host";
import { SettingsSection } from "@/screens/settings/settings-section";
import type { Theme } from "@/styles/theme";
import { settingsStyles } from "@/styles/settings";

type NetBirdPeer = DesktopNetBirdStatus["peers"]["items"][number];
type BadgeVariant = "success" | "error" | "muted";

const ThemedLoadingSpinner = withUnistyles(LoadingSpinner);
const foregroundMutedColorMapping = (theme: Theme) => ({
  color: theme.colors.foregroundMuted,
});

function peerKey(peer: NetBirdPeer): string {
  return peer.ip ?? peer.name ?? "";
}

function runtimeBadgeVariant(state: DesktopNetBirdStatus["runtime"]["state"]): BadgeVariant {
  if (state === "ready") return "success";
  if (state === "error" || state === "not-installed") return "error";
  return "muted";
}

function daemonBadgeVariant(state: DesktopNetBirdStatus["daemon"]["state"]): BadgeVariant {
  if (state === "connected") return "success";
  if (state === "disconnected" || state === "needs-login") return "error";
  return "muted";
}

function peerBadgeVariant(state: NetBirdPeer["connection"]): BadgeVariant {
  return state === "connected" ? "success" : "muted";
}

function runtimeLabel(t: TFunction, state: DesktopNetBirdStatus["runtime"]["state"]): string {
  const labels: Record<DesktopNetBirdStatus["runtime"]["state"], string> = {
    ready: t("settings.network.states.ready"),
    "not-installed": t("settings.network.states.notInstalled"),
    unsupported: t("settings.network.states.windowsOnly"),
    error: t("settings.network.states.error"),
  };
  return labels[state];
}

function daemonLabel(t: TFunction, state: DesktopNetBirdStatus["daemon"]["state"]): string {
  const labels: Record<DesktopNetBirdStatus["daemon"]["state"], string> = {
    connected: t("settings.network.states.connected"),
    connecting: t("settings.network.states.connecting"),
    "needs-login": t("settings.network.states.needsLogin"),
    disconnected: t("settings.network.states.disconnected"),
    unknown: t("settings.network.states.unknown"),
  };
  return labels[state];
}

function peerConnectionLabel(t: TFunction, state: NetBirdPeer["connection"]): string {
  return state === "idle" ? t("settings.network.states.idle") : daemonLabel(t, state);
}

function peerTransportLabel(t: TFunction, state: NetBirdPeer["connectionType"]): string {
  const labels: Record<NetBirdPeer["connectionType"], string> = {
    p2p: t("settings.network.peers.direct"),
    relayed: t("settings.network.peers.relayed"),
    unknown: t("settings.network.states.unknown"),
  };
  return labels[state];
}

function runtimeHint(t: TFunction, status: DesktopNetBirdStatus): string {
  if (status.runtime.error) return status.runtime.error;
  if (!status.runtime.cliVersion && !status.runtime.daemonVersion) {
    return t("settings.network.runtime.versionUnavailable");
  }
  return t("settings.network.runtime.version", {
    cliVersion: status.runtime.cliVersion ?? t("settings.network.states.unknown"),
    daemonVersion: status.runtime.daemonVersion ?? t("settings.network.states.unknown"),
  });
}

function NetworkInfoRow({
  title,
  hint,
  border,
  badgeLabel,
  badgeVariant,
  actionLabel,
  actionDisabled,
  onAction,
}: {
  title: string;
  hint?: string | null;
  border?: boolean;
  badgeLabel?: string;
  badgeVariant?: BadgeVariant;
  actionLabel?: string;
  actionDisabled?: boolean;
  onAction?: () => void;
}) {
  return (
    <View style={[settingsStyles.row, border ? settingsStyles.rowBorder : null]}>
      <View style={settingsStyles.rowContent}>
        <Text style={settingsStyles.rowTitle}>{title}</Text>
        {hint ? <Text style={settingsStyles.rowHint}>{hint}</Text> : null}
      </View>
      {badgeLabel || actionLabel ? (
        <View style={styles.trailingRow}>
          {badgeLabel ? <StatusBadge label={badgeLabel} variant={badgeVariant} /> : null}
          {actionLabel && onAction ? (
            <Button size="sm" variant="outline" onPress={onAction} disabled={actionDisabled}>
              {actionLabel}
            </Button>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function ConnectionSection({
  status,
  t,
  onOpenDashboard,
}: {
  status: DesktopNetBirdStatus;
  t: TFunction;
  onOpenDashboard: () => void;
}) {
  const managementState = status.management.connected ? "connected" : "disconnected";
  const signalState = status.signal.connected ? "connected" : "disconnected";

  return (
    <SettingsSection title={t("settings.network.sections.connection")}>
      <View style={settingsStyles.card}>
        <NetworkInfoRow
          title={t("settings.network.labels.runtime")}
          hint={runtimeHint(t, status)}
          badgeLabel={runtimeLabel(t, status.runtime.state)}
          badgeVariant={runtimeBadgeVariant(status.runtime.state)}
        />
        <NetworkInfoRow
          border
          title={t("settings.network.labels.localAddress")}
          hint={status.daemon.ip ?? t("settings.network.states.unknown")}
          badgeLabel={daemonLabel(t, status.daemon.state)}
          badgeVariant={daemonBadgeVariant(status.daemon.state)}
        />
        <NetworkInfoRow
          border
          title={t("settings.network.labels.management")}
          hint={status.management.url ?? t("settings.network.states.unknown")}
          badgeLabel={daemonLabel(t, managementState)}
          badgeVariant={status.management.connected ? "success" : "error"}
        />
        <NetworkInfoRow
          border
          title={t("settings.network.labels.dashboard")}
          hint={status.dashboard.url}
          actionLabel={t("settings.network.actions.openDashboard")}
          onAction={onOpenDashboard}
        />
        <NetworkInfoRow
          border
          title={t("settings.network.labels.signal")}
          hint={status.signal.url ?? t("settings.network.states.unknown")}
          badgeLabel={daemonLabel(t, signalState)}
          badgeVariant={status.signal.connected ? "success" : "error"}
        />
        <NetworkInfoRow
          border
          title={t("settings.network.labels.relays")}
          hint={t("settings.network.relays.available", {
            available: status.relays.available,
            total: status.relays.total,
          })}
        />
      </View>
    </SettingsSection>
  );
}

function PeerRow({
  peer,
  isSelected,
  border,
  t,
  onSelect,
}: {
  peer: NetBirdPeer;
  isSelected: boolean;
  border: boolean;
  t: TFunction;
  onSelect: (peer: NetBirdPeer) => void;
}) {
  const handlePress = useCallback(() => onSelect(peer), [onSelect, peer]);
  const rowStyle = useCallback(
    ({ hovered, pressed }: PressableStateCallbackType & { hovered?: boolean }) => [
      styles.peerRow,
      isSelected && styles.peerRowSelected,
      (Boolean(hovered) || pressed) && styles.peerRowHovered,
    ],
    [isSelected],
  );
  const title = peer.name ?? peer.ip ?? t("settings.network.peers.unknownPeer");
  const details = [peer.ip, peer.os, peerTransportLabel(t, peer.connectionType)]
    .filter((value): value is string => Boolean(value))
    .join(" · ");

  return (
    <Pressable
      style={rowStyle}
      onPress={handlePress}
      accessibilityRole="button"
      accessibilityLabel={title}
    >
      <View style={[styles.peerContent, border ? styles.peerBorder : null]}>
        <View style={styles.peerText}>
          <Text style={settingsStyles.rowTitle}>{title}</Text>
          <Text style={settingsStyles.rowHint}>{details}</Text>
        </View>
        <StatusBadge
          label={peerConnectionLabel(t, peer.connection)}
          variant={peerBadgeVariant(peer.connection)}
        />
      </View>
    </Pressable>
  );
}

function PeersSection({
  peers,
  selectedPeerKey,
  t,
  onSelect,
}: {
  peers: DesktopNetBirdStatus["peers"];
  selectedPeerKey: string | null;
  t: TFunction;
  onSelect: (peer: NetBirdPeer) => void;
}) {
  return (
    <SettingsSection title={t("settings.network.sections.peers")}>
      <View style={settingsStyles.card}>
        <View style={styles.peerSummary}>
          <Text style={settingsStyles.rowHint}>
            {t("settings.network.peers.summary", {
              connected: peers.connected,
              total: peers.total,
            })}
          </Text>
        </View>
        {peers.items.length === 0 ? (
          <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
            <Text style={settingsStyles.rowHint}>{t("settings.network.peers.none")}</Text>
          </View>
        ) : (
          peers.items.map((peer) => (
            <PeerRow
              key={peerKey(peer)}
              peer={peer}
              isSelected={peerKey(peer) === selectedPeerKey}
              border
              t={t}
              onSelect={onSelect}
            />
          ))
        )}
      </View>
    </SettingsSection>
  );
}

function SelectedPeerSection({
  peer,
  t,
  onCopyIp,
  onAddHost,
}: {
  peer: NetBirdPeer;
  t: TFunction;
  onCopyIp: () => void;
  onAddHost: () => void;
}) {
  const hasIp = Boolean(peer.ip);

  return (
    <SettingsSection title={t("settings.network.sections.selectedPeer")}>
      <View style={settingsStyles.card}>
        <NetworkInfoRow
          title={t("settings.network.peers.name")}
          hint={peer.name ?? t("settings.network.peers.unknownPeer")}
        />
        <NetworkInfoRow
          border
          title={t("settings.network.peers.ip")}
          hint={peer.ip ?? t("settings.network.peers.noAddress")}
        />
        <NetworkInfoRow
          border
          title={t("settings.network.peers.system")}
          hint={peer.os ?? t("settings.network.states.unknown")}
        />
        <NetworkInfoRow
          border
          title={t("settings.network.peers.transport")}
          hint={peerTransportLabel(t, peer.connectionType)}
          badgeLabel={peerConnectionLabel(t, peer.connection)}
          badgeVariant={peerBadgeVariant(peer.connection)}
        />
        <View style={styles.peerActions}>
          <Button
            size="sm"
            variant="secondary"
            leftIcon={Copy}
            onPress={onCopyIp}
            disabled={!hasIp}
          >
            {t("settings.network.actions.copyIp")}
          </Button>
          <Button
            size="sm"
            variant="default"
            leftIcon={Server}
            onPress={onAddHost}
            disabled={!hasIp}
          >
            {t("settings.network.actions.addHost")}
          </Button>
        </View>
      </View>
    </SettingsSection>
  );
}

function NetworkUnavailable({ error, t }: { error: "bridge" | "request"; t: TFunction }) {
  return (
    <SettingsSection title={t("settings.network.title")}>
      <View style={settingsStyles.card}>
        <View style={settingsStyles.row}>
          <View style={settingsStyles.rowContent}>
            <Text style={settingsStyles.rowTitle}>{t("settings.network.unavailable.title")}</Text>
            <Text style={settingsStyles.rowError}>
              {error === "bridge"
                ? t("settings.network.unavailable.desktop")
                : t("settings.network.unavailable.request")}
            </Text>
          </View>
        </View>
      </View>
    </SettingsSection>
  );
}

export default function NetBirdNetworkScreen() {
  const { t } = useTranslation();
  const toast = useToast();
  const [status, setStatus] = useState<DesktopNetBirdStatus | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(true);
  const [loadError, setLoadError] = useState<"bridge" | "request" | null>(null);
  const [selectedPeerKey, setSelectedPeerKey] = useState<string | null>(null);
  const [initialConnection, setInitialConnection] = useState<AddHostInitialConnection | null>(null);
  const [isAddHostVisible, setIsAddHostVisible] = useState(false);

  const refreshStatus = useCallback(async () => {
    const getStatus = getDesktopHost()?.netbird?.getStatus;
    if (!getStatus) {
      setStatus(null);
      setLoadError("bridge");
      setIsRefreshing(false);
      return;
    }

    setIsRefreshing(true);
    setLoadError(null);
    try {
      setStatus(await getStatus());
    } catch {
      setStatus(null);
      setLoadError("request");
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refreshStatus();
    }, [refreshStatus]),
  );

  const selectedPeer = useMemo(
    () => status?.peers.items.find((peer) => peerKey(peer) === selectedPeerKey) ?? null,
    [selectedPeerKey, status?.peers.items],
  );

  const handleRefresh = useCallback(() => {
    void refreshStatus();
  }, [refreshStatus]);

  const handleSelectPeer = useCallback((peer: NetBirdPeer) => {
    setSelectedPeerKey(peerKey(peer));
  }, []);

  const handleCopyPeerIp = useCallback(() => {
    if (!selectedPeer?.ip) return;
    void Clipboard.setStringAsync(selectedPeer.ip)
      .then(() => toast.copied(t("settings.network.peers.ip")))
      .catch(() => toast.error(t("settings.network.actions.copyFailed")));
  }, [selectedPeer?.ip, t, toast]);

  const handleAddHost = useCallback(() => {
    if (!selectedPeer?.ip) return;
    setInitialConnection({
      host: selectedPeer.ip,
      port: 6767,
      useTls: false,
    });
    setIsAddHostVisible(true);
  }, [selectedPeer?.ip]);

  const handleCloseAddHost = useCallback(() => {
    setIsAddHostVisible(false);
    setInitialConnection(null);
  }, []);

  const handleOpenDashboard = useCallback(() => {
    const dashboardUrl = status?.dashboard.url;
    const openUrl = getDesktopHost()?.opener?.openUrl;
    if (!dashboardUrl || !openUrl) {
      toast.error(t("settings.network.actions.openDashboardFailed"));
      return;
    }
    void openUrl(dashboardUrl).catch(() => {
      toast.error(t("settings.network.actions.openDashboardFailed"));
    });
  }, [status?.dashboard.url, t, toast]);

  return (
    <View style={styles.container}>
      <BackHeader title={t("settings.network.title")} />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.refreshRow}>
          <Button
            size="sm"
            variant="ghost"
            leftIcon={RotateCw}
            onPress={handleRefresh}
            disabled={isRefreshing}
            accessibilityLabel={t("settings.network.actions.refreshAccessibility")}
          >
            {isRefreshing
              ? t("settings.network.actions.refreshing")
              : t("settings.network.actions.refresh")}
          </Button>
        </View>
        {isRefreshing && !status && !loadError ? (
          <View style={styles.loading}>
            <ThemedLoadingSpinner size="small" uniProps={foregroundMutedColorMapping} />
          </View>
        ) : null}
        {loadError ? <NetworkUnavailable error={loadError} t={t} /> : null}
        {status ? (
          <>
            <ConnectionSection status={status} t={t} onOpenDashboard={handleOpenDashboard} />
            <PeersSection
              peers={status.peers}
              selectedPeerKey={selectedPeerKey}
              t={t}
              onSelect={handleSelectPeer}
            />
            {selectedPeer ? (
              <SelectedPeerSection
                peer={selectedPeer}
                t={t}
                onCopyIp={handleCopyPeerIp}
                onAddHost={handleAddHost}
              />
            ) : null}
          </>
        ) : null}
      </ScrollView>
      <AddHostModal
        visible={isAddHostVisible}
        onClose={handleCloseAddHost}
        initialConnection={initialConnection ?? undefined}
      />
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: {
    flex: 1,
    backgroundColor: theme.colors.surface0,
  },
  content: {
    width: "100%",
    maxWidth: 720,
    alignSelf: "center",
    padding: theme.spacing[4],
    paddingTop: theme.spacing[6],
    paddingBottom: theme.spacing[8],
  },
  refreshRow: {
    alignItems: "flex-end",
    marginBottom: theme.spacing[2],
  },
  loading: {
    minHeight: 96,
    alignItems: "center",
    justifyContent: "center",
  },
  trailingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  peerSummary: {
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[3],
  },
  peerRow: {
    minHeight: 0,
  },
  peerRowHovered: {
    backgroundColor: theme.colors.surface3,
  },
  peerRowSelected: {
    backgroundColor: theme.colors.surface2,
  },
  peerContent: {
    minHeight: 72,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[3],
    marginHorizontal: theme.spacing[4],
  },
  peerBorder: {
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  peerText: {
    flex: 1,
    minWidth: 0,
  },
  peerActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: theme.spacing[2],
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    padding: theme.spacing[4],
  },
}));
