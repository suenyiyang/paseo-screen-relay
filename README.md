# paseo-screen-relay

This replaces the original Motion JPEG implementation. No custom screen capture, JPEG fallback, Swift helper, xdotool or H.264 decoder. Use the selected host's sidebar → Remote Desktop → display; Stop releases the stream.

**Architecture.** Screen Relay 0.2.0's native engine → authenticated WebSocket on a random loopback port → Paseo binary subscription → sandboxed HtmlFrame → pinned upstream viewer JS with a mobile input adapter. A small lexical WebSocket adapter replaces the viewer's network socket. NSL1 ACKs and, on a control lease only, native input records go back over a lease-scoped RPC, after the real viewer draws or drops a frame. Engine credentials never enter the client. A JSON/base64 copy is required only across the final HtmlFrame bridge. No new client-facing listener. The directory automatically plays read-only previews (three desktops per page, at most three preview engines per host). Previews use the engine’s 10 fps minimum, a 1 Mbps bitrate cap, and a 5 fps presenter. Folding the gallery or opening a desktop stops its directory previews. Full sessions retain 30 fps. Each stream starts its own engine, up to four total. Not a general-purpose proxy. View is always read-only. With host opt-in (`"allowInput":true`), select **Control desktop** to use upstream pointer and keyboard input. One controller per display. Use the in-session mode button to request control or return to watching without leaving the desktop; switching reconnects with a new lease. Returning to the directory releases the session. Disable/reload the plugin to revoke current sessions immediately. No audio, WebRTC or SSH. Do not enable on daemons accessible to untrusted people.

**Phone gestures.** In **Control desktop**, the bottom **Touch / Trackpad** button switches between tapping/dragging directly on the desktop and sliding one finger to move a relative cursor (tap to click). Slide two fingers vertically or horizontally to scroll the remote window. Pinch to zoom the local view up to 4×; move the pinch midpoint to reposition it or tap **Fit** to reset. In **View**, pinch to zoom and drag to pan without sending input. To type, click the remote field first, tap **Keyboard**, compose with your phone's input method and tap **Send text**. **⌫** and **Enter ↵** act on the remote field. Tap **Keyboard** again to close the editor. Remote fields are pixels, so focusing one does not automatically pop up the keyboard.

**Host settings.** Open **Remote Desktop → 主机设置** (gear) on the selected host to inspect keyboard/mouse control and text clipboard permissions. To allow **all trusted clients of this daemon** to edit these two flags, run `node scripts/setup-host.mjs --allow-ui-settings` once in the plugin directory on the capture host, as the daemon user. Choose **重新读取**, adjust the switches and choose **保存权限**. The UI updates only `allowInput` and `allowClipboard` in `~/.config/paseo-remote-desktop/config.json`; direct file edits remain supported. No displays are approved by this operation. Permissions apply to new sessions; disconnect existing sessions or reload the plugin to revoke them immediately. `--deny-ui-settings` makes the UI read-only again without changing the saved flags.

**Text clipboard (optional).** Enable both switches under **主机设置**, then reconnect in **Control desktop** mode. With the remote canvas focused, paste local text with Ctrl/Cmd+V; remote clipboard changes are copied back when the viewing app permits it. If automatic clipboard access is blocked, open the viewer toolbar → **Clipboard**: **Show remote text** lets you copy the selected text yourself; paste into the field and choose **Send entered text** to set the remote clipboard, then paste in the remote app. Plain text only, up to 256 KiB (UTF-8). Watch sessions and previews cannot access the clipboard. A display can share its OS clipboard with other displays in the same login session; only enable this for trusted controllers.

**Installation.** Daemon 0.20.2+, app 0.20.0+ with H.264 WebCodecs and HtmlFrame, Node 22.18+/24. Install the plugin on each **capture** host (not every viewing device). Git/registry installs use the pinned npm package and prepare viewer assets during installation. Path installs: run `npm ci && node scripts/prepare-relay.mjs && npm run typecheck && npm test` before `paseo plugin install "$PWD"`. A viewing-only machine does not need a native engine.

**Exclude this device.** On first opening Remote Desktop in a desktop app or browser, select the host that runs on this device, or **本设备不在列表中** if it is only a viewer. Paseo does not expose an automatic local-host ID to plugins. The choice is saved on this viewer, not on the capture host. Use **更改本机选择** to correct it. Paseo's host picker still lists the local host, but selecting it starts no preview or control session. Native iOS and Android viewers skip this choice and can open any approved host.

### One-time host setup

Enabling a plugin is not consent to broadcast a screen. If the host already has a working engine and approved display, just open **Remote Desktop → View**. Otherwise open a terminal on the **capture host**, as the same user that runs the Paseo daemon. On Linux an ordinary SSH terminal (no X forwarding) is enough. Run `paseo plugin ls` and `cd` into the Screen Relay row's **DIRECTORY** (quote paths containing spaces). From there the command is the same in PowerShell, Terminal and Linux shells:

```sh
node scripts/setup-host.mjs
```

Run the wizard as yourself, **not** `sudo node ...`. It offers the bundled Screen Relay 0.2.0 installer if needed. Review upstream's package/build prompts; enter passwords only at the operating system prompt. The wizard names the desktop and whether existing host settings allow control. In interactive mode, configuration is saved only after you confirm sharing and the engine passes its local capture check. A fresh host is view-only. Rerunning preserves other displays and settings. Finish with **Remote Desktop → Refresh displays → View**; no plugin reload is required.

### Private control: wake → authenticate → control → lock

Wake-on-LAN is available for Windows and Mac via a separately configured, awake LAN peer (see **Wake and login** below). Enable compatible firmware/NIC wake settings on Windows. Wake does not authenticate the user. On a signed-in Mac the control stream may show the ordinary macOS lock screen and accept user input when the OS permits it. This is not automatic login. On Windows use a separately authorized login path. Windows RDP is a separate session path; disconnecting it does not in general unlock the physical console for Screen Relay. Neither the Windows secure desktop nor Mac FileVault preboot is streamed by this plugin.

On **Windows 10 2004+ / Windows 11**, in the signed-in interactive desktop, first complete ordinary engine setup. Stop existing sessions. From the updated plugin directory run `node scripts/prepare-relay.mjs` and `node scripts/build-windows-curtain.mjs` (inbox .NET Framework compiler). Merge this local config, then reload the plugin:

```json
{"shareDesktop":true,"allowInput":true,"windowsCurtain":{"preset":"ocean","lockAfterControl":true}}
```

The experimental helper covers every active monitor and requests `WDA_EXCLUDEFROMCAPTURE` for each click-through window before starting the DXGI engine. Use the same presets or absolute `image` path as on Mac. On both platforms curtain sessions are exclusive, with no previews. Test with harmless content: on **each physical monitor** verify the wallpaper; on the controller verify the actual window **and clicks** behind it. Reject the setup if the stream is black, includes the wallpaper, or any monitor is uncovered. Test mixed DPI, full-screen apps, monitor changes, and the local emergency exit (Windows: Ctrl+Alt+Esc).

`lockAfterControl` defaults to `true` **only in curtain mode**. Once a control connection opens, Stop, disconnect or switching to View ends that lease: the guardian stops the engine and requests OS lock before dismissing the remaining curtain. A read-only visit does not lock. If lock cannot be confirmed, a surviving helper keeps its curtain until local dismissal or a session change. This is best-effort, not protection against termination of the guardian/helper, system UI or a local user. Verify Stop and network disconnect with someone at the host before relying on it. Set `lockAfterControl:false` only if you explicitly want the unlocked desktop restored.

### Experimental macOS privacy curtain (physical display)

For an **awake, signed-in** Mac with an active physical display, use a local opaque curtain instead of creating a virtual screen. First stop all sessions and disable the previous plugin. In the updated checkout on the capture Mac (Node 22.18+/24, Xcode Command Line Tools and normal upstream macOS engine build dependencies), run:

```sh
npm ci
node scripts/prepare-relay.mjs
node scripts/build-mac-curtain.mjs
paseo plugin install "$PWD"
```

The build compiles a separate engine from the pinned Screen Relay source and a small AppKit helper. It doesn't modify the upstream engine or install a login agent. Merge these fields into `~/.config/paseo-remote-desktop/config.json`, then enable/reload and refresh the directory:

```json
{"shareDesktop": true, "macVirtualDisplay": false, "macCurtain": {"preset": "ocean"}}
```

Choose `ocean`, `night` or `black`, or set `macCurtain.image` to an **absolute local image path** (for example `/Users/me/Pictures/away.png`). The image is scaled to fit on an opaque background. An unreadable image fails the session. `allowInput` remains a separate opt-in. Curtain mode replaces ordinary macOS streams, disables previews and uses a single session. All active screens get click-through windows; the private capture engine requires the curtain helper and excludes its application from the selected display stream. For automatic locking, grant Accessibility to the rebuilt helper for the system Control–Command–Q shortcut. Closing a control session requests lock; closing a view removes the curtain without locking. Stop from the phone, or try Control–Option–Escape on the Mac (global shortcut requires OS permission). Reload after changing sharing policy; existing streams do not adopt config changes.

**Multiple Mac monitors:** opt in with `"allDisplays":true` inside `macCurtain`, rebuild the helper, reload, and refresh the desktop list. Each active extended display has a separate entry with its name and CoreGraphics ID. Existing explicit `outputs` still restrict which IDs are shared. With no `outputs` allowlist, this opt-in includes newly attached monitors. Mirrored monitors are not independent desktops. Open the desired monitor; clicks use that display's global origin. One curtain session is allowed at a time. Leaving Control still locks the Mac; this version does not hand a live control lease from one screen to another. Verify pointer placement on each display with a harmless window, especially with mixed scaling or negative origins.

**Verify before using sensitive content:** start with a harmless window on the main display; independently inspect every physical screen and the phone. Confirm the phone sees and can click that window, the physical screens show only the selected design, and Stop after control shows the OS lock screen. Test full-screen Spaces, lock/unlock, sleep and attaching/removing a screen. Lock, sleep or display reconfiguration ends the session; reconnect after macOS is ready. A window overlay is not a security boundary against system UI or local users, and it cannot guarantee that the desktop is concealed during OS transitions.

**Wake and login:** If the daemon is reachable and macOS reports the console locked, a curtain connection requests display wake and attempts the same filtered capture used for an unlocked desktop. It never retries without the curtain. If macOS exposes the lock screen to capture and accepts native input, authenticate in the system UI. The OS lock screen itself may remain visible on the physical monitors. If macOS hides curtain windows on that Space, capture fails rather than silently reverting to ordinary sharing. For an unlocked console the helper requests display wake *after* it has placed the curtains and waits for the target panel to report awake before starting capture. This does not wake an offline computer, reactivate a disconnected built-in panel, cover macOS loginwindow, or unlock FileVault. For system sleep, enable wake for network access on the Mac if supported. On a **separate, always-awake Paseo host on the same LAN**, install this plugin and configure `"wakeTarget":{"label":"My Mac","mac":"aa:bb:cc:dd:ee:ff"}` using the target network adapter's MAC address. Open that peer's Remote Desktop page and tap **唤醒 My Mac**, then switch to the target Mac and reconnect. The button sends one IPv4 LAN broadcast, not confirmation of wake; wired Ethernet is preferable and closed-lid/Wi-Fi wake is hardware and network dependent. The peer doesn't need capture permission for wake. If direct lock-screen control is unavailable, authenticate through a supported, separately authorized macOS login path (e.g. Apple Screen Sharing if available in your setup), then connect here. No separate password collection, replay, auto-login, or changes to lid/power policy. A closed lid with no active physical display is not supported by this mode.

### Experimental macOS virtual desktop (no HDMI device)

On the signed-in **capture Mac**, with a working Screen Relay engine, its usual permissions, and Xcode Command Line Tools, run `sh scripts/build-mac-virtual.sh` from the updated plugin directory as the daemon user. It compiles a small CoreGraphics helper locally; it does not enable sharing. For a path checkout, run `node scripts/prepare-relay.mjs` as well to install the matching guardian. Reload the updated plugin. Before enabling sharing, run `node scripts/check-mac-virtual.mjs`: this creates a temporary display and runs the engine's local `--check` against its explicit ID, without opening a viewer or editing config.

In `~/.config/paseo-remote-desktop/config.json`, merge `"macVirtualDisplay": true`. A virtual-only, view-only host can use `{"macVirtualDisplay":true,"shareDesktop":false}`; keep `shareDesktop` false if you don't want the physical desktop listed. The ordinary setup wizard approves a **physical** desktop; it isn't a virtual-only setup command. `allowInput` still requires separate local opt-in. Refresh displays, then explicitly open **虚拟桌面（实验性）**. Listing and previews create nothing. One viewer or controller at a time owns a temporary 1920×1080 display. Disconnecting, including changing view/control mode, removes the display; macOS may move its windows back onto a physical screen. Stop and remove the config flag to revoke.

**Mac acceptance check:** With the lid open, move a non-sensitive test window to the extended screen, confirm that only that screen is streamed, and click targets near opposite corners in Control. Stop and verify the display disappears in System Settings. Reconnect and confirm a new session works. Test lid closure separately on external power: close the lid, wait a minute, and start a **new** connection from another device. Record the Mac model, OS version, whether it stayed awake and whether input still lands correctly. The helper neither wakes a sleeping Mac nor changes lid/power policy. macOS can reject the private API or change screen layout; loss of the helper terminates the session, never requests the main display. This is **not a privacy curtain or isolated login**: system UI, keyboard focus and window placement are shared with the local user. Do not rely on it to conceal sensitive work.

### Non-interactive setup for agents

From the same directory, after the user authorizes installing any missing dependencies and sharing the target desktop with connected Paseo users, run:

```sh
node scripts/setup-host.mjs --non-interactive
```

No TTY or piped answers are needed. The flag accepts **both** the optional upstream installation (including system packages and a native build) and sharing under the existing host policy. It does not enable input, but preserves control if `allowInput` was already set. The same desktop and capture checks must pass before setup writes the configuration. On Linux, set `DISPLAY` and `XAUTHORITY` as below. If privileges or OS permissions are missing, have the user complete that step locally and rerun; do not run the wizard as root or pass it a password.

### Share an existing Linux desktop over SSH

The devbox must already have a running local X11 session (for example, xrdp). From the installed plugin directory, substitute that session's real display and matching authority file:

```sh
DISPLAY=:37.0 XAUTHORITY="$HOME/.Xauthority" node scripts/setup-host.mjs
```

The wizard verifies access with `xdpyinfo` before offering to install Screen Relay. If the session is missing or inaccessible, it stops with a diagnostic; it never creates or starts a desktop. Do not use an SSH-forwarded display such as `localhost:10.0`.

| Capture host | What you may have to do locally |
| --- | --- |
| Linux | Use a terminal in the intended **X11** session or specify its variables over SSH. The wizard uses its local `DISPLAY` and readable `XAUTHORITY` (normally `~/.Xauthority`). Wayland/XWayland and SSH forwarding are not supported. The upstream installer may ask for sudo to install build dependencies. |
| macOS 12.3+ | Install Homebrew/build tools if requested. Screen Relay 0.2.0 requires both Screen Recording and Accessibility even for view-only capture. Review the OS prompts in Privacy & Security. A check from Terminal does not grant access to a different app launching the Paseo daemon; approve the actual launcher and restart it if macOS requests it. |
| Windows 10+ | Run PowerShell in the signed-in desktop, not as a Session 0 service. Upstream may install MSYS2 via winget; if it requests elevation, use the same desktop account. Follow its ACL checks; don't bypass a trust failure. If the engine cannot load DLLs, ensure the **trusted** `C:\msys64\ucrt64\bin` is on the terminal and daemon user's PATH, then relaunch them to pick up changes. |

**Prompt to give an assistant on the capture host:**

> 帮我配置已安装的 Paseo Screen Relay。先用 `paseo plugin ls` 找到插件目录，确认当前机器、用户和图形会话是我要共享的那一个。如果是 Linux，确认已有运行中的 X11 会话及对应的 DISPLAY/XAUTHORITY；如果没有，请提示我并停止，不要安装或启动桌面环境。告诉我目标桌面、现有控制权限和可能安装的依赖。我授权安装并共享后，直接运行 `node scripts/setup-host.mjs --non-interactive`。若需要密码、UAC 或系统权限，请停下来让我在本机处理；不要索要密码、改系统安全设置或开启远程输入。完成后指导我在 Remote Desktop 点 Refresh displays 和 View；失败时根据错误给出下一步。

To revoke, disable the plugin to stop active streams, then remove the approved X11 session(s) or set `shareDesktop` to `false` before enabling again. Removing the plugin alone does not uninstall system packages or clear the host allowlist.

**Host approval.** User config: `~/.config/paseo-remote-desktop/config.json`. No approved sessions means no real desktop is offered. Existing X11 opt-in is preserved. On Linux X11, list sessions with their actual local Xauthority path, e.g. `{"sessions":[{"display":":37.0","authority":"/home/YOU/.Xauthority"}]}`. The engine shares each X desktop as one canvas, not a separate feed per XRandR monitor. The plugin currently exposes X11 on Linux, not Wayland. On Mac/Windows approve with `{"shareDesktop":true}` for the main display; optionally add `"outputs":["..."]` with explicit upstream output IDs (CGDirectDisplayID / Windows device name). No automatic physical-display discovery on those platforms yet. Optional `engine` is the absolute path of a trusted relay-engine binary. Defaults are upstream's per-user engine/0.2.0 directory or ~/.local/share/paseo-screen-relay. Screen sharing of office machines requires authorization; the local setup command is not exposed as a remote agent tool.

**Troubleshoot.** No JS screenshot fallback by design. If you see “WebCodecs unavailable” or “codec unsupported”, the embedded viewer cannot decode H.264 on that client. Server logs: `paseo plugin logs paseo-screen-relay` (use `paseo-remote-desktop` for the original installation ID). Stop a view by leaving the viewer, or disable the plugin to stop all views. Editing the allowlist does not terminate existing streams.

**Tests.** `npm test` is synthetic. `node test/viewer-smoke.mjs :37.0` is opt-in and requires an already-approved, running X display, Chrome, and a native engine. It exercises the real engine and upstream viewer in a sandboxed frame and verifies return ACKs, saving no screenshots. Desktop Chromium on Linux does not verify native phone playback, Mac, Windows or relay latency.

Upstream: https://github.com/vercel-labs/screen-relay · https://screen-relay.dev/docs. See THIRD-PARTY for viewer license and notices.
