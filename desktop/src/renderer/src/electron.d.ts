import type { MediaLibraryItem } from "../../shared/media";
import type { FolderQueueImportResult, PublishingQueueView, QueueSortKey } from "../../shared/queue";

export {};

declare global {
  interface Window {
    flashCreator: {
      getRuntimeInfo: () => {
        electron: string;
        chromium: string;
        node: string;
      };
      getMediaLibrary: () => Promise<MediaLibraryItem[]>;
      selectMediaFiles: () => Promise<MediaLibraryItem[]>;
      selectFolderAndQueue: () => Promise<FolderQueueImportResult>;
      removeMediaFile: (videoId: string) => Promise<MediaLibraryItem[]>;
      getPublishingQueue: () => Promise<PublishingQueueView>;
      addVideoToQueue: (videoId: string) => Promise<PublishingQueueView>;
      removeVideoFromQueue: (videoId: string) => Promise<PublishingQueueView>;
      moveQueuedVideo: (videoId: string, direction: -1 | 1) => Promise<PublishingQueueView>;
      sortPublishingQueue: (sortKey: QueueSortKey) => Promise<PublishingQueueView>;
    };
  }
}
