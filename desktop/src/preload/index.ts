import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";
import type { MediaLibraryItem } from "../shared/media";
import type { PublisherConnectionView } from "../shared/publisher-connection";
import type { PublisherStudioInspection } from "../shared/publisher-studio-inspection";
import type { FolderQueueImportResult, PublishingQueueView, QueueSortKey } from "../shared/queue";
import type { PublishingRunItemStatus, PublishingRunView } from "../shared/publishing-run";
import type { PublishingScheduleSettings, PublishingScheduleView } from "../shared/schedule";

const runtimeInfo = Object.freeze({
  electron: process.versions.electron ?? "desconocido",
  chromium: process.versions.chrome ?? "desconocido",
  node: process.versions.node ?? "desconocido",
});

contextBridge.exposeInMainWorld("flashCreator", {
  getRuntimeInfo: () => ({ ...runtimeInfo }),
  getPublisherConnectionStatus: () =>
    ipcRenderer.invoke("publisher-connection:get-status") as Promise<PublisherConnectionView>,
  connectPublisherConnection: () => ipcRenderer.invoke("publisher-connection:connect") as Promise<void>,
  disconnectPublisherConnection: () => ipcRenderer.invoke("publisher-connection:disconnect") as Promise<void>,
  inspectPublisherStudio: () =>
    ipcRenderer.invoke("publisher-connection:inspect-studio") as Promise<PublisherStudioInspection>,
  onPublisherConnectionStateChanged: (callback: (state: PublisherConnectionView) => void) => {
    const listener = (_event: IpcRendererEvent, state: PublisherConnectionView) => callback(state);
    ipcRenderer.on("publisher-connection:state", listener);
    return () => ipcRenderer.removeListener("publisher-connection:state", listener);
  },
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
  getPublishingRun: () =>
    ipcRenderer.invoke("queue-run:get") as Promise<PublishingRunView | null>,
  preparePublishingRun: (reset: boolean) =>
    ipcRenderer.invoke("queue-run:prepare", reset) as Promise<PublishingRunView>,
  updatePublishingRunItem: (videoId: string, status: PublishingRunItemStatus, error?: string) =>
    ipcRenderer.invoke("queue-run:update-item", videoId, status, error) as Promise<PublishingRunView>,
});
