import type { PluginServerContext } from "@getpaseo/plugin/server";
import { catalog, stream, ack, batch } from "./shared/desktop";
import { watch, acknowledge } from "./server/watch";
import { host } from "./server/host";
export default function contribute(server: PluginServerContext) {
  server.handle(catalog, async () => {
    const { sources, allowInput } = await host();
    return sources.map(({ id, label }) => ({
      id,
      label,
      canControl: allowInput,
      canPreview: id !== "mac-virtual",
    }));
  });
  server.handle(stream, ({ id, control, preview }, { signal, push }) =>
    watch(id, signal, push, control, preview),
  );
  server.handle(ack, ({ lease, packet }) => acknowledge(lease, packet));
  server.handle(batch, ({ lease, packets }) =>
    packets.every((p) => acknowledge(lease, p)),
  );
  return () => {};
}
