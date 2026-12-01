import { contextBridge } from "electron";

const runtimeInfo = Object.freeze({
  electron: process.versions.electron ?? "desconocido",
  chromium: process.versions.chrome ?? "desconocido",
  node: process.versions.node ?? "desconocido",
});

contextBridge.exposeInMainWorld("flashCreator", {
  getRuntimeInfo: () => ({ ...runtimeInfo }),
});
