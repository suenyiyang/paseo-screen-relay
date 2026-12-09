import { defineRpc, defineSubscription } from "@getpaseo/plugin";
import { z } from "zod";
export const source = z.object({
  id: z.string(),
  label: z.string(),
  control: z.boolean(),
});
export type Source = z.infer<typeof source>;
export const catalog = defineRpc({
  name: "desktop.sources",
  input: z.object({}),
  output: z.object({ sources: z.array(source), warnings: z.array(z.string()) }),
});
export const live = defineSubscription({
  name: "desktop.live",
  input: z.object({ id: z.string().max(256) }),
  event: z.union([z.instanceof(Uint8Array), z.object({ lease: z.string() })]),
});
const unit = z.number().finite().min(0).max(1);
export const gesture = defineRpc({
  name: "desktop.gesture",
  input: z.object({
    lease: z.string().uuid(),
    x: unit,
    y: unit,
    endX: unit,
    endY: unit,
  }),
  output: z.boolean(),
});
