# Remote Desktop

Watch an explicitly shared desktop on the selected Paseo host. The Vercel Labs Screen Relay engine handles capture and H.264 encoding. Its bundled viewer handles decoding and rendering, inside Paseo. The plugin carries the viewer's binary stream and acknowledgements over the existing authenticated daemon connection.

Read-only trial: clipboard, microphone, audio, input and WebRTC are not forwarded. Each host needs a compatible native Screen Relay engine and an authorized graphical session. Mobile requires WebCodecs H.264 in the Paseo app's embedded browser. No public engine port or SSH tunnel is used.
