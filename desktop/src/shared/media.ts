export type SupportedVideoExtension = ".mp4" | ".mov";

export interface StoredMediaItem {
  id: string;
  path: string;
  name: string;
  extension: SupportedVideoExtension;
  mimeType: "video/mp4" | "video/quicktime";
  sizeBytes: number;
  lastModifiedAt: string;
  lastModifiedMs: number;
  addedAt: string;
}

export interface MediaLibraryItem extends StoredMediaItem {
  available: boolean;
  changedSinceAdded: boolean;
}
