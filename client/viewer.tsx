import { useRef, useState, useEffect } from "react";
import { View, Text } from "react-native";
import { useRpc, useSubscription } from "@getpaseo/plugin/client";
import { HtmlFrame, type HtmlFrameHandle } from "@getpaseo/plugin/client/ui";
import { stream, batch } from "../shared/desktop";
import { watchPage, controlPage, previewPage } from "./viewer-pages";
import { relayQueue } from "./relay-queue";
import { base64 } from "./base64";
function Pipe({
  id,
  control,
  preview,
  frame,
  onLease,
  failed,
}: {
  id: string;
  control: boolean;
  preview: boolean;
  frame: React.RefObject<HtmlFrameHandle | null>;
  onLease: (lease: string) => void;
  failed: (s: string) => void;
}) {
  const s = useSubscription(stream, { id, control, preview }, (v) => {
    if (v instanceof Uint8Array)
      frame.current?.postMessage({ bytes: base64(v) });
    else {
      onLease(v.lease);
      frame.current?.postMessage("open");
    }
  });
  const error = s.status === "error" ? s.error.message : null;
  useEffect(() => {
    if (error) failed(error);
  }, [error, failed]);
  return null;
}

export function Viewer({
  id,
  control,
  preview = false,
  color,
}: {
  id: string;
  control: boolean;
  preview?: boolean;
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
      {!!err && <Text style={{ color }}>{err}</Text>}
      {connected && !err && (
        <Pipe
          id={id}
          control={control}
          preview={preview}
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
      {!err && (
        <HtmlFrame
          ref={frame}
          fill
          autoHeight={false}
          html={preview ? previewPage : control ? controlPage : watchPage}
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
      )}
    </View>
  );
}
