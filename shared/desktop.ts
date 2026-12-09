import { defineRpc, defineSubscription } from "@getpaseo/plugin";
import { z } from "zod";
export const catalog = defineRpc({
  name: "relay.sources",
  input: z.object({}),
  output: z.array(z.object({ id: z.string(), label: z.string() })),
});
export const stream = defineSubscription({
  name: "relay.watch",
  input: z.object({ id: z.string().max(128) }),
  event: z.union([
    z.instanceof(Uint8Array),
    z.object({ lease: z.string().uuid() }),
  ]),
});
export const ack = defineRpc({
  name: "relay.ack",
  input: z.object({
    lease: z.string().uuid(),
    packet: z.array(z.number().int().min(0).max(255)).min(20).max(24),
  }),
  output: z.boolean(),
});
