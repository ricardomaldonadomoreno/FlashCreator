import type { MediaLibraryItem } from "../../shared/media";
import type { FolderQueueImportResult, PublishingQueueView, QueueSortKey } from "../../shared/queue";
import type { PublishingRunItemStatus, PublishingRunView } from "../../shared/publishing-run";
import type { PublishingScheduleSettings, PublishingScheduleView } from "../../shared/schedule";

export {};

declare global {
  interface Window {
    flashCreator: {
      getRuntimeInfo: () => {
        electron: string;
        chromium: string;
        node: string;
      };
      getPublisherBrowserStatus: () => Promise<boolean>;
      openPublisherBrowser: () => Promise<void>;
      closePublisherBrowser: () => Promise<void>;
      onPublisherBrowserStateChanged: (callback: (isOpen: boolean) => void) => () => void;
      getMediaLibrary: () => Promise<MediaLibraryItem[]>;
      selectMediaFiles: () => Promise<MediaLibraryItem[]>;
      selectFolderAndQueue: () => Promise<FolderQueueImportResult>;
      removeMediaFile: (videoId: string) => Promise<MediaLibraryItem[]>;
      getPublishingQueue: () => Promise<PublishingQueueView>;
      addVideoToQueue: (videoId: string) => Promise<PublishingQueueView>;
      removeVideoFromQueue: (videoId: string) => Promise<PublishingQueueView>;
      moveQueuedVideo: (videoId: string, direction: -1 | 1) => Promise<PublishingQueueView>;
      sortPublishingQueue: (sortKey: QueueSortKey) => Promise<PublishingQueueView>;
      getPublishingSchedule: () => Promise<PublishingScheduleView | null>;
      recalculatePublishingSchedule: (settings: PublishingScheduleSettings) => Promise<PublishingScheduleView>;
      getPublishingRun: () => Promise<PublishingRunView | null>;
      preparePublishingRun: (reset: boolean) => Promise<PublishingRunView>;
      updatePublishingRunItem: (videoId: string, status: PublishingRunItemStatus, error?: string) => Promise<PublishingRunView>;
    };
  }
}
