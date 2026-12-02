import { contextBridge, ipcRenderer } from "electron";
import type { MediaLibraryItem } from "../shared/media";
import type { FolderQueueImportResult, PublishingQueueView, QueueSortKey } from "../shared/queue";
import type { PublishingScheduleSettings, PublishingScheduleView } from "../shared/schedule";

const runtimeInfo = Object.freeze({
  electron: process.versions.electron ?? "desconocido",
  chromium: process.versions.chrome ?? "desconocido",
  node: process.versions.node ?? "desconocido",
});

contextBridge.exposeInMainWorld("flashCreator", {
  getRuntimeInfo: () => ({ ...runtimeInfo }),
  getMediaLibrary: () => ipcRenderer.invoke("media:get-library") as Promise<MediaLibraryItem[]>,
  selectMediaFiles: () => ipcRenderer.invoke("media:select-videos") as Promise<MediaLibraryItem[]>,
  selectFolderAndQueue: () => ipcRenderer.invoke("queue:select-folder") as Promise<FolderQueueImportResult>,
  removeMediaFile: (videoId: string) =>
    ipcRenderer.invoke("media:remove-video", videoId) as Promise<MediaLibraryItem[]>,
  getPublishingQueue: () => ipcRenderer.invoke("queue:get") as Promise<PublishingQueueView>,
  addVideoToQueue: (videoId: string) =>
    ipcRenderer.invoke("queue:add-video", videoId) as Promise<PublishingQueueView>,
  removeVideoFromQueue: (videoId: string) =>
    ipcRenderer.invoke("queue:remove-video", videoId) as Promise<PublishingQueueView>,
  moveQueuedVideo: (videoId: string, direction: -1 | 1) =>
    ipcRenderer.invoke("queue:move-video", videoId, direction) as Promise<PublishingQueueView>,
  sortPublishingQueue: (sortKey: QueueSortKey) =>
    ipcRenderer.invoke("queue:sort", sortKey) as Promise<PublishingQueueView>,
  getPublishingSchedule: () =>
    ipcRenderer.invoke("schedule:get") as Promise<PublishingScheduleView | null>,
  recalculatePublishingSchedule: (settings: PublishingScheduleSettings) =>
    ipcRenderer.invoke("schedule:recalculate", settings) as Promise<PublishingScheduleView>,
});
