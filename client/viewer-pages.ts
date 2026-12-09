import { html } from "./viewer.generated.ts";

// The outer UI owns mode changes: each change gets a new frame and daemon lease.
export const watchPage = html.replace(
  "</head>",
  '<style>[data-action="control"]{display:none!important}</style></head>',
);
export const controlPage = watchPage.replace(
  "#scope=watch&transport=ws",
  "#scope=control&transport=ws",
);

// Pace only the pinned viewer's presenter. Keep its decoder and ACK path:
// at each tick it draws the newest due frame and acknowledges superseded ones.
export const previewPage = watchPage
  .replace("<body>", "<body inert>")
  .replace(
    "</head>",
    "<style>#toolbar,.pills{display:none!important}</style></head>",
  )
  .replace("requestAnimationFrame(present)", "setTimeout(present, 200)")
  .replace("cancelAnimationFrame(frameHandle)", "clearTimeout(frameHandle)")
  .replace("function oversampled() {", "function oversampled() { return true;");
