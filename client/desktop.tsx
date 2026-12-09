import { useState, useRef } from "react";
import { View, Text, Pressable, ScrollView } from "react-native";
import { useQuery } from "@tanstack/react-query";
import {
  useRpc,
  useSubscription,
  type PluginScreenProps,
} from "@getpaseo/plugin/client";
import { HtmlFrame, type HtmlFrameHandle } from "@getpaseo/plugin/client/ui";
import { catalog, gesture, live, type Source } from "../shared/desktop";
import { player, base64 } from "./player";
function Button({
  label,
  color,
  action,
}: {
  label: string;
  color: string;
  action: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={action}
      style={{ padding: 10 }}
    >
      <Text style={{ color, fontWeight: "600" }}>{label}</Text>
    </Pressable>
  );
}
function Viewer({
  s,
  color,
  close,
}: {
  s: Source;
  color: string;
  close: () => void;
}) {
  const frame = useRef<HtmlFrameHandle>(null),
    ready = useRef(false),
    sending = useRef(false),
    last = useRef(0),
    lease = useRef("");
  const [control, setControl] = useState(false),
    [err, error] = useState("");
  const input = useRpc(gesture);
  const stream = useSubscription(live, { id: s.id }, (event) => {
    if (!(event instanceof Uint8Array)) {
      lease.current = event.lease;
      return;
    }
    if (!ready.current || sending.current) return;
    sending.current = true;
    frame.current?.postMessage(base64(event));
  });
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
        <Button label="← Stop / displays" color={color} action={close} />
        {s.control && (
          <Button
            label={control ? "Disable control" : "Enable control"}
            color={color}
            action={() => setControl(!control)}
          />
        )}
      </View>
      <Text style={{ color }}>
        {s.label} · {stream.status} · {control ? "tap or drag" : "view only"}
      </Text>
      {(err || stream.status === "error") && (
        <Text style={{ color }}>
          {err || (stream.status === "error" ? stream.error.message : "")}
        </Text>
      )}
      <HtmlFrame
        ref={frame}
        fill
        autoHeight={false}
        html={player}
        onError={(e) => error(e.message)}
        onMessage={(m) => {
          if (m === "ready") {
            ready.current = true;
            sending.current = false;
          } else if (m === "shown") {
            sending.current = false;
            last.current = Date.now();
          } else if (m === "decode-error") {
            sending.current = false;
            error("JPEG decoder rejected frame");
          } else if (
            control &&
            stream.status === "live" &&
            Date.now() - last.current < 2000 &&
            lease.current &&
            m &&
            typeof m === "object" &&
            "points" in m &&
            Array.isArray(m.points) &&
            m.points.length === 4 &&
            m.points.every((n) => typeof n === "number" && n >= 0 && n <= 1)
          ) {
            const [x, y, endX, endY] = m.points;
            void input({ lease: lease.current, x, y, endX, endY }).catch((e) =>
              error(String(e)),
            );
          }
        }}
      />
    </View>
  );
}
export function Desktop({ theme }: PluginScreenProps) {
  const list = useRpc(catalog),
    q = useQuery({
      queryKey: ["desktop.sources"],
      queryFn: () => list({}),
      retry: false,
    });
  const [s, select] = useState<Source | null>(null),
    color = theme.colors.foreground;
  return (
    <View
      style={{ flex: 1, backgroundColor: theme.colors.surface0, padding: 8 }}
    >
      {!HtmlFrame ? (
        <Text style={{ color }}>Update the Paseo app to use HtmlFrame.</Text>
      ) : s ? (
        <Viewer key={s.id} s={s} color={color} close={() => select(null)} />
      ) : (
        <ScrollView>
          <Text style={{ color, fontSize: 20 }}>Shared displays</Text>
          <Button
            label="Refresh display list"
            color={color}
            action={() => {
              void q.refetch();
            }}
          />
          {q.isPending && <Text style={{ color }}>Loading…</Text>}
          {q.error && <Text style={{ color }}>{q.error.message}</Text>}
          {q.data?.warnings.map((t) => (
            <Text key={t} style={{ color }}>
              {t}
            </Text>
          ))}
          {q.data?.sources.map((v) => (
            <Button
              key={v.id}
              label={v.label}
              color={color}
              action={() => select(v)}
            />
          ))}
        </ScrollView>
      )}
    </View>
  );
}
