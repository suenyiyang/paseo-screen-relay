// Installed in the pinned viewer's initialization scope on control pages only.
onClipboardCapability = (enabled) => {
  clipboardAvailable = enabled;
  applyControl();
};
// Explicit OS paste/copy fallback for mobile and denied clipboard permissions.
const transferField = document.createElement("textarea");
transferField.placeholder = "Paste or select text here";
transferField.setAttribute("aria-label", "Clipboard transfer text");
transferField.maxLength = 256 * 1024;
panels.clipboard.append(transferField);
for (const [label, load] of [
  ["Show remote text", true],
  ["Send entered text", false],
]) {
  const button = document.createElement("button");
  button.textContent = label;
  panels.clipboard.append(button);
  button.onclick = async () => {
    try {
      if (load) {
        const text = await readRemoteClipboard();
        if (text === null) throw Error();
        transferField.value = text;
        transferField.focus();
        transferField.select();
      } else {
        if (!(await writeRemoteClipboard(transferField.value))) throw Error();
        transferField.value = "";
        showPanel(null);
        focusSurface();
      }
    } catch {
      setStatus("Clipboard transfer failed");
    }
  };
}
