import { useRef, useState, useEffect } from "react";
import { View, Text } from "react-native";
import { useRpc, useSubscription } from "@getpaseo/plugin/client";
import {
  HtmlFrame,
  copyText,
  type HtmlFrameHandle,
} from "@getpaseo/plugin/client/ui";
import { stream, batch, clipboard } from "../shared/desktop";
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
  onLease: (lease: string, clipboard: boolean) => void;
  failed: (s: string) => void;
}) {
  const s = useSubscription(stream, { id, control, preview }, (v) => {
    if (v instanceof Uint8Array)
      frame.current?.postMessage({ bytes: base64(v) });
    else {
      onLease(v.lease, v.clipboard === true);
      frame.current?.postMessage({
        open: true,
        clipboard: v.clipboard === true,
      });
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
    transfer = useRpc(clipboard),
    clipboardLease = useRef<string | null>(null),
    queue = useRef<ReturnType<typeof relayQueue> | null>(null);
  useEffect(
    () => () => {
      clipboardLease.current = null;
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
          onLease={(lease, enabled) => {
            clipboardLease.current =
              control && !preview && enabled ? lease : null;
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
              clipboardLease.current = null;
              set(false);
            } else if (
              m &&
              typeof m === "object" &&
              "clipboardOp" in m &&
              "id" in m &&
              typeof m.id === "number"
            ) {
              const lease = clipboardLease.current;
              if (!lease) return;
              const { id, clipboardOp } = m;
              const text = "text" in m ? m.text : undefined;
              void (async () => {
                try {
                  let result = "";
                  if (clipboardOp === "read")
                    result = await transfer({ lease });
                  else if (
                    typeof text === "string" &&
                    text.length <= 256 * 1024 &&
                    clipboardOp === "write"
                  )
                    await transfer({ lease, text });
                  else if (
                    typeof text === "string" &&
                    text.length <= 256 * 1024 &&
                    clipboardOp === "copy"
                  )
                    await copyText(text);
                  else throw Error("Invalid clipboard operation");
                  if (clipboardLease.current === lease)
                    frame.current?.postMessage({
                      clipboardReply: id,
                      ok: true,
                      text: result,
                    });
                } catch {
                  if (clipboardLease.current === lease)
                    frame.current?.postMessage({
                      clipboardReply: id,
                      ok: false,
                    });
                }
              })();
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
