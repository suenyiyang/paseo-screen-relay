import type { PluginServerContext } from "@getpaseo/plugin/server";
import { catalog, stream, ack } from "./shared/desktop";
import { watch, acknowledge } from "./server/watch";
import { host } from "./server/host";
export default function contribute(server: PluginServerContext) {
  server.handle(catalog, async () =>
    (await host()).sources.map(({ id, label }) => ({ id, label })),
  );
  server.handle(stream, ({ id }, { signal, push }) => watch(id, signal, push));
  server.handle(ack, ({ lease, packet }) => acknowledge(lease, packet));
  return () => {};
}
