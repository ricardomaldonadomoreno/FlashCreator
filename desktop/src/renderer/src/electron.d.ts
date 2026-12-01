import type { MediaLibraryItem } from "../../shared/media";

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
      removeMediaFile: (videoId: string) => Promise<MediaLibraryItem[]>;
    };
  }
}
