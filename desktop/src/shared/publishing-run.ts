import type { StoredPublishingSchedule } from "./schedule";

export const PUBLISHING_RUN_DOCUMENT_VERSION = 1 as const;

export type PublishingRunItemStatus = "pending" | "in-progress" | "completed" | "error";

export interface StoredPublishingRunItem {
  videoId: string;
  status: PublishingRunItemStatus;
  updatedAt: string;
  lastError?: string;
}

export interface StoredPublishingRun {
  version: typeof PUBLISHING_RUN_DOCUMENT_VERSION;
  queueSignature: string;
  scheduleSignature: string;
  createdAt: string;
  updatedAt: string;
  items: StoredPublishingRunItem[];
}

export interface PublishingRunView extends StoredPublishingRun {
  isStale: boolean;
}

export function publishingScheduleSignature(schedule: StoredPublishingSchedule): string {
  return JSON.stringify({
    queueSignature: schedule.queueSignature,
    settings: schedule.settings,
    preview: schedule.preview,
  });
}
