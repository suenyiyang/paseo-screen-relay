import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  type PluginSurfaceProps,
  useHosts,
  useSettings,
  useRpc,
} from "@getpaseo/plugin/client";
import { SettingsSwitch } from "@getpaseo/plugin/client/ui";
import type { RpcOutput } from "@getpaseo/plugin";
import { viewerDevice } from "./local-host";
import { getPolicy, setPolicy } from "../shared/desktop";
import { Button, type Colors } from "./button";

export const settingsId = "remote-desktop-settings";
export function Preferences({
  host,
  theme: { colors },
  layout,
}: PluginSurfaceProps) {
  return (
    <View style={{ gap: 16 }}>
      {layout.platform === "web" && <DeviceSettings colors={colors} />}
      <HostSettings key={host.id} host={host} colors={colors} />
    </View>
  );
}
function DeviceSettings({ colors }: { colors: Colors }) {
  const settings = useSettings(viewerDevice);
  const hosts = useHosts();
  return (
    <View style={[styles.notice, { backgroundColor: colors.surface1 }]}>
      <Text style={[styles.name, { color: colors.foreground }]}>本机选择</Text>
      <Text style={{ color: colors.foregroundMuted }}>
        选择你正在使用的设备，以阻止连接自己的屏幕。此选择只保存在当前查看设备上。
      </Text>
      {settings.status === "ready" ? (
        <>
          {hosts.map((h) => (
            <Button
              key={h.serverId}
              colors={colors}
              label={h.label}
              selected={settings.values.localHostId === h.serverId}
              disabled={settings.saving}
              onPress={() =>
                void settings.save(
                  { localHostId: h.serverId },
                  settings.revision,
                )
              }
            />
          ))}
          <Button
            colors={colors}
            label="本设备不在列表中"
            selected={settings.values.localHostId === null}
            disabled={settings.saving}
            onPress={() =>
              void settings.save({ localHostId: null }, settings.revision)
            }
          />
          {settings.saveError && (
            <Text style={{ color: colors.statusDanger }}>
              {settings.saveError}
            </Text>
          )}
        </>
      ) : settings.status === "loading" ? (
        <Text style={{ color: colors.foregroundMuted }}>正在读取本机设置…</Text>
      ) : (
        <>
          <Text style={{ color: colors.statusDanger }}>{settings.error}</Text>
          <Button
            colors={colors}
            label="重试"
            onPress={() => void settings.reload()}
          />
          {settings.status === "invalid" && (
            <Button
              colors={colors}
              label="重设本机选择"
              onPress={() => void settings.reset()}
            />
          )}
        </>
      )}
    </View>
  );
}
function HostSettings({
  host,
  colors,
}: {
  host: PluginSurfaceProps["host"];
  colors: Colors;
}) {
  const cache = useQueryClient();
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
      await cache.invalidateQueries({ queryKey: ["relay.sources", host.id] });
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

const styles = StyleSheet.create({
  notice: { padding: 18, borderRadius: 12, gap: 8 },
  name: { fontWeight: "600", fontSize: 14 },
  tools: { flexDirection: "row", alignItems: "center", gap: 10 },
});
