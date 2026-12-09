// Trusted inline page in Paseo HtmlFrame; no network, cookies or external assets.
export const player = `<style>*{box-sizing:border-box}html,body{margin:0;background:#151515;width:100%;height:100%;display:grid;place-items:center;overflow:hidden}img{display:block;max-width:100%;max-height:100%;width:auto;height:auto;touch-action:none;user-select:none;-webkit-user-drag:none}</style><img id="screen" draggable="false" alt="Waiting for live desktop"><script>
const img=document.getElementById('screen'),send=m=>parent.postMessage(m,'*');let start=null;
window.addEventListener('message',e=>{if(e.source!==parent||typeof e.data!=='string')return;img.onload=()=>send('shown');img.onerror=()=>send('decode-error');img.src='data:image/jpeg;base64,'+e.data;});
const pos=e=>{const r=img.getBoundingClientRect();return [Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))]};
img.onpointerdown=e=>{if(!e.isPrimary||e.button!==0)return;img.setPointerCapture(e.pointerId);start=pos(e)};img.onpointercancel=()=>start=null;img.onpointerup=e=>{if(!start||!e.isPrimary)return;send({points:[...start,...pos(e)]});start=null};send('ready');</script>`;
// The plugin transport is binary. Only the final HtmlFrame JSON bridge needs base64.
export function base64(b: Uint8Array) {
  const chars =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let out = "";
  for (let i = 0; i < b.length; i += 3) {
    const v = (b[i] << 16) | ((b[i + 1] || 0) << 8) | (b[i + 2] || 0);
    out +=
      chars[v >>> 18] +
      chars[(v >>> 12) & 63] +
      (i + 1 < b.length ? chars[(v >>> 6) & 63] : "=") +
      (i + 2 < b.length ? chars[v & 63] : "=");
  }
  return out;
}
