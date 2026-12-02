import { randomUUID } from "node:crypto";
import { readFile, mkdir, rename, unlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type {
  PublishingScheduleSettings,
  PublishingScheduleView,
  StoredPublishingSchedule,
} from "../shared/schedule";
import {
  scheduleQueueSignature,
  SCHEDULE_DOCUMENT_VERSION,
  validateScheduleSettings,
} from "../shared/schedule";
import { MAX_PUBLISHING_QUEUE_ITEMS } from "../shared/queue";

export function isStoredPublishingSchedule(value: unknown): value is StoredPublishingSchedule {
  if (!value || typeof value !== "object") return false;
  const schedule = value as Partial<StoredPublishingSchedule>;
  if (schedule.version !== SCHEDULE_DOCUMENT_VERSION
    || typeof schedule.queueSignature !== "string"
    || schedule.queueSignature.length > 20_000
    || typeof schedule.calculatedAt !== "string"
    || !Number.isFinite(Date.parse(schedule.calculatedAt))
    || !Array.isArray(schedule.preview)
    || schedule.preview.length > MAX_PUBLISHING_QUEUE_ITEMS) {
    return false;
  }

  try {
    validateScheduleSettings(schedule.settings as PublishingScheduleSettings);
  } catch {
    return false;
  }

  return schedule.preview.every((item) => Boolean(item)
      && typeof item.videoId === "string"
      && item.videoId.length > 0
      && item.videoId.length <= 128
      && typeof item.scheduledAt === "string"
      && Number.isFinite(Date.parse(item.scheduledAt)))
    && new Set(schedule.preview.map((item) => item.videoId)).size === schedule.preview.length;
}

export async function readPublishingScheduleFile(filePath: string): Promise<StoredPublishingSchedule | null> {
  let contents: string;
  try {
    contents = await readFile(filePath, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(contents);
  } catch {
    throw new Error("El archivo de agenda local no tiene un formato válido.");
  }
  if (!isStoredPublishingSchedule(parsed)) {
    throw new Error("La agenda local tiene una versión o estructura no reconocida. No se modificó ningún archivo.");
  }
  return {
    ...parsed,
    settings: validateScheduleSettings(parsed.settings),
  };
}

export async function writePublishingScheduleFile(
  filePath: string,
  schedule: StoredPublishingSchedule,
): Promise<void> {
  const directory = dirname(filePath);
  const temporary = join(directory, `.publishing-schedule.${randomUUID()}.tmp`);
  await mkdir(directory, { recursive: true });
  try {
    await writeFile(temporary, JSON.stringify(schedule, null, 2), "utf8");
    await rename(temporary, filePath);
  } catch (error) {
    await unlink(temporary).catch(() => undefined);
    throw error;
  }
}

export function createPublishingScheduleView(
  schedule: StoredPublishingSchedule,
  currentQueueIds: string[],
): PublishingScheduleView {
  const currentSignature = scheduleQueueSignature(currentQueueIds);
  const previewSignature = scheduleQueueSignature(schedule.preview.map((item) => item.videoId));
  return {
    ...schedule,
    isStale: schedule.queueSignature !== currentSignature || previewSignature !== currentSignature,
  };
}
