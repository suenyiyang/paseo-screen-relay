// Run at installation, not in a viewer session. Never provision system packages here.
import { readFileSync, writeFileSync, copyFileSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
const pkg = new URL("../node_modules/screen-relay/", import.meta.url);
const { version } = JSON.parse(readFileSync(new URL("package.json", pkg)));
if (version !== "0.2.0")
  throw Error("Review the transport shim before upgrading screen-relay");
const assets = join(
  homedir(),
  ".local",
  "share",
  "paseo-screen-relay",
  version,
  "viewer",
);
mkdirSync(assets, { recursive: true, mode: 0o700 });
copyFileSync(
  new URL("engine-guardian.cjs", import.meta.url),
  join(assets, "engine-guardian.cjs"),
);
for (const f of ["index.html", "viewer.js"])
  copyFileSync(new URL("dist/viewer/" + f, pkg), join(assets, f));
const page = readFileSync(join(assets, "index.html"), "utf8"),
  js = readFileSync(join(assets, "viewer.js"), "utf8"),
  shim = readFileSync(new URL("socket-shim.js", import.meta.url), "utf8");
if (!page.includes('<script src="viewer.js"></script>'))
  throw Error("Unexpected upstream HTML");
const html = page.replace(
  '<script src="viewer.js"></script>',
  () =>
    "<script>{" +
    shim +
    "\n" +
    js.replace(/<\/script/gi, "<\\/script") +
    "\n}</script>",
);
const mobileScript = readFileSync(
  new URL("mobile-viewer.js", import.meta.url),
  "utf8",
);
const mobileMarkup = readFileSync(
  new URL("mobile-viewer.html", import.meta.url),
  "utf8",
);
const clipboardScript = readFileSync(
  new URL("clipboard-viewer.js", import.meta.url),
  "utf8",
);
// A single reviewed hook into the pinned viewer's input/geometry helpers.
const mobileHook = "  watchDpr();";
if (js.split(mobileHook).length !== 2)
  throw Error("Unexpected viewer initialization");
writeFileSync(
  new URL("../client/viewer.generated.ts", import.meta.url),
  "// Generated from the pinned Apache-2.0 screen-relay viewer. Do not edit.\nexport const html = " +
    JSON.stringify(html) +
    `;\nexport const mobile = ${JSON.stringify({ hook: mobileHook, script: mobileScript, markup: mobileMarkup, clipboardScript })};\n`,
);
