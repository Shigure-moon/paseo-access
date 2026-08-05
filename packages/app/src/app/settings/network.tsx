import { Redirect } from "expo-router";
import { getIsElectron } from "@/constants/platform";
import { isNetBirdCompanionRuntime } from "@/desktop/host";
import { buildSettingsRoute } from "@/utils/host-routes";
import NetBirdNetworkScreen from "@/screens/settings/netbird-network-screen";

export default function SettingsNetworkRoute() {
  if (!getIsElectron() || !isNetBirdCompanionRuntime()) {
    return <Redirect href={buildSettingsRoute()} />;
  }

  return <NetBirdNetworkScreen />;
}
