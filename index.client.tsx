import type {
  PluginClientContext,
  PluginSidebarItemProps,
} from "@getpaseo/plugin/client";
import { SidebarRow } from "@getpaseo/plugin/client/ui";
import { Desktop } from "./client/desktop";
import { Preferences, settingsId } from "./client/settings";
function Item({ openScreen, currentScreen }: PluginSidebarItemProps) {
  return (
    <SidebarRow
      icon="Monitor"
      active={currentScreen?.screenId === "desktop"}
      onPress={() => openScreen({ screenId: "desktop" })}
    />
  );
}
export default function contribute(client: PluginClientContext) {
  client.addSettingsScreen({
    id: settingsId,
    title: "远程桌面设置",
    icon: "Settings",
    Component: Preferences,
  });
  client.addScreen({
    id: "desktop",
    title: "Remote Desktop",
    Component: Desktop,
  });
  client.addSidebarHeaderItem({
    id: "desktop",
    title: "Remote Desktop",
    Component: Item,
  });
  return () => {};
}
