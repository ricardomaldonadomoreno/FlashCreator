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
