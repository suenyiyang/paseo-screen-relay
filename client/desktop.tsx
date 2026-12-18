import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import {
  type PluginScreenProps,
  useRpc,
  useSettings,
} from "@getpaseo/plugin/client";
import { hostVisibility, viewerDevice } from "./local-host";
import { Icon, ScrollView } from "@getpaseo/plugin/client/ui";
import type { RpcOutput } from "@getpaseo/plugin";
import { catalog, wake, wakeInfo } from "../shared/desktop";
import { Viewer } from "./viewer";
import { Button, type Colors } from "./button";
import { Preferences } from "./settings";

type Display = RpcOutput<typeof catalog>[number];
type Mode = "list" | "gallery";
function useDirectoryView() {
  const [mode, setMode] = useState<Mode>("list");
  const [collapsed, collapse] = useState(false);
  const [hiddenPreviews, setHiddenPreviews] = useState<Set<string>>(
    () => new Set(),
  );
  const [pageIndex, setPageIndex] = useState(0);
  return {
    mode,
    setMode,
    collapsed,
    collapse,
    hiddenPreviews,
    setHiddenPreviews,
    pageIndex,
    setPageIndex,
  };
}
type DesktopProps = PluginScreenProps & {
  openPreferences: () => void;
  view: ReturnType<typeof useDirectoryView>;
};

function PreviewToggle({
  expanded,
  label,
  onPress,
  color,
  all = false,
}: {
  expanded: boolean;
  label: string;
  onPress: () => void;
  color: string;
  all?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ expanded }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.disclosure,
        { opacity: pressed ? 0.6 : 1 },
      ]}
    >
      <Icon
        name={
          all
            ? expanded
              ? "ChevronsDownUp"
              : "ChevronsUpDown"
            : expanded
              ? "ChevronDown"
              : "ChevronRight"
        }
        size={16}
        color={color}
      />
    </Pressable>
  );
}

function Preview({ source, colors }: { source: Display; colors: Colors }) {
  return (
    <View
      style={[
        styles.preview,
        { backgroundColor: colors.surface1, borderColor: colors.border },
      ]}
    >
      <View
        pointerEvents="none"
        style={{ flex: 1 }}
        accessibilityLabel={`${source.label} · 只读预览`}
      >
        <Viewer
          id={source.id}
          control={false}
          preview
          color={colors.foreground}
        />
      </View>
    </View>
  );
}

export function Desktop(props: PluginScreenProps) {
  return <HostPage key={props.host.id} {...props} />;
}
function HostPage(props: PluginScreenProps) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const view = useDirectoryView();
  if (settingsOpen)
    return (
      <ScrollView
        contentContainerStyle={{
          padding: props.layout.compact ? 14 : 28,
          gap: 16,
        }}
      >
        <View style={styles.header}>
          <Button
            label="返回远程桌面"
            icon="ArrowLeft"
            colors={props.theme.colors}
            onPress={() => setSettingsOpen(false)}
          />
          <Text
            accessibilityRole="header"
            style={[styles.name, { color: props.theme.colors.foreground }]}
          >
            {props.host.label} · 远程桌面设置
          </Text>
        </View>
        <Preferences {...props} />
      </ScrollView>
    );
  const desktopProps = {
    ...props,
    view,
    openPreferences: () => setSettingsOpen(true),
  };
  // Native phones aren't capture hosts. A narrow desktop window is still a desktop.
  return props.layout.platform === "web" ? (
    <DesktopHostGate {...desktopProps} />
  ) : (
    <Directory {...desktopProps} />
  );
}

function DesktopHostGate(props: DesktopProps) {
  const {
    host,
    theme: { colors },
    openPreferences,
  } = props;
  const settings = useSettings(viewerDevice);
  if (settings.status === "loading")
    return <Text style={{ color: colors.foreground }}>正在读取本机设置…</Text>;
  const visibility =
    settings.status === "ready"
      ? hostVisibility(host.id, settings.values.localHostId)
      : undefined;
  if (visibility === "remote") return <Directory {...props} />;
  return (
    <View
      style={[
        styles.localHostNotice,
        { backgroundColor: colors.surface0, gap: 12 },
      ]}
    >
      <Text style={{ color: colors.foreground }}>
        {visibility === "local"
          ? "不支持远程操作当前机器"
          : visibility === "choose"
            ? "请先在设置中选择本机，以免连接到自己的屏幕。"
            : "无法读取本机设置，请前往设置检查。"}
      </Text>
      <Button
        label="远程桌面设置"
        icon="Settings"
        colors={colors}
        onPress={openPreferences}
      />
    </View>
  );
}
function Directory({
  host,
  theme: { colors },
  layout,
  openPreferences,
  view,
}: DesktopProps) {
  const rpc = useRpc(catalog);
  const info = useRpc(wakeInfo),
    sendWake = useRpc(wake);
  const peer = useQuery({
    queryKey: [wakeInfo.name, host.id],
    queryFn: () => info({}),
    retry: false,
  });
  const [wakeMessage, setWakeMessage] = useState("");
  const query = useQuery({
    queryKey: ["relay.sources", host.id],
    queryFn: () => rpc({}),
    retry: false,
  });
  const {
    mode,
    setMode,
    collapsed,
    collapse,
    hiddenPreviews,
    setHiddenPreviews,
    pageIndex,
    setPageIndex,
  } = view;
  const [session, setSession] = useState<{
    id: string;
    control: boolean;
  } | null>(null);
  const [width, setWidth] = useState(0);
  const narrow = width ? width < 620 : layout.compact;
  const columns = width >= 820 ? 3 : width >= 520 ? 2 : 1;
  const sources = query.data ?? [];
  // Each mounted preview owns an encoder. Page rather than start offscreen engines.
  const pageCount = Math.max(1, Math.ceil(sources.length / 3));
  const page = Math.min(pageIndex, pageCount - 1);
  const visibleSources = sources.slice(page * 3, page * 3 + 3);
  const anyExpanded = sources.some(
    (s) => s.canPreview !== false && !hiddenPreviews.has(s.id),
  );
  const toggleAll = () =>
    setHiddenPreviews(new Set(anyExpanded ? sources.map((s) => s.id) : []));
  const togglePreview = (id: string) =>
    setHiddenPreviews((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const canSwitch =
    session && sources.some((s) => s.id === session.id && s.canControl);
  const ink = { color: colors.foreground };
  const muted = { color: colors.foregroundMuted };
  const actions = (s: Display) => (
    <View style={styles.actions}>
      {s.canControl && (
        <Button
          label="控制"
          textOnly
          primary
          colors={colors}
          onPress={() => setSession({ id: s.id, control: true })}
        />
      )}
      <Button
        label="查看"
        textOnly
        colors={colors}
        onPress={() => setSession({ id: s.id, control: false })}
      />
    </View>
  );
  const tile = (s: Display) =>
    s.canPreview === false ? (
      <Text style={muted}>手动连接 · 无预览</Text>
    ) : (
      <Preview source={s} colors={colors} />
    );
  return (
    <View style={{ flex: 1, backgroundColor: colors.surface0 }}>
      {session ? (
        <>
          <View style={[styles.header, { padding: 10 }]}>
            <Button
              label="返回桌面列表"
              icon="ArrowLeft"
              colors={colors}
              onPress={() => setSession(null)}
            />
            <View style={styles.tools}>
              <Text style={ink}>{session.control ? "控制模式" : "仅观看"}</Text>
              {(canSwitch || session.control) && (
                <Button
                  label={session.control ? "切换为仅观看" : "切换为控制"}
                  colors={colors}
                  onPress={() =>
                    setSession({ ...session, control: !session.control })
                  }
                />
              )}
            </View>
          </View>
          <Viewer
            key={`${session.id}:${session.control}`}
            {...session}
            color={colors.foreground}
          />
        </>
      ) : (
        <ScrollView
          contentContainerStyle={{ padding: layout.compact ? 14 : 28 }}
        >
          <View
            onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
            style={{ gap: 28 }}
          >
            <View style={styles.header}>
              <Text accessibilityRole="header" style={[styles.title, ink]}>
                Paseo Screen Relay
              </Text>
              <View style={styles.tools}>
                <View style={styles.switch}>
                  {(
                    [
                      ["list", "List", "列表视图"],
                      ["gallery", "LayoutGrid", "画廊视图"],
                    ] as const
                  ).map(([m, icon, label]) => (
                    <Button
                      key={m}
                      label={label}
                      icon={icon}
                      iconOnly
                      colors={colors}
                      selected={mode === m}
                      onPress={() => setMode(m)}
                    />
                  ))}
                </View>
                <Button
                  label="设置"
                  icon="Settings"
                  colors={colors}
                  onPress={openPreferences}
                />
                <Button
                  label={query.isFetching ? "刷新中…" : "刷新"}
                  icon="RefreshCw"
                  colors={colors}
                  disabled={query.isFetching}
                  onPress={() => void query.refetch()}
                />
              </View>
            </View>
            {peer.data && (
              <View style={styles.tools}>
                <Button
                  colors={colors}
                  label={`唤醒 ${peer.data}`}
                  onPress={async () => {
                    try {
                      await sendWake({});
                      setWakeMessage(
                        "已发送局域网唤醒包，请稍后连接目标主机。",
                      );
                    } catch (e) {
                      setWakeMessage(String(e));
                    }
                  }}
                />
                <Text style={muted}>{wakeMessage}</Text>
              </View>
            )}
            {query.isPending ? (
              <Text style={muted}>正在查找共享桌面…</Text>
            ) : (
              (query.error || !sources.length) && (
                <View
                  style={[styles.notice, { backgroundColor: colors.surface1 }]}
                >
                  <Text style={[styles.name, ink]}>
                    {query.error ? "无法刷新共享桌面" : "暂无共享桌面"}
                  </Text>
                  {query.error && (
                    <Text selectable style={{ color: colors.statusDanger }}>
                      {query.error.message}
                    </Text>
                  )}
                  <Text selectable style={[muted, { lineHeight: 21 }]}>
                    在采集主机上，以运行 Paseo 的桌面用户身份打开终端。用 `paseo
                    plugin ls` 找到插件目录，进入后运行 `node
                    scripts/setup-host.mjs`（不要使用 sudo）。Linux 需已有 X11
                    桌面，通过 SSH 配置时请指定 DISPLAY 和
                    XAUTHORITY。确认共享后，点击刷新。
                  </Text>
                </View>
              )
            )}
            {!!sources.length &&
              (mode === "list" ? (
                <View>
                  <View
                    style={[
                      styles.row,
                      styles.headRow,
                      { backgroundColor: colors.surface1 },
                    ]}
                  >
                    <PreviewToggle
                      all
                      expanded={anyExpanded}
                      label={anyExpanded ? "折叠全部预览" : "展开全部预览"}
                      color={colors.foreground}
                      onPress={toggleAll}
                    />
                    {(narrow
                      ? ["主机 / 桌面", "操作"]
                      : ["主机", "桌面", "预览", "操作"]
                    ).map((name, i) => (
                      <Text
                        key={name}
                        style={[
                          styles.caption,
                          muted,
                          narrow && i === 1 ? tableCols[3] : tableCols[i],
                        ]}
                      >
                        {name}
                      </Text>
                    ))}
                  </View>
                  {visibleSources.map((s) => {
                    const expanded =
                      s.canPreview !== false && !hiddenPreviews.has(s.id);
                    const thumbnail = expanded && (
                      <View style={styles.thumbnail}>{tile(s)}</View>
                    );
                    return (
                      <View
                        key={s.id}
                        style={{
                          borderBottomWidth: 1,
                          borderColor: colors.border,
                        }}
                      >
                        <View style={styles.row}>
                          {s.canPreview === false ? (
                            <View style={styles.disclosure} />
                          ) : (
                            <PreviewToggle
                              expanded={expanded}
                              label={`${expanded ? "折叠" : "展开"} ${s.label} 的预览`}
                              color={colors.foregroundMuted}
                              onPress={() => togglePreview(s.id)}
                            />
                          )}
                          <View style={tableCols[0]}>
                            <Text style={[styles.name, ink]}>{host.label}</Text>
                            {narrow && <Text style={muted}>{s.label}</Text>}
                          </View>
                          {!narrow && (
                            <>
                              <Text style={[muted, tableCols[1]]}>
                                {s.label}
                              </Text>
                              <View style={tableCols[2]}>{thumbnail}</View>
                            </>
                          )}
                          <View style={tableCols[3]}>{actions(s)}</View>
                        </View>
                        {narrow && expanded && (
                          <View style={styles.compactPreview}>{thumbnail}</View>
                        )}
                      </View>
                    );
                  })}
                </View>
              ) : (
                <View style={{ gap: 14 }}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ expanded: !collapsed }}
                    accessibilityLabel={`${host.label}，${sources.length} 个桌面`}
                    onPress={() => collapse(!collapsed)}
                    style={styles.brand}
                  >
                    <Icon
                      name={collapsed ? "ChevronRight" : "ChevronDown"}
                      size={16}
                      color={colors.foregroundMuted}
                    />
                    <Text style={[styles.name, ink]}>{host.label}</Text>
                    <Text style={muted}>{sources.length}</Text>
                  </Pressable>
                  {!collapsed && (
                    <View style={styles.grid}>
                      {visibleSources.map((s) => (
                        <View
                          key={s.id}
                          style={[
                            styles.card,
                            {
                              width: width
                                ? Math.floor(
                                    (width - 14 * (columns - 1)) / columns,
                                  )
                                : "100%",
                              borderColor: colors.border,
                            },
                          ]}
                        >
                          {tile(s)}
                          <View style={styles.footer}>
                            <Text style={[styles.name, ink, { flexShrink: 1 }]}>
                              {s.label}
                            </Text>
                            {actions(s)}
                          </View>
                        </View>
                      ))}
                    </View>
                  )}
                </View>
              ))}
            {pageCount > 1 && (mode === "list" || !collapsed) && (
              <View style={styles.tools}>
                <Button
                  colors={colors}
                  label="上一页"
                  disabled={page === 0}
                  onPress={() => setPageIndex(page - 1)}
                />
                <Text style={muted}>
                  {page + 1} / {pageCount}
                </Text>
                <Button
                  colors={colors}
                  label="下一页"
                  disabled={page + 1 >= pageCount}
                  onPress={() => setPageIndex(page + 1)}
                />
              </View>
            )}
          </View>
        </ScrollView>
      )}
    </View>
  );
}
const tableCols = [{ flex: 1 }, { flex: 1.2 }, { flex: 1.6 }, { width: 100 }];
const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 14,
  },
  brand: { flexDirection: "row", alignItems: "center", gap: 10 },
  title: { fontSize: 22, fontWeight: "700", letterSpacing: -0.6 },
  tools: { flexDirection: "row", alignItems: "center", gap: 10 },
  switch: {
    flexDirection: "row",
    borderRadius: 8,
    overflow: "hidden",
  },
  notice: { padding: 18, borderRadius: 12, gap: 8 },
  localHostNotice: { flex: 1, alignItems: "center", justifyContent: "center" },
  name: { fontWeight: "600", fontSize: 14 },
  caption: { fontSize: 12, fontWeight: "600" },
  row: {
    flexDirection: "row",
    gap: 12,
    paddingHorizontal: 10,
    paddingVertical: 6,
    alignItems: "center",
  },
  disclosure: {
    width: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  thumbnail: { width: "100%", maxWidth: 176 },
  compactPreview: { paddingLeft: 54, paddingRight: 10, paddingBottom: 8 },
  headRow: { borderRadius: 8, paddingVertical: 2 },
  actions: { flexDirection: "row", gap: 4, alignItems: "center" },
  preview: {
    width: "100%",
    aspectRatio: 16 / 9,
    borderWidth: 1,
    borderRadius: 10,
    overflow: "hidden",
  },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 14 },
  card: { borderWidth: 1, borderRadius: 14, padding: 8, gap: 8 },
  footer: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
    padding: 3,
  },
});
