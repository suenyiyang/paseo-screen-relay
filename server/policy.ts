import { configFile, configSchema } from "./config.ts";
import { readConfig, save } from "./config-file.ts";

type Flags = { allowInput: boolean; allowClipboard: boolean };
function snapshot(raw: unknown) {
  const { allowInput, allowClipboard, allowUiSettings } =
    configSchema.parse(raw);
  return { allowInput, allowClipboard, editable: allowUiSettings };
}
export async function readPolicy(file = configFile) {
  return snapshot(JSON.parse((await readConfig(file)) ?? "{}"));
}
let tail = Promise.resolve();
export function writePolicy(
  { expected, next }: { expected: Flags; next: Flags },
  file = configFile,
) {
  const operation = tail.then(async () => {
    const before = await readConfig(file);
    const raw = JSON.parse(before ?? "{}");
    const current = snapshot(raw);
    if (!current.editable) throw Error("采集主机未授权通过 UI 修改权限。");
    if (
      expected.allowInput !== current.allowInput ||
      expected.allowClipboard !== current.allowClipboard
    )
      throw Error("权限已在别处修改，请重新读取后再保存。");
    const merged = {
      ...raw,
      allowInput: next.allowInput,
      allowClipboard: next.allowClipboard,
    };
    await save(file, before, merged);
    return snapshot(merged);
  });
  tail = operation.then(
    () => {},
    () => {},
  );
  return operation;
}
