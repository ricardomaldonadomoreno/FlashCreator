import type { MediaLibraryItem } from "../../shared/media";
import type { PublisherConnectionView } from "../../shared/publisher-connection";
import type { PublisherStudioInspection } from "../../shared/publisher-studio-inspection";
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
      getPublisherConnectionStatus: () => Promise<PublisherConnectionView>;
      connectPublisherConnection: () => Promise<void>;
      disconnectPublisherConnection: () => Promise<void>;
      inspectPublisherStudio: () => Promise<PublisherStudioInspection>;
      onPublisherConnectionStateChanged: (callback: (state: PublisherConnectionView) => void) => () => void;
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
