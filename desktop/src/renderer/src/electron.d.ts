export {};

declare global {
  interface Window {
    flashCreator: {
      getRuntimeInfo: () => {
        electron: string;
        chromium: string;
        node: string;
      };
    };
  }
}
