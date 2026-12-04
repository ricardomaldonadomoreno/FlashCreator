export type PublisherConnectionStatus = "disconnected" | "connecting" | "connected" | "error";

export interface PublisherConnectionView {
  status: PublisherConnectionStatus;
  message: string;
}
