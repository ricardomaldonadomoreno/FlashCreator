import { MAX_PUBLISHING_QUEUE_ITEMS } from "./queue";

export const MAX_POSTS_PER_LOCAL_DAY = 3;
export const SCHEDULE_DOCUMENT_VERSION = 1 as const;

export interface PublishingScheduleSettings {
  startDate: string;
  startTime: string;
  intervalHours: number;
  intervalMinutes: number;
  timeZone: string;
}

export interface ScheduledPreviewItem {
  videoId: string;
  scheduledAt: string;
}

export interface StoredPublishingSchedule {
  version: typeof SCHEDULE_DOCUMENT_VERSION;
  settings: PublishingScheduleSettings;
  preview: ScheduledPreviewItem[];
  queueSignature: string;
  calculatedAt: string;
}

export interface PublishingScheduleView extends StoredPublishingSchedule {
  isStale: boolean;
}

interface ZonedDateTimeParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  const cached = formatterCache.get(timeZone);
  if (cached) return cached;

  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  formatterCache.set(timeZone, formatter);
  return formatter;
}

function zonedParts(timestamp: number, timeZone: string): ZonedDateTimeParts {
  const parts = formatterFor(timeZone).formatToParts(new Date(timestamp));
  const values = new Map(parts.map((part) => [part.type, part.value]));
  return {
    year: Number(values.get("year")),
    month: Number(values.get("month")),
    day: Number(values.get("day")),
    hour: Number(values.get("hour")),
    minute: Number(values.get("minute")),
  };
}

function sameLocalMinute(left: ZonedDateTimeParts, right: ZonedDateTimeParts): boolean {
  return left.year === right.year
    && left.month === right.month
    && left.day === right.day
    && left.hour === right.hour
    && left.minute === right.minute;
}

function parseDateAndTime(date: string, time: string): ZonedDateTimeParts {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(time);
  if (!dateMatch || !timeMatch) {
    throw new Error("Indica una fecha y hora válidas para la agenda.");
  }

  const parts: ZonedDateTimeParts = {
    year: Number(dateMatch[1]),
    month: Number(dateMatch[2]),
    day: Number(dateMatch[3]),
    hour: Number(timeMatch[1]),
    minute: Number(timeMatch[2]),
  };
  const normalizedDate = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  if (normalizedDate.getUTCFullYear() !== parts.year
    || normalizedDate.getUTCMonth() + 1 !== parts.month
    || normalizedDate.getUTCDate() !== parts.day
    || parts.hour > 23
    || parts.minute > 59) {
    throw new Error("La fecha o la hora indicada no es válida.");
  }
  return parts;
}

export function normalizeTimeZone(timeZone: string): string {
  if (typeof timeZone !== "string" || !timeZone.trim()) {
    throw new Error("Selecciona una zona horaria válida.");
  }
  try {
    return new Intl.DateTimeFormat("en-US", { timeZone: timeZone.trim() }).resolvedOptions().timeZone;
  } catch {
    throw new Error("La zona horaria seleccionada no es válida.");
  }
}

export function validateScheduleSettings(settings: PublishingScheduleSettings): PublishingScheduleSettings {
  if (!settings || typeof settings !== "object") {
    throw new Error("La configuración de la agenda no es válida.");
  }
  const localStart = parseDateAndTime(settings.startDate, settings.startTime);
  const timeZone = normalizeTimeZone(settings.timeZone);
  const { intervalHours, intervalMinutes } = settings;

  if (!Number.isInteger(intervalHours) || intervalHours < 0 || intervalHours > 720
    || !Number.isInteger(intervalMinutes) || intervalMinutes < 0 || intervalMinutes > 59
    || intervalHours * 60 + intervalMinutes < 1) {
    throw new Error("El intervalo debe ser de al menos 1 minuto y no puede superar 720 horas.");
  }

  return {
    startDate: `${String(localStart.year).padStart(4, "0")}-${String(localStart.month).padStart(2, "0")}-${String(localStart.day).padStart(2, "0")}`,
    startTime: `${String(localStart.hour).padStart(2, "0")}:${String(localStart.minute).padStart(2, "0")}`,
    intervalHours,
    intervalMinutes,
    timeZone,
  };
}

export function scheduleQueueSignature(videoIds: string[]): string {
  return JSON.stringify(videoIds);
}

function localDateKey(timestamp: number, timeZone: string): string {
  const parts = zonedParts(timestamp, timeZone);
  return `${String(parts.year).padStart(4, "0")}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
}

function nextLocalDate(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  const next = new Date(Date.UTC(year, month - 1, day + 1));
  return `${String(next.getUTCFullYear()).padStart(4, "0")}-${String(next.getUTCMonth() + 1).padStart(2, "0")}-${String(next.getUTCDate()).padStart(2, "0")}`;
}

function localDateTimeToTimestamp(date: string, time: string, timeZone: string): number {
  const target = parseDateAndTime(date, time);
  const wallTimestamp = Date.UTC(target.year, target.month - 1, target.day, target.hour, target.minute);
  let guess = wallTimestamp;

  for (let attempt = 0; attempt < 6; attempt += 1) {
    const represented = zonedParts(guess, timeZone);
    const representedAsUtc = Date.UTC(represented.year, represented.month - 1, represented.day, represented.hour, represented.minute);
    const correction = wallTimestamp - representedAsUtc;
    if (correction === 0) break;
    guess += correction;
  }

  const matches: number[] = [];
  for (let offsetMinutes = -180; offsetMinutes <= 180; offsetMinutes += 1) {
    const candidate = guess + offsetMinutes * 60_000;
    if (sameLocalMinute(zonedParts(candidate, timeZone), target)) matches.push(candidate);
  }
  if (matches.length === 0) {
    throw new Error("Esa hora local no existe por el cambio de horario de verano. Elige otra hora.");
  }
  // In the repeated hour when clocks move back, consistently choose the earlier occurrence.
  return Math.min(...matches);
}

export function generateSchedulePreview(
  videoIds: string[],
  rawSettings: PublishingScheduleSettings,
): ScheduledPreviewItem[] {
  if (videoIds.length > MAX_PUBLISHING_QUEUE_ITEMS) {
    throw new Error(`La agenda admite como máximo ${MAX_PUBLISHING_QUEUE_ITEMS} videos.`);
  }
  if (videoIds.some((videoId) => typeof videoId !== "string" || !videoId.trim())
    || new Set(videoIds).size !== videoIds.length) {
    throw new Error("La lista de videos de la agenda contiene identificadores inválidos o repetidos.");
  }

  const settings = validateScheduleSettings(rawSettings);
  if (videoIds.length === 0) return [];

  let candidate = localDateTimeToTimestamp(settings.startDate, settings.startTime, settings.timeZone);
  const intervalMs = (settings.intervalHours * 60 + settings.intervalMinutes) * 60_000;
  const scheduledPerDay = new Map<string, number>();
  const preview: ScheduledPreviewItem[] = [];

  for (const videoId of videoIds) {
    let date = localDateKey(candidate, settings.timeZone);
    while ((scheduledPerDay.get(date) ?? 0) >= MAX_POSTS_PER_LOCAL_DAY) {
      date = nextLocalDate(date);
      candidate = localDateTimeToTimestamp(date, settings.startTime, settings.timeZone);
    }

    preview.push({ videoId, scheduledAt: new Date(candidate).toISOString() });
    scheduledPerDay.set(date, (scheduledPerDay.get(date) ?? 0) + 1);
    candidate += intervalMs;
  }

  return preview;
}
