import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  type PluginScreenProps,
  useHosts,
  useRpc,
  useSettings,
} from "@getpaseo/plugin/client";
import { hostVisibility, viewerDevice } from "./local-host";
import { Icon, ScrollView, SettingsSwitch } from "@getpaseo/plugin/client/ui";
import type { RpcOutput } from "@getpaseo/plugin";
import {
  catalog,
  wake,
  wakeInfo,
  getPolicy,
  setPolicy,
} from "../shared/desktop";
import { Viewer } from "./viewer";

const blue = "#205EA6";
const buttonRadius = 8;
type Display = RpcOutput<typeof catalog>[number];
type Colors = PluginScreenProps["theme"]["colors"];
type Mode = "list" | "gallery";

function Button({
  label,
  icon,
  onPress,
  colors,
  primary,
  selected,
  iconOnly,
  disabled,
  textOnly = false,
}: {
  label: string;
  icon?: string;
  onPress: () => void;
  colors: Colors;
  primary?: boolean;
  selected?: boolean;
  iconOnly?: boolean;
  disabled?: boolean;
  textOnly?: boolean;
}) {
  const ink =
    textOnly && primary
      ? blue
      : primary || selected
        ? "white"
        : colors.foreground;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: textOnly
            ? "transparent"
            : primary || selected
              ? blue
              : colors.surface1,
          ...(textOnly && { paddingHorizontal: 6 }),
          opacity: pressed || disabled ? 0.65 : 1,
          borderRadius:
            selected !== undefined ? 0 : iconOnly ? 99 : buttonRadius,
        },
      ]}
    >
      {icon && <Icon name={icon} size={16} color={ink} />}
      {!iconOnly && (
        <Text style={{ color: ink, fontWeight: "600", fontSize: 13 }}>
          {label}
        </Text>
      )}
    </Pressable>
  );
}

function HostSettings({
  host,
  colors,
  onSaved,
}: {
  host: PluginScreenProps["host"];
  colors: Colors;
  onSaved: () => void;
}) {
  const read = useRpc(getPolicy),
    write = useRpc(setPolicy);
  const query = useQuery({
    queryKey: [getPolicy.name, host.id],
    queryFn: () => read({}),
    retry: false,
  });
  type Flags = Pick<
    RpcOutput<typeof getPolicy>,
    "allowInput" | "allowClipboard"
  >;
  const [edit, setEdit] = useState<{ expected: Flags; next: Flags } | null>(
    null,
  );
  const mutation = useMutation({
    mutationFn: write,
    onSuccess: async () => {
      setEdit(null);
      onSaved();
      await query.refetch();
    },
  });
  const current = query.data,
    shown = edit?.next ?? current;
  const busy = mutation.isPending || query.isFetching;
  const refresh = () => {
    setEdit(null);
    mutation.reset();
    void query.refetch();
  };
  return (
    <View style={[styles.notice, { backgroundColor: colors.surface1 }]}>
      <Text style={[styles.name, { color: colors.foreground }]}>
        {host.label} · 主机权限
      </Text>
      <Text style={{ color: colors.foregroundMuted }}>
        保存后对新连接生效；已有会话请断开重连。剪贴板仅在允许控制时可用。
      </Text>
      {query.error && (
        <Text selectable style={{ color: colors.statusDanger }}>
          {query.error.message}
        </Text>
      )}
      {query.isPending && (
        <Text style={{ color: colors.foregroundMuted }}>正在读取主机配置…</Text>
      )}
      {current && shown && (
        <>
          {(
            [
              ["allowInput", "允许键鼠控制"],
              ["allowClipboard", "允许共享文本剪贴板"],
            ] as const
          ).map(([key, label]) => (
            <SettingsSwitch
              key={key}
              label={label}
              value={shown[key]}
              disabled={!current.editable || busy || !!query.error}
              onValueChange={(value) => {
                mutation.reset();
                const flags = {
                  allowInput: current.allowInput,
                  allowClipboard: current.allowClipboard,
                };
                setEdit((prev) => ({
                  expected: prev?.expected ?? flags,
                  next: { ...(prev?.next ?? flags), [key]: value },
                }));
              }}
            />
          ))}
          {!current.editable && (
            <Text selectable style={{ color: colors.foregroundMuted }}>
              仅可查看。首次授权此 daemon
              的所有已连接客户端管理这两项权限，请在采集主机的插件目录运行 node
              scripts/setup-host.mjs --allow-ui-settings，然后重新读取。
            </Text>
          )}
        </>
      )}
      {mutation.error && (
        <Text selectable style={{ color: colors.statusDanger }}>
          {mutation.error.message}
        </Text>
      )}
      {mutation.isSuccess && (
        <Text style={{ color: colors.foreground }}>已保存到主机配置文件。</Text>
      )}
      <View style={styles.tools}>
        {current?.editable && (
          <Button
            colors={colors}
            primary
            disabled={busy || !edit || !!query.error}
            label={mutation.isPending ? "保存中…" : "保存权限"}
            onPress={() => {
              if (edit) mutation.mutate(edit);
            }}
          />
        )}
        <Button
          colors={colors}
          disabled={busy}
          label="重新读取"
          onPress={refresh}
        />
      </View>
    </View>
  );
}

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
  // Native phones aren't capture hosts. A narrow desktop window is still a desktop.
  return props.layout.platform === "web" ? (
    <DesktopHostGate key={props.host.id} {...props} />
  ) : (
    <Directory key={props.host.id} {...props} />
  );
}

function DesktopHostGate(props: PluginScreenProps) {
  const {
    host,
    theme: { colors },
  } = props;
  const hosts = useHosts();
  const settings = useSettings(viewerDevice);
  const [editing, setEditing] = useState(false);
  const message = (text: string) => (
    <Text style={{ color: colors.foreground }}>{text}</Text>
  );
  if (settings.status !== "ready") {
    return (
      <View style={styles.notice}>
        {message(
          settings.status === "loading" ? "正在读取本机设置…" : settings.error,
        )}
        {settings.status !== "loading" && (
          <Button
            colors={colors}
            label="重试"
            onPress={() => void settings.reload()}
          />
        )}
        {settings.status === "invalid" && (
          <Button
            colors={colors}
            label="重设本机选择"
            onPress={() => void settings.reset()}
          />
        )}
      </View>
    );
  }
  const visibility = hostVisibility(host.id, settings.values.localHostId);
  if (editing || visibility === "choose") {
    const choose = async (id: string | null) => {
      if (await settings.save({ localHostId: id }, settings.revision))
        setEditing(false);
    };
    return (
      <ScrollView contentContainerStyle={styles.notice}>
        {message("你正在使用哪台设备？所选主机将从本设备的远程桌面中排除。")}
        {hosts.map((h) => (
          <Button
            key={h.serverId}
            colors={colors}
            label={h.label}
            disabled={settings.saving}
            onPress={() => void choose(h.serverId)}
          />
        ))}
        <Button
          colors={colors}
          label="本设备不在列表中"
          disabled={settings.saving}
          onPress={() => void choose(null)}
        />
        {settings.saveError && message(settings.saveError)}
      </ScrollView>
    );
  }
  return (
    <View style={{ flex: 1, backgroundColor: colors.surface0 }}>
      <View style={styles.tools}>
        <Button
          colors={colors}
          label="更改本机选择"
          onPress={() => setEditing(true)}
        />
      </View>
      {visibility === "local" ? (
        <View style={styles.notice}>
          {message(
            `${host.label} 是本机，不提供预览、查看或控制。请在主机选择器中切换到其他主机。`,
          )}
        </View>
      ) : (
        <Directory {...props} />
      )}
    </View>
  );
}
function Directory({ host, theme: { colors }, layout }: PluginScreenProps) {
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
  const [settingsOpen, showSettings] = useState(false);
  const [mode, setMode] = useState<Mode>("list");
  const [collapsed, collapse] = useState(false);
  const [hiddenPreviews, setHiddenPreviews] = useState<Set<string>>(
    () => new Set(),
  );
  const [pageIndex, setPageIndex] = useState(0);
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
                  label="主机设置"
                  icon="Settings"
                  iconOnly
                  colors={colors}
                  onPress={() => showSettings(!settingsOpen)}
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
            {settingsOpen && (
              <HostSettings
                host={host}
                colors={colors}
                onSaved={() => void query.refetch()}
              />
            )}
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
    borderRadius: buttonRadius,
    overflow: "hidden",
  },
  button: {
    minHeight: 34,
    paddingHorizontal: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  notice: { padding: 18, borderRadius: 12, gap: 8 },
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
