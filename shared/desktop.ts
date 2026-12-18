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
const flags = z
  .object({ allowInput: z.boolean(), allowClipboard: z.boolean() })
  .strict();
const policy = flags.extend({ editable: z.boolean() });
export const getPolicy = defineRpc({
  name: "relay.get-policy",
  input: z.object({}),
  output: policy,
});
export const setPolicy = defineRpc({
  name: "relay.set-policy",
  input: z.object({ expected: flags, next: flags }).strict(),
  output: policy,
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
    z.object({ lease: z.string().uuid(), clipboard: z.boolean().optional() }),
  ]),
});
// Screen Relay's text-only clipboard limit (also enforced in UTF-8 bytes on the host).
export const clipboard = defineRpc({
  name: "relay.clipboard",
  input: z.object({
    lease: z.string().uuid(),
    text: z
      .string()
      .max(256 * 1024)
      .optional(),
  }),
  output: z.string().max(256 * 1024),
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
