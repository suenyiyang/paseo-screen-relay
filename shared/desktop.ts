import { defineRpc, defineSubscription } from "@getpaseo/plugin";
import { z } from "zod";
export const catalog = defineRpc({
  name: "relay.sources",
  input: z.object({}),
  output: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      canControl: z.boolean(),
      canPreview: z.boolean().optional(),
    }),
  ),
});
// No caller-supplied network destination or payload. Configure on an awake LAN peer.
export const wakeInfo = defineRpc({
  name: "relay.wake-info",
  input: z.object({}),
  output: z.string().nullable(),
});
export const wake = defineRpc({
  name: "relay.wake",
  input: z.object({}),
  output: z.boolean(),
});
export const stream = defineSubscription({
  name: "relay.watch",
  input: z.object({
    id: z.string().max(128),
    control: z.boolean().default(false),
    preview: z.boolean().default(false),
  }),
  event: z.union([
    z.instanceof(Uint8Array),
    z.object({ lease: z.string().uuid() }),
  ]),
});
const packet = z.array(z.number().int().min(0).max(255)).min(20).max(36);
export const batch = defineRpc({
  name: "relay.batch",
  input: z.object({
    lease: z.string().uuid(),
    packets: z.array(packet).min(1).max(32),
  }),
  output: z.boolean(),
});
export const ack = defineRpc({
  name: "relay.ack",
  input: z.object({
    lease: z.string().uuid(),
    packet,
  }),
  output: z.boolean(),
});
