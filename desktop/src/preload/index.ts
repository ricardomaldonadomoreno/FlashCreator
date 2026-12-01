import { contextBridge, ipcRenderer } from "electron";
import type { MediaLibraryItem } from "../shared/media";

const runtimeInfo = Object.freeze({
  electron: process.versions.electron ?? "desconocido",
  chromium: process.versions.chrome ?? "desconocido",
  node: process.versions.node ?? "desconocido",
});

contextBridge.exposeInMainWorld("flashCreator", {
  getRuntimeInfo: () => ({ ...runtimeInfo }),
  getMediaLibrary: () => ipcRenderer.invoke("media:get-library") as Promise<MediaLibraryItem[]>,
  selectMediaFiles: () => ipcRenderer.invoke("media:select-videos") as Promise<MediaLibraryItem[]>,
  removeMediaFile: (videoId: string) =>
    ipcRenderer.invoke("media:remove-video", videoId) as Promise<MediaLibraryItem[]>,
});
