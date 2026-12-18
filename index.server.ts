import type { PluginServerContext } from "@getpaseo/plugin/server";
import { target, wakeHost } from "./server/wake";
import {
  catalog,
  getPolicy,
  setPolicy,
  stream,
  ack,
  batch,
  clipboard,
  wakeInfo,
  wake,
} from "./shared/desktop";
import { watch, acknowledge, accessClipboard } from "./server/watch";
import { host } from "./server/host";
import { readPolicy, writePolicy } from "./server/policy";
export default function contribute(server: PluginServerContext) {
  server.handle(getPolicy, () => readPolicy());
  server.handle(setPolicy, (input) => writePolicy(input));
  server.handle(wakeInfo, async () => (await target())?.label ?? null);
  server.handle(wake, () => wakeHost());
  server.handle(catalog, async () => {
    const { sources, allowInput } = await host();
    return sources.map(({ id, label }) => ({
      id,
      label,
      canControl: allowInput,
      canPreview: id !== "mac-virtual" && !id.startsWith("curtain-"),
    }));
  });
  server.handle(stream, ({ id, control, preview }, { signal, push }) =>
    watch(id, signal, push, control, preview),
  );
  server.handle(clipboard, ({ lease, text }) => accessClipboard(lease, text));
  server.handle(ack, ({ lease, packet }) => acknowledge(lease, packet));
  server.handle(batch, ({ lease, packets }) =>
    packets.every((p) => acknowledge(lease, p)),
  );
  return () => {};
}
