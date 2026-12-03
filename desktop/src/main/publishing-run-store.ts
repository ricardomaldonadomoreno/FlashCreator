import { randomUUID } from "node:crypto";
import { readFile, mkdir, rename, unlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { MAX_PUBLISHING_QUEUE_ITEMS } from "../shared/queue";
import type {
  PublishingRunItemStatus,
  PublishingRunView,
  StoredPublishingRun,
} from "../shared/publishing-run";
import {
  PUBLISHING_RUN_DOCUMENT_VERSION,
  publishingScheduleSignature,
} from "../shared/publishing-run";
import { scheduleQueueSignature, type StoredPublishingSchedule } from "../shared/schedule";

const RUN_STATUSES = new Set<PublishingRunItemStatus>(["pending", "in-progress", "completed", "error"]);

export function isStoredPublishingRun(value: unknown): value is StoredPublishingRun {
  if (!value || typeof value !== "object") return false;
  const run = value as Partial<StoredPublishingRun>;
  if (run.version !== PUBLISHING_RUN_DOCUMENT_VERSION
    || typeof run.queueSignature !== "string"
    || run.queueSignature.length > 20_000
    || typeof run.scheduleSignature !== "string"
    || run.scheduleSignature.length > 80_000
    || typeof run.createdAt !== "string"
    || !Number.isFinite(Date.parse(run.createdAt))
    || typeof run.updatedAt !== "string"
    || !Number.isFinite(Date.parse(run.updatedAt))
    || !Array.isArray(run.items)
    || run.items.length > MAX_PUBLISHING_QUEUE_ITEMS) {
    return false;
  }

  const itemsAreValid = run.items.every((item) => Boolean(item)
    && typeof item.videoId === "string"
    && item.videoId.length > 0
    && item.videoId.length <= 128
    && RUN_STATUSES.has(item.status)
    && typeof item.updatedAt === "string"
    && Number.isFinite(Date.parse(item.updatedAt))
    && (item.lastError === undefined || (typeof item.lastError === "string" && item.lastError.length <= 2000)));
  if (!itemsAreValid || new Set(run.items.map((item) => item.videoId)).size !== run.items.length) return false;
  return run.queueSignature === scheduleQueueSignature(run.items.map((item) => item.videoId));
}

export async function readPublishingRunFile(filePath: string): Promise<StoredPublishingRun | null> {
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
    throw new Error("El archivo de progreso local no tiene un formato válido.");
  }
  if (!isStoredPublishingRun(parsed)) {
    throw new Error("El progreso local tiene una versión o estructura no reconocida. No se modificó ningún archivo.");
  }
  return parsed;
}

export async function writePublishingRunFile(filePath: string, run: StoredPublishingRun): Promise<void> {
  const directory = dirname(filePath);
  const temporary = join(directory, `.publishing-run.${randomUUID()}.tmp`);
  await mkdir(directory, { recursive: true });
  try {
    await writeFile(temporary, JSON.stringify(run, null, 2), "utf8");
    await rename(temporary, filePath);
  } catch (error) {
    await unlink(temporary).catch(() => undefined);
    throw error;
  }
}

export function createInitialPublishingRun(
  queueIds: string[],
  schedule: StoredPublishingSchedule,
  now = new Date().toISOString(),
): StoredPublishingRun {
  return {
    version: PUBLISHING_RUN_DOCUMENT_VERSION,
    queueSignature: scheduleQueueSignature(queueIds),
    scheduleSignature: publishingScheduleSignature(schedule),
    createdAt: now,
    updatedAt: now,
    items: queueIds.map((videoId) => ({ videoId, status: "pending", updatedAt: now })),
  };
}

export function transitionPublishingRunItem(
  run: StoredPublishingRun,
  videoId: string,
  nextStatus: PublishingRunItemStatus,
  errorValue: string | undefined,
  now = new Date().toISOString(),
): StoredPublishingRun {
  const itemIndex = run.items.findIndex((item) => item.videoId === videoId);
  if (itemIndex < 0) throw new Error("El video no pertenece al flujo preparado.");
  const current = run.items[itemIndex];
  const allowedTransitions: Record<PublishingRunItemStatus, PublishingRunItemStatus[]> = {
    pending: ["pending", "in-progress"],
    "in-progress": ["in-progress", "pending", "completed", "error"],
    completed: ["completed"],
    error: ["error", "pending"],
  };
  if (!allowedTransitions[current.status].includes(nextStatus)) {
    throw new Error(`No se puede cambiar el estado de ${current.status} a ${nextStatus}; reinicia el flujo si necesitas empezar de nuevo.`);
  }
  if (nextStatus === "error" && (!errorValue || errorValue.trim().length === 0)) {
    throw new Error("Incluye un motivo breve cuando marques un video con error.");
  }

  return {
    ...run,
    updatedAt: now,
    items: run.items.map((item, index) => index !== itemIndex ? item : {
      ...item,
      status: nextStatus,
      updatedAt: now,
      ...(nextStatus === "error" ? { lastError: errorValue!.trim().slice(0, 2000) } : { lastError: undefined }),
    }),
  };
}

export function createPublishingRunView(
  run: StoredPublishingRun,
  currentQueueIds: string[],
  schedule: StoredPublishingSchedule | null,
): PublishingRunView {
  const queueSignature = scheduleQueueSignature(currentQueueIds);
  const currentScheduleSignature = schedule ? publishingScheduleSignature(schedule) : null;
  return {
    ...run,
    isStale: run.queueSignature !== queueSignature
      || run.scheduleSignature !== currentScheduleSignature
      || !schedule
      || schedule.queueSignature !== queueSignature,
  };
}
