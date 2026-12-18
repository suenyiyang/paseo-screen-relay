import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

// Missing = not chosen yet; null = this device isn't a capture host.
export const viewerDevice = defineSettings({
  id: "viewer-device",
  scope: "device",
  version: 1,
  schema: z.object({ localHostId: z.string().min(1).nullable().optional() }),
});

export function hostVisibility(
  selected: string,
  local: string | null | undefined,
) {
  if (local === undefined) return "choose";
  return local === selected ? "local" : "remote";
}
