# Paseo Remote Desktop · MVP

Pick **Remote Desktop → host → display**. The screen runs on phone and desktop using Paseo HtmlFrame. It subscribes to continuously produced MJPEG, not a request per gesture. A frame is at most 1280 pixels wide; target 10 fps (not guaranteed). The frame page has no network allowlist. Frames are not saved. Leaving the viewer releases the subscription and stops the capture process. Each selected display gets its own subscription; this version switches between displays, it does not show a simultaneous mosaic.

## Try without exposing a desktop

On each intended daemon: Paseo daemon 0.20.2+, viewer app 0.20.0+ (0.20.0 mobile playback pending device verification), Node 22.18+/24 for development. FFmpeg with lavfi/MJPEG for the demo and x11grab for Linux desktop capture; it must be on the **daemon's** PATH.

1. In this checkout run `npm ci && npm run typecheck && npm test`.
2. With trusted plugins enabled, run `paseo plugin install "$PWD"`. Reload after edits with `paseo plugin reload paseo-remote-desktop`.
3. Choose **Test pattern**. It animates even with no input. Select **Stop / displays** when done.

## Share real screens (explicit opt-in)

Only do this on hosts and sessions you are permitted to share. Any Paseo client authorized to use this plugin on the daemon can view an enabled display. There is no separate per-device ACL. Do not use on a daemon accessible to untrusted clients. Configure **on the capture host**, not the viewing device. Store the file at `~/.config/paseo-remote-desktop/config.json` (directory mode 700, file mode 600). No config means demo only.

**Linux X11 / xrdp** — list each approved session DISPLAY and optionally the path to its existing user-owned Xauthority. Do not copy cookie values, change X server access controls, or start another login session. Needs xrandr; xdotool only for input. Example (replace paths and displays):

```json
{
  "sessions": [
    { "display": ":10.0", "authority": "/home/YOU/.Xauthority" },
    { "display": ":11.0" }
  ],
  "allowInput": false
}
```

Each RandR monitor in these sessions appears as a separate target. Unreachable sessions show a warning. Wayland, other users' sessions and hidden virtual workspaces are not captured. The daemon needs local access to the graphical session; a container is not a substitute for the session owner.

**macOS 13+** — experimental host helper. Build locally on the Mac with Xcode tools, from this checkout:

```sh
mkdir -p bin
xcrun swiftc -parse-as-library -O native/mac/Desktop.swift -o bin/desktop-helper
```

Use a stable binary path and your organization's approved signing / Screen Recording authorization procedure. Run the helper's `list` locally as the logged-in GUI user first; TCC may attribute the grant differently when launched by the daemon. Configure `{"macHelper":"/ABSOLUTE/PATH/bin/desktop-helper","allowInput":false}`. Each active display's current Space is shareable, not all hidden Spaces. Input additionally requires Accessibility permission. Locked, protected or sleeping displays may not be available. A Mac used **only as a viewer** needs none of these capture permissions or helpers.

**Input:** opt in with `allowInput: true` on the host and select **Enable control** in the viewer. Tap/click sends a primary click; dragging commits a start-to-end drag on release. No keyboard, clipboard, audio, right-click or live pointer tracking in v0.1. Only one outstanding gesture per stream. The server rechecks the display and policy for each gesture. Do not use it for passwords or protected consent dialogs.

**Stop sharing:** stop the view or disable the plugin for immediate revocation of all active streams. Editing the file changes the catalog and input authorization; it does **not** terminate an existing viewer. Do not rely on app backgrounding to stop a view.

## Acceptance checklist

- Animate the demo via Devbox direct from desktop and phone. Stop and verify capture exits.
- Enable one authorized X session; compare its physical outputs to the list and test click and drag in a disposable window.
- On Mac, build helper, authorize, then view each screen over the existing relay. Compare latency/agent responsiveness with and without streaming. Test portrait/landscape and dark mode.
- Remove permission, disconnect, change screen geometry, stop/reload the plugin. Verify no control applies to a stale display.

The Linux CI-style tests use synthetic media only; they do not establish phone/relay performance or macOS TCC behavior.
