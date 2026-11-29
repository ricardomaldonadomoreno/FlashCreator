import { createHostController } from "./host-controller.mjs";
import { JsonSettingsStore, WindowsDpapiSecretStore } from "./local-settings.mjs";
import { runNativeMessaging } from "./protocol.mjs";

const callerOrigin = process.argv.find((argument, index) => index > 0
  && /^chrome-extension:\/\/[a-p]{32}\/$/.test(argument)) ?? "";
if (!callerOrigin) {
  process.stderr.write("Flash Creator host: origen de extensión no válido.\n");
  process.exit(1);
}

const secretStore = new WindowsDpapiSecretStore();
const settingsStore = new JsonSettingsStore();
const handle = createHostController({ secretStore, settingsStore });

runNativeMessaging({ handler: handle }).catch((error) => {
  process.stderr.write(`Flash Creator host: ${String(error?.message ?? "error de protocolo").slice(0, 300)}\n`);
  process.exitCode = 1;
});
