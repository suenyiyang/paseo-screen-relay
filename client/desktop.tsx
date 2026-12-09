import { useRef, useState, useEffect } from "react";
import { View, Text, Pressable, ScrollView } from "react-native";
import { useQuery } from "@tanstack/react-query";
import {
  useRpc,
  useSubscription,
  type PluginScreenProps,
} from "@getpaseo/plugin/client";
import { HtmlFrame, type HtmlFrameHandle } from "@getpaseo/plugin/client/ui";
import { catalog, stream, batch } from "../shared/desktop";
import { html } from "./viewer.generated";
import { relayQueue } from "./relay-queue";
import { base64 } from "./base64";
// Mode is selected before connecting; leave the view to relinquish it.
const controlPage = html
  .replace("#scope=watch&transport=ws", "#scope=control&transport=ws")
  .replace(
    "</head>",
    '<style>[data-action="control"]{display:none!important}</style></head>',
  );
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
  control,
  frame,
  onLease,
  failed,
}: {
  id: string;
  control: boolean;
  frame: React.RefObject<HtmlFrameHandle | null>;
  onLease: (lease: string) => void;
  failed: (s: string) => void;
}) {
  const s = useSubscription(stream, { id, control }, (v) => {
    if (v instanceof Uint8Array)
      frame.current?.postMessage({ bytes: base64(v) });
    else {
      onLease(v.lease);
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
  control,
  close,
  color,
}: {
  id: string;
  control: boolean;
  close: () => void;
  color: string;
}) {
  const frame = useRef<HtmlFrameHandle>(null),
    send = useRpc(batch),
    queue = useRef<ReturnType<typeof relayQueue> | null>(null);
  useEffect(
    () => () => {
      queue.current?.close();
    },
    [],
  );
  const [connected, set] = useState(false),
    [err, fail] = useState("");
  return (
    <View style={{ flex: 1 }}>
      <Link
        title={
          control
            ? "← Release control / displays"
            : "← Stop / displays · read only"
        }
        color={color}
        act={close}
      />
      {!!err && <Text style={{ color }}>{err}</Text>}
      {connected && !err && (
        <Pipe
          id={id}
          control={control}
          frame={frame}
          onLease={(lease) => {
            queue.current?.close();
            queue.current = relayQueue(
              (packets) => send({ lease, packets }),
              fail,
            );
          }}
          failed={fail}
        />
      )}
      <HtmlFrame
        ref={frame}
        fill
        autoHeight={false}
        html={control ? controlPage : html}
        onError={(e) => fail(e.message)}
        onMessage={(m) => {
          if (m === "connect") set(true);
          else if (m === "disconnect") {
            queue.current?.close();
            queue.current = null;
            set(false);
          } else if (
            m &&
            typeof m === "object" &&
            "ack" in m &&
            Array.isArray(m.ack)
          ) {
            queue.current?.enqueue(m.ack as number[]);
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
    [control, setControl] = useState(false),
    color = theme.colors.foreground;
  return (
    <View
      style={{ flex: 1, padding: 8, backgroundColor: theme.colors.surface0 }}
    >
      {id ? (
        <Viewer
          key={id}
          id={id}
          control={control}
          close={() => select("")}
          color={color}
        />
      ) : (
        <ScrollView>
          <Text style={{ color }}>Screen Relay · shared desktops</Text>
          <Link
            title="Refresh displays"
            act={() => void q.refetch()}
            color={color}
          />
          {q.error && <Text style={{ color }}>{q.error.message}</Text>}
          {(q.error || q.data?.length === 0) && (
            <Text selectable style={{ color }}>
              Host setup: on the capture computer, open a terminal as the
              signed-in desktop user who runs Paseo. Find the plugin DIRECTORY
              with `paseo plugin ls`, change to it, then run `node
              scripts/setup-host.mjs`. On headless Linux, SSH in as the daemon
              user and set DISPLAY and XAUTHORITY for your running X11 desktop.
              Setup does not create a desktop. Review and approve in the
              terminal, then refresh displays here. Do not run the wizard with
              sudo.
            </Text>
          )}
          {q.data?.map((s) => (
            <View key={s.id}>
              <Link
                title={"View · " + s.label}
                act={() => {
                  setControl(false);
                  select(s.id);
                }}
                color={color}
              />
              {s.canControl && (
                <Link
                  title={"Control desktop · " + s.label}
                  act={() => {
                    setControl(true);
                    select(s.id);
                  }}
                  color={color}
                />
              )}
            </View>
          ))}
        </ScrollView>
      )}
    </View>
  );
}
