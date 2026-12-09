import { useRef, useState } from "react";
import { View, Text, Pressable, ScrollView } from "react-native";
import { useQuery } from "@tanstack/react-query";
import {
  useRpc,
  useSubscription,
  type PluginScreenProps,
} from "@getpaseo/plugin/client";
import { HtmlFrame, type HtmlFrameHandle } from "@getpaseo/plugin/client/ui";
import { catalog, stream, ack } from "../shared/desktop";
import { html } from "./viewer.generated";
import { base64 } from "./base64";
function Link({
  title,
  act,
  color,
}: {
  title: string;
  act: () => void;
  color: string;
}) {
  return (
    <Pressable accessibilityRole="button" onPress={act} style={{ padding: 10 }}>
      <Text style={{ color }}>{title}</Text>
    </Pressable>
  );
}
function Pipe({
  id,
  frame,
  lease,
  failed,
}: {
  id: string;
  frame: React.RefObject<HtmlFrameHandle | null>;
  lease: React.RefObject<string>;
  failed: (s: string) => void;
}) {
  const s = useSubscription(stream, { id }, (v) => {
    if (v instanceof Uint8Array)
      frame.current?.postMessage({ bytes: base64(v) });
    else {
      lease.current = v.lease;
      frame.current?.postMessage("open");
    }
  });
  return s.status === "error" ? (
    <Text style={{ color: "#df6666" }} onPress={() => failed(s.error.message)}>
      {s.error.message}
    </Text>
  ) : null;
}
function Viewer({
  id,
  close,
  color,
}: {
  id: string;
  close: () => void;
  color: string;
}) {
  const frame = useRef<HtmlFrameHandle>(null),
    lease = useRef(""),
    send = useRpc(ack),
    tail = useRef(Promise.resolve());
  const [connected, set] = useState(false),
    [err, fail] = useState("");
  return (
    <View style={{ flex: 1 }}>
      <Link
        title="← Stop / displays · Screen Relay · read only"
        color={color}
        act={close}
      />
      {!!err && <Text style={{ color }}>{err}</Text>}
      {connected && !err && (
        <Pipe id={id} frame={frame} lease={lease} failed={fail} />
      )}
      <HtmlFrame
        ref={frame}
        fill
        autoHeight={false}
        html={html}
        onError={(e) => fail(e.message)}
        onMessage={(m) => {
          if (m === "connect") set(true);
          else if (m === "disconnect") {
            lease.current = "";
            set(false);
          } else if (
            m &&
            typeof m === "object" &&
            "ack" in m &&
            Array.isArray(m.ack) &&
            lease.current
          ) {
            const payload = { lease: lease.current, packet: m.ack as number[] };
            tail.current = tail.current
              .then(async () => {
                if (lease.current === payload.lease && !(await send(payload)))
                  throw Error("Stream expired");
              })
              .catch((e) => fail(String(e)));
          }
        }}
      />
    </View>
  );
}
export function Desktop({ theme }: PluginScreenProps) {
  const rpc = useRpc(catalog),
    q = useQuery({
      queryKey: ["relay.sources"],
      queryFn: () => rpc({}),
      retry: false,
    }),
    [id, select] = useState(""),
    color = theme.colors.foreground;
  return (
    <View
      style={{ flex: 1, padding: 8, backgroundColor: theme.colors.surface0 }}
    >
      {id ? (
        <Viewer key={id} id={id} close={() => select("")} color={color} />
      ) : (
        <ScrollView>
          <Text style={{ color }}>Screen Relay · shared desktops</Text>
          <Link
            title="Refresh displays"
            act={() => void q.refetch()}
            color={color}
          />
          {q.error && <Text style={{ color }}>{q.error.message}</Text>}
          {q.data?.length === 0 && (
            <Text style={{ color }}>
              No desktop shared. Enable a host session in config.json.
            </Text>
          )}
          {q.data?.map((s) => (
            <Link
              key={s.id}
              title={s.label}
              act={() => select(s.id)}
              color={color}
            />
          ))}
        </ScrollView>
      )}
    </View>
  );
}
