import type { MediaLibraryItem } from "./media";

export interface StoredPublishingQueueItem {
  videoId: string;
  addedAt: string;
}

export interface PublishingQueueItemView extends StoredPublishingQueueItem {
  media: MediaLibraryItem | null;
}

export interface PublishingQueueView {
  version: 1;
  updatedAt: string;
  items: PublishingQueueItemView[];
}

export type QueueSortKey = "name" | "modified" | "size";

export const MAX_PUBLISHING_QUEUE_ITEMS = 90;

export interface FolderQueueImportSummary {
  eligibleFiles: number;
  addedToLibrary: number;
  addedToQueue: number;
  alreadyQueued: number;
  skippedUnsupported: number;
  unavailableFiles: number;
}

export interface FolderQueueImportResult {
  canceled: boolean;
  library: MediaLibraryItem[];
  queue: PublishingQueueView;
  summary: FolderQueueImportSummary;
}
