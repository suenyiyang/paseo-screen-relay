import { html, mobile } from "./viewer.generated.ts";

// The outer UI owns mode changes: each change gets a new frame and daemon lease.
const basePage = html.replace(
  "</head>",
  '<style>[data-action="control"]{display:none!important}#clipboard-panel{max-width:92vw;flex-wrap:wrap}</style></head>',
);
export const watchPage = basePage
  .replace('<main id="stage">', () => mobile.markup + '<main id="stage">')
  .replace(mobile.hook, () => mobile.hook + "\n" + mobile.script);
export const controlPage = watchPage
  .replace("#scope=watch&transport=ws", "#scope=control&transport=ws")
  // Adapt the pinned viewer, preserving the shim's window.navigator read fallback.
  .replaceAll("navigator.clipboard", "viewerClipboard")
  .replace(mobile.hook, () => mobile.hook + "\n" + mobile.clipboardScript);

// Pace only the pinned viewer's presenter. Keep its decoder and ACK path:
// at each tick it draws the newest due frame and acknowledges superseded ones.
export const previewPage = basePage
  .replace("<body>", "<body inert>")
  .replace(
    "</head>",
    "<style>#toolbar,.pills{display:none!important}</style></head>",
  )
  .replace("requestAnimationFrame(present)", "setTimeout(present, 200)")
  .replace("cancelAnimationFrame(frameHandle)", "clearTimeout(frameHandle)")
  .replace("function oversampled() {", "function oversampled() { return true;");
