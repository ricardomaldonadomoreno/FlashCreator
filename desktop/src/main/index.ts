import { randomUUID } from "node:crypto";
import { readFile, mkdir, readdir, rename, stat, unlink, writeFile } from "node:fs/promises";
import { basename, extname, join, normalize, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  type IpcMainInvokeEvent,
} from "electron";
import { chromium, type BrowserContext } from "playwright-core";
import type { MediaLibraryItem, StoredMediaItem, SupportedVideoExtension } from "../shared/media";
import type {
  FolderQueueImportResult,
  PublishingQueueItemView,
  PublishingQueueView,
  QueueSortKey,
  StoredPublishingQueueItem,
} from "../shared/queue";
import { MAX_PUBLISHING_QUEUE_ITEMS } from "../shared/queue";
import type {
  PublishingRunItemStatus,
  PublishingRunView,
} from "../shared/publishing-run";
import type {
  PublishingScheduleSettings,
  PublishingScheduleView,
  StoredPublishingSchedule,
} from "../shared/schedule";
import {
  generateSchedulePreview,
  scheduleQueueSignature,
  SCHEDULE_DOCUMENT_VERSION,
  validateScheduleSettings,
} from "../shared/schedule";
import {
  createPublishingScheduleView,
  readPublishingScheduleFile,
  writePublishingScheduleFile,
} from "./schedule-store";
import {
  createInitialPublishingRun,
  createPublishingRunView,
  readPublishingRunFile,
  transitionPublishingRunItem,
  writePublishingRunFile,
} from "./publishing-run-store";

const LIBRARY_VERSION = 1;
const LIBRARY_FILENAME = "media-library.json";
const QUEUE_VERSION = 1;
const QUEUE_FILENAME = "publishing-queue.json";
const SCHEDULE_FILENAME = "publishing-schedule.json";
const RUN_FILENAME = "publishing-run.json";
const PUBLISHER_BROWSER_URL = "https://www.tiktok.com/tiktokstudio/upload?from=webapp&tab=video";
const PUBLISHER_BROWSER_PROFILE = "tiktok-studio-browser-profile";
const SUPPORTED_EXTENSIONS = new Set<SupportedVideoExtension>([".mp4", ".mov"]);

interface StoredPublishingQueue {
  version: 1;
  updatedAt: string;
  items: StoredPublishingQueueItem[];
}

let mainWindow: BrowserWindow | null = null;
let expectedRendererUrl = "";
let mutationTail: Promise<void> = Promise.resolve();
let publisherBrowserContext: BrowserContext | null = null;
let publisherBrowserLaunch: Promise<void> | null = null;
let closingForApplicationQuit = false;

function isPublisherBrowserOpen(): boolean {
  return Boolean(publisherBrowserContext?.pages().some((page) => !page.isClosed()));
}

function publishBrowserState(): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("publisher-browser:state", isPublisherBrowserOpen());
  }
}

async function closePublisherBrowser(): Promise<void> {
  const context = publisherBrowserContext;
  if (!context) return;

  try {
    await context.close();
  } finally {
    if (publisherBrowserContext === context) publisherBrowserContext = null;
    publishBrowserState();
  }
}

async function openPublisherBrowser(): Promise<void> {
  if (publisherBrowserContext && isPublisherBrowserOpen()) {
    const page = publisherBrowserContext.pages().find((candidate) => !candidate.isClosed());
    await page?.bringToFront();
    return;
  }
  if (publisherBrowserLaunch) return publisherBrowserLaunch;

  publisherBrowserLaunch = (async () => {
    if (publisherBrowserContext) await closePublisherBrowser();

    const profilePath = join(app.getPath("userData"), PUBLISHER_BROWSER_PROFILE);
    await mkdir(profilePath, { recursive: true });

    const launchErrors: string[] = [];
    let context: BrowserContext | null = null;
    for (const channel of ["chrome", "msedge"] as const) {
      try {
        context = await chromium.launchPersistentContext(profilePath, {
          channel,
          headless: false,
          chromiumSandbox: true,
          viewport: null,
        });
        break;
      } catch (error) {
        launchErrors.push(error instanceof Error ? error.message : String(error));
      }
    }

    if (!context) {
      const missingBrowser = launchErrors.every((message) => /not found|doesn't exist|could not find/i.test(message));
      if (missingBrowser) {
        throw new Error("Para abrir el navegador de Flash Creator, instala Google Chrome o Microsoft Edge en este equipo.");
      }
      throw new Error("No se pudo abrir el perfil del navegador. Cierra otras ventanas de Flash Creator y vuelve a intentarlo.");
    }

    publisherBrowserContext = context;
    context.once("close", () => {
      if (publisherBrowserContext === context) publisherBrowserContext = null;
      publishBrowserState();
    });
    publishBrowserState();

    const pages = context.pages();
    const studioPage = pages.find((page) => page.url().startsWith("https://www.tiktok.com/tiktokstudio"));
    const page = studioPage ?? pages.find((candidate) => candidate.url() === "about:blank") ?? await context.newPage();
    if (!studioPage) {
      try {
        await page.goto(PUBLISHER_BROWSER_URL, { waitUntil: "domcontentloaded", timeout: 45_000 });
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        throw new Error(`El navegador quedó abierto, pero TikTok Studio no terminó de cargar. Revisa la conexión e inténtalo de nuevo. (${detail})`);
      }
    }
    await page.bringToFront();
  })().finally(() => {
    publisherBrowserLaunch = null;
  });

  return publisherBrowserLaunch;
}

function libraryFilePath(): string {
  return join(app.getPath("userData"), LIBRARY_FILENAME);
}

function queueFilePath(): string {
  return join(app.getPath("userData"), QUEUE_FILENAME);
}

function scheduleFilePath(): string {
  return join(app.getPath("userData"), SCHEDULE_FILENAME);
}

function publishingRunFilePath(): string {
  return join(app.getPath("userData"), RUN_FILENAME);
}

function withSerializedMutation<T>(operation: () => Promise<T>): Promise<T> {
  const result = mutationTail.then(operation);
  mutationTail = result.then(() => undefined, () => undefined);
  return result;
}

function isStoredMediaItem(value: unknown): value is StoredMediaItem {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<StoredMediaItem>;
  return typeof item.id === "string"
    && typeof item.path === "string"
    && typeof item.name === "string"
    && (item.extension === ".mp4" || item.extension === ".mov")
    && (item.mimeType === "video/mp4" || item.mimeType === "video/quicktime")
    && typeof item.sizeBytes === "number"
    && Number.isFinite(item.sizeBytes)
    && typeof item.lastModifiedAt === "string"
    && typeof item.lastModifiedMs === "number"
    && Number.isFinite(item.lastModifiedMs)
    && typeof item.addedAt === "string";
}

function isStoredQueueItem(value: unknown): value is StoredPublishingQueueItem {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<StoredPublishingQueueItem>;
  return typeof item.videoId === "string"
    && item.videoId.length > 0
    && item.videoId.length <= 128
    && typeof item.addedAt === "string"
    && Number.isFinite(Date.parse(item.addedAt));
}

function requireVideoId(value: unknown): string {
  if (typeof value !== "string" || value.length === 0 || value.length > 128) {
    throw new Error("El identificador del video no es válido.");
  }
  return value;
}

async function readStoredLibrary(): Promise<StoredMediaItem[]> {
  let contents: string;
  try {
    contents = await readFile(libraryFilePath(), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }

  const parsed: unknown = JSON.parse(contents);
  if (!parsed || typeof parsed !== "object") {
    throw new Error("El archivo de la biblioteca local no tiene un formato válido.");
  }

  const data = parsed as { version?: unknown; items?: unknown };
  if (data.version !== LIBRARY_VERSION || !Array.isArray(data.items)
    || !data.items.every(isStoredMediaItem)) {
    throw new Error("La biblioteca local tiene una versión o estructura no reconocida.");
  }

  return data.items;
}

async function writeStoredLibrary(items: StoredMediaItem[]): Promise<void> {
  const directory = app.getPath("userData");
  const destination = libraryFilePath();
  const temporary = join(directory, `.${LIBRARY_FILENAME}.${randomUUID()}.tmp`);
  await mkdir(directory, { recursive: true });
  await writeFile(temporary, JSON.stringify({ version: LIBRARY_VERSION, items }, null, 2), "utf8");
  await rename(temporary, destination);
}

async function readStoredQueue(): Promise<StoredPublishingQueue> {
  let contents: string;
  try {
    contents = await readFile(queueFilePath(), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return { version: QUEUE_VERSION, updatedAt: new Date().toISOString(), items: [] };
    }
    throw error;
  }

  const parsed: unknown = JSON.parse(contents);
  if (!parsed || typeof parsed !== "object") {
    throw new Error("El archivo de la cola local no tiene un formato válido.");
  }

  const data = parsed as { version?: unknown; updatedAt?: unknown; items?: unknown };
  const queueItems = Array.isArray(data.items) ? data.items : [];
  const ids = queueItems.filter(isStoredQueueItem).map((item) => item.videoId);
  if (data.version !== QUEUE_VERSION
    || typeof data.updatedAt !== "string"
    || !Number.isFinite(Date.parse(data.updatedAt))
    || !Array.isArray(data.items)
    || !data.items.every(isStoredQueueItem)
    || new Set(ids).size !== ids.length) {
    throw new Error("La cola local tiene una versión o estructura no reconocida. No se modificó ningún archivo.");
  }

  return { version: QUEUE_VERSION, updatedAt: data.updatedAt, items: data.items };
}

async function writeStoredQueue(items: StoredPublishingQueueItem[]): Promise<void> {
  const directory = app.getPath("userData");
  const destination = queueFilePath();
  const temporary = join(directory, `.${QUEUE_FILENAME}.${randomUUID()}.tmp`);
  const document: StoredPublishingQueue = {
    version: QUEUE_VERSION,
    updatedAt: new Date().toISOString(),
    items,
  };

  await mkdir(directory, { recursive: true });
  try {
    await writeFile(temporary, JSON.stringify(document, null, 2), "utf8");
    await rename(temporary, destination);
  } catch (error) {
    await unlink(temporary).catch(() => undefined);
    throw error;
  }
}

async function getPublishingSchedule(): Promise<PublishingScheduleView | null> {
  const schedule = await readPublishingScheduleFile(scheduleFilePath());
  if (!schedule) return null;

  const queue = await readStoredQueue();
  return createPublishingScheduleView(schedule, queue.items.map((item) => item.videoId));
}

async function recalculatePublishingSchedule(value: unknown): Promise<PublishingScheduleView> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("La configuración de la agenda no es válida.");
  }
  const settings = validateScheduleSettings(value as PublishingScheduleSettings);
  const queue = await readStoredQueue();
  if (queue.items.length === 0) {
    throw new Error("Agrega al menos un video a la cola antes de calcular la agenda.");
  }

  const videoIds = queue.items.map((item) => item.videoId);
  const storedSchedule: StoredPublishingSchedule = {
    version: SCHEDULE_DOCUMENT_VERSION,
    settings,
    preview: generateSchedulePreview(videoIds, settings),
    queueSignature: scheduleQueueSignature(videoIds),
    calculatedAt: new Date().toISOString(),
  };
  await writePublishingScheduleFile(scheduleFilePath(), storedSchedule);
  return (await getPublishingSchedule())!;
}

async function getPublishingRun(): Promise<PublishingRunView | null> {
  const run = await readPublishingRunFile(publishingRunFilePath());
  if (!run) return null;
  const [queue, schedule] = await Promise.all([
    readStoredQueue(),
    readPublishingScheduleFile(scheduleFilePath()),
  ]);
  return createPublishingRunView(run, queue.items.map((item) => item.videoId), schedule);
}

async function preparePublishingRun(resetValue: unknown): Promise<PublishingRunView> {
  if (typeof resetValue !== "boolean") throw new Error("La opción para reiniciar el progreso no es válida.");
  const [queue, schedule] = await Promise.all([
    readStoredQueue(),
    readPublishingScheduleFile(scheduleFilePath()),
  ]);
  if (queue.items.length === 0) throw new Error("Agrega videos a la cola antes de preparar el flujo.");
  if (!schedule) throw new Error("Guarda primero una vista previa de agenda antes de preparar el flujo.");

  const queueIds = queue.items.map((item) => item.videoId);
  const scheduleView = createPublishingScheduleView(schedule, queueIds);
  if (scheduleView.isStale) {
    throw new Error("La agenda guardada no coincide con el orden actual de la cola. Recalcula la vista previa antes de preparar el flujo.");
  }
  if (schedule.preview.length !== queueIds.length) {
    throw new Error("La vista previa no contiene todos los videos de la cola. Recalcula la agenda.");
  }

  const queueView = await getPublishingQueue();
  const unavailable = queueView.items.filter((item) => !item.media?.available);
  if (unavailable.length > 0) {
    throw new Error(`${unavailable.length} videos no están disponibles. Corrige la cola antes de preparar el flujo.`);
  }

  const currentRun = await readPublishingRunFile(publishingRunFilePath());
  if (currentRun && !resetValue) {
    const currentView = createPublishingRunView(currentRun, queueIds, schedule);
    if (currentView.isStale) {
      throw new Error("Hay progreso guardado para otra cola o agenda. Usa la opción de reinicio explícito para preparar el plan actual.");
    }
    return currentView;
  }

  const run = createInitialPublishingRun(queueIds, schedule);
  await writePublishingRunFile(publishingRunFilePath(), run);
  return createPublishingRunView(run, queueIds, schedule);
}

async function updatePublishingRunItem(
  videoIdValue: unknown,
  statusValue: unknown,
  errorValue: unknown,
): Promise<PublishingRunView> {
  const videoId = requireVideoId(videoIdValue);
  const statuses: PublishingRunItemStatus[] = ["pending", "in-progress", "completed", "error"];
  if (typeof statusValue !== "string" || !statuses.includes(statusValue as PublishingRunItemStatus)) {
    throw new Error("El estado del video no es válido.");
  }
  if (errorValue !== undefined && (typeof errorValue !== "string" || errorValue.length > 2000)) {
    throw new Error("El detalle del error debe ser texto de hasta 2000 caracteres.");
  }
  const status = statusValue as PublishingRunItemStatus;
  if (status === "error" && (typeof errorValue !== "string" || errorValue.trim().length === 0)) {
    throw new Error("Incluye un motivo breve cuando marques un video con error.");
  }

  const [run, queue, schedule] = await Promise.all([
    readPublishingRunFile(publishingRunFilePath()),
    readStoredQueue(),
    readPublishingScheduleFile(scheduleFilePath()),
  ]);
  if (!run) throw new Error("Prepara primero el flujo local de la cola.");
  const queueIds = queue.items.map((item) => item.videoId);
  const view = createPublishingRunView(run, queueIds, schedule);
  if (view.isStale) throw new Error("El progreso guardado está desactualizado. Revisa la cola y la agenda antes de cambiar estados.");

  const updatedRun = transitionPublishingRunItem(run, videoId, status, errorValue as string | undefined);
  await writePublishingRunFile(publishingRunFilePath(), updatedRun);
  return createPublishingRunView(updatedRun, queueIds, schedule);
}

function pathKey(filePath: string): string {
  const normalized = normalize(resolve(filePath));
  return process.platform === "win32" ? normalized.toLowerCase() : normalized;
}

async function getLibrary(): Promise<MediaLibraryItem[]> {
  const storedItems = await readStoredLibrary();
  return Promise.all(storedItems.map(async (item) => {
    try {
      const fileStats = await stat(item.path);
      const available = fileStats.isFile();
      return {
        ...item,
        available,
        changedSinceAdded: available
          && (fileStats.size !== item.sizeBytes || fileStats.mtimeMs !== item.lastModifiedMs),
      };
    } catch {
      return { ...item, available: false, changedSinceAdded: false };
    }
  }));
}

async function getPublishingQueue(): Promise<PublishingQueueView> {
  const storedQueue = await readStoredQueue();
  const mediaItems = await getLibrary();
  const mediaById = new Map(mediaItems.map((item) => [item.id, item]));
  const items: PublishingQueueItemView[] = storedQueue.items.map((item) => ({
    ...item,
    media: mediaById.get(item.videoId) ?? null,
  }));
  return { version: QUEUE_VERSION, updatedAt: storedQueue.updatedAt, items };
}

async function selectVideos(): Promise<MediaLibraryItem[]> {
  if (!mainWindow) throw new Error("La ventana de Flash Creator no está disponible.");

  const result = await dialog.showOpenDialog(mainWindow, {
    title: "Agregar videos a la biblioteca local",
    properties: ["openFile", "multiSelections"],
    filters: [{ name: "Videos MP4 o MOV", extensions: ["mp4", "mov"] }],
  });
  if (result.canceled || result.filePaths.length === 0) return getLibrary();

  const items = await readStoredLibrary();
  const existingPaths = new Set(items.map((item) => pathKey(item.path)));
  let addedCount = 0;

  for (const selectedPath of result.filePaths) {
    const extension = extname(selectedPath).toLowerCase();
    if (!SUPPORTED_EXTENSIONS.has(extension as SupportedVideoExtension)) continue;

    const filePath = resolve(selectedPath);
    let fileStats;
    try {
      fileStats = await stat(filePath);
    } catch {
      continue;
    }
    if (!fileStats.isFile()) continue;

    const normalizedPath = pathKey(filePath);
    if (existingPaths.has(normalizedPath)) continue;

    const supportedExtension = extension as SupportedVideoExtension;
    items.push({
      id: randomUUID(),
      path: filePath,
      name: basename(filePath),
      extension: supportedExtension,
      mimeType: supportedExtension === ".mp4" ? "video/mp4" : "video/quicktime",
      sizeBytes: fileStats.size,
      lastModifiedAt: fileStats.mtime.toISOString(),
      lastModifiedMs: fileStats.mtimeMs,
      addedAt: new Date().toISOString(),
    });
    existingPaths.add(normalizedPath);
    addedCount += 1;
  }

  if (addedCount > 0) await writeStoredLibrary(items);
  return getLibrary();
}

async function selectFolderAndQueue(): Promise<FolderQueueImportResult> {
  if (!mainWindow) throw new Error("La ventana de Flash Creator no está disponible.");

  const selection = await dialog.showOpenDialog(mainWindow, {
    title: "Seleccionar carpeta de videos para la cola",
    properties: ["openDirectory"],
  });
  if (selection.canceled || !selection.filePaths[0]) {
    return {
      canceled: true,
      library: await getLibrary(),
      queue: await getPublishingQueue(),
      summary: { eligibleFiles: 0, addedToLibrary: 0, addedToQueue: 0, alreadyQueued: 0, skippedUnsupported: 0, unavailableFiles: 0 },
    };
  }

  const selectedFolder = selection.filePaths[0];
  const directoryEntries = await readdir(selectedFolder, { withFileTypes: true });
  const candidates: Array<{ name: string; extension: SupportedVideoExtension }> = [];
  let skippedUnsupported = 0;

  for (const entry of directoryEntries) {
    if (!entry.isFile()) continue;
    const extension = extname(entry.name).toLowerCase();
    if (!SUPPORTED_EXTENSIONS.has(extension as SupportedVideoExtension)) {
      skippedUnsupported += 1;
      continue;
    }
    candidates.push({ name: entry.name, extension: extension as SupportedVideoExtension });
  }
  candidates.sort((left, right) => left.name.localeCompare(right.name, "es", { numeric: true, sensitivity: "base" }));

  const [library, queue] = await Promise.all([readStoredLibrary(), readStoredQueue()]);
  const mediaByPath = new Map(library.map((item) => [pathKey(item.path), item]));
  const queueIds = new Set(queue.items.map((item) => item.videoId));
  const nextLibrary = [...library];
  const newQueueItems: StoredPublishingQueueItem[] = [];
  let eligibleFiles = 0;
  let addedToLibrary = 0;
  let alreadyQueued = 0;
  let unavailableFiles = 0;

  for (const candidate of candidates) {
    const filePath = resolve(selectedFolder, candidate.name);
    let fileStats;
    try {
      fileStats = await stat(filePath);
    } catch {
      unavailableFiles += 1;
      continue;
    }
    if (!fileStats.isFile()) {
      unavailableFiles += 1;
      continue;
    }
    eligibleFiles += 1;

    const key = pathKey(filePath);
    let media = mediaByPath.get(key);
    if (!media) {
      media = {
        id: randomUUID(),
        path: filePath,
        name: basename(filePath),
        extension: candidate.extension,
        mimeType: candidate.extension === ".mp4" ? "video/mp4" : "video/quicktime",
        sizeBytes: fileStats.size,
        lastModifiedAt: fileStats.mtime.toISOString(),
        lastModifiedMs: fileStats.mtimeMs,
        addedAt: new Date().toISOString(),
      };
      nextLibrary.push(media);
      mediaByPath.set(key, media);
      addedToLibrary += 1;
    }

    if (queueIds.has(media.id)) {
      alreadyQueued += 1;
      continue;
    }
    newQueueItems.push({ videoId: media.id, addedAt: new Date().toISOString() });
    queueIds.add(media.id);
  }

  const availableSlots = Math.max(0, MAX_PUBLISHING_QUEUE_ITEMS - queue.items.length);
  if (newQueueItems.length > availableSlots) {
    throw new Error(
      `La carpeta requiere agregar ${newQueueItems.length} videos, pero solo quedan ${availableSlots} espacios. `
      + `La cola admite ${MAX_PUBLISHING_QUEUE_ITEMS} videos en total. No se hizo ningún cambio; quita videos de la cola o selecciona una carpeta más pequeña.`,
    );
  }

  if (addedToLibrary > 0) await writeStoredLibrary(nextLibrary);
  if (newQueueItems.length > 0) {
    try {
      await writeStoredQueue([...queue.items, ...newQueueItems]);
    } catch {
      if (addedToLibrary > 0) {
        try {
          await writeStoredLibrary(library);
        } catch {
          throw new Error("No se pudo guardar la cola ni restaurar la biblioteca. No borres los videos originales; revisa el almacenamiento local de Flash Creator.");
        }
      }
      throw new Error("No se pudo guardar la cola local; la biblioteca anterior fue restaurada.");
    }
  }

  return {
    canceled: false,
    library: await getLibrary(),
    queue: await getPublishingQueue(),
    summary: {
      eligibleFiles,
      addedToLibrary,
      addedToQueue: newQueueItems.length,
      alreadyQueued,
      skippedUnsupported,
      unavailableFiles,
    },
  };
}

async function removeVideo(videoId: unknown): Promise<MediaLibraryItem[]> {
  const id = requireVideoId(videoId);
  const queue = await readStoredQueue();
  if (queue.items.some((item) => item.videoId === id)) {
    throw new Error("Este video está en la cola. Quítalo de la cola antes de retirarlo de la biblioteca.");
  }

  const items = await readStoredLibrary();
  const nextItems = items.filter((item) => item.id !== id);
  if (nextItems.length !== items.length) await writeStoredLibrary(nextItems);
  return getLibrary();
}

async function addVideoToQueue(videoId: unknown): Promise<PublishingQueueView> {
  const id = requireVideoId(videoId);
  const library = await readStoredLibrary();
  const media = library.find((item) => item.id === id);
  if (!media) throw new Error("El video ya no está en la biblioteca local.");

  try {
    const fileStats = await stat(media.path);
    if (!fileStats.isFile()) throw new Error("No se encontró un archivo de video en esa ruta.");
  } catch {
    throw new Error("No se puede agregar este video: el archivo original no está disponible en su ubicación.");
  }

  const queue = await readStoredQueue();
  if (queue.items.some((item) => item.videoId === id)) return getPublishingQueue();
  if (queue.items.length >= MAX_PUBLISHING_QUEUE_ITEMS) {
    throw new Error(`La cola ya alcanzó su límite de ${MAX_PUBLISHING_QUEUE_ITEMS} videos. Quita uno antes de agregar otro.`);
  }

  await writeStoredQueue([...queue.items, { videoId: id, addedAt: new Date().toISOString() }]);
  return getPublishingQueue();
}

async function removeVideoFromQueue(videoId: unknown): Promise<PublishingQueueView> {
  const id = requireVideoId(videoId);
  const queue = await readStoredQueue();
  const nextItems = queue.items.filter((item) => item.videoId !== id);
  if (nextItems.length !== queue.items.length) await writeStoredQueue(nextItems);
  return getPublishingQueue();
}

async function moveQueuedVideo(videoId: unknown, direction: unknown): Promise<PublishingQueueView> {
  const id = requireVideoId(videoId);
  if (direction !== -1 && direction !== 1) {
    throw new Error("El movimiento solicitado no es válido.");
  }

  const queue = await readStoredQueue();
  const currentIndex = queue.items.findIndex((item) => item.videoId === id);
  const targetIndex = currentIndex + direction;
  if (currentIndex < 0 || targetIndex < 0 || targetIndex >= queue.items.length) {
    return getPublishingQueue();
  }

  const nextItems = [...queue.items];
  [nextItems[currentIndex], nextItems[targetIndex]] = [nextItems[targetIndex], nextItems[currentIndex]];
  await writeStoredQueue(nextItems);
  return getPublishingQueue();
}

async function sortQueuedVideos(sortKey: unknown): Promise<PublishingQueueView> {
  if (sortKey !== "name" && sortKey !== "modified" && sortKey !== "size") {
    throw new Error("El criterio de orden solicitado no es válido.");
  }

  const [queue, library] = await Promise.all([readStoredQueue(), readStoredLibrary()]);
  const mediaById = new Map(library.map((item) => [item.id, item]));
  const collator = new Intl.Collator("es", { numeric: true, sensitivity: "base" });
  const sorted = [...queue.items].sort((left, right) => {
    const leftMedia = mediaById.get(left.videoId);
    const rightMedia = mediaById.get(right.videoId);
    let primary = 0;

    if (sortKey === "name") {
      primary = collator.compare(leftMedia?.name ?? "", rightMedia?.name ?? "");
    } else if (sortKey === "modified") {
      primary = (rightMedia?.lastModifiedMs ?? 0) - (leftMedia?.lastModifiedMs ?? 0);
    } else {
      primary = (rightMedia?.sizeBytes ?? 0) - (leftMedia?.sizeBytes ?? 0);
    }

    if (primary !== 0) return primary;
    const nameOrder = collator.compare(leftMedia?.name ?? "", rightMedia?.name ?? "");
    return nameOrder || left.videoId.localeCompare(right.videoId);
  });

  if (sorted.some((item, index) => item.videoId !== queue.items[index]?.videoId)) {
    await writeStoredQueue(sorted);
  }
  return getPublishingQueue();
}

function isExpectedRendererLocation(candidateUrl: string): boolean {
  try {
    const candidate = new URL(candidateUrl);
    const expected = new URL(expectedRendererUrl);
    if (candidate.protocol !== expected.protocol || candidate.host !== expected.host) return false;

    const normalizePath = (value: string): string => {
      const trimmed = value.replace(/\/+$/, "");
      const path = trimmed || "/";
      return process.platform === "win32" && candidate.protocol === "file:" ? path.toLowerCase() : path;
    };

    return normalizePath(candidate.pathname) === normalizePath(expected.pathname);
  } catch {
    return false;
  }
}

function assertTrustedRenderer(event: IpcMainInvokeEvent): void {
  const frame = event.senderFrame;
  if (!mainWindow || event.sender !== mainWindow.webContents || !frame || frame !== event.sender.mainFrame) {
    throw new Error("Solicitud rechazada: origen de interfaz no confiable.");
  }
  if (!isExpectedRendererLocation(frame.url)) {
    throw new Error("Solicitud rechazada: la ventana no está mostrando la interfaz local.");
  }
}

ipcMain.handle("publisher-browser:get-status", (event) => {
  assertTrustedRenderer(event);
  return isPublisherBrowserOpen();
});

ipcMain.handle("publisher-browser:open", async (event) => {
  assertTrustedRenderer(event);
  await openPublisherBrowser();
});

ipcMain.handle("publisher-browser:close", async (event) => {
  assertTrustedRenderer(event);
  await closePublisherBrowser();
});

ipcMain.handle("media:get-library", async (event) => {
  assertTrustedRenderer(event);
  return getLibrary();
});

ipcMain.handle("media:select-videos", async (event) => {
  assertTrustedRenderer(event);
  return withSerializedMutation(selectVideos);
});

ipcMain.handle("queue:select-folder", async (event) => {
  assertTrustedRenderer(event);
  return withSerializedMutation(selectFolderAndQueue);
});

ipcMain.handle("media:remove-video", async (event, videoId: unknown) => {
  assertTrustedRenderer(event);
  return withSerializedMutation(() => removeVideo(videoId));
});

ipcMain.handle("queue:get", async (event) => {
  assertTrustedRenderer(event);
  return getPublishingQueue();
});

ipcMain.handle("schedule:get", async (event) => {
  assertTrustedRenderer(event);
  return getPublishingSchedule();
});

ipcMain.handle("schedule:recalculate", async (event, settings: unknown) => {
  assertTrustedRenderer(event);
  return withSerializedMutation(() => recalculatePublishingSchedule(settings));
});

ipcMain.handle("queue-run:get", async (event) => {
  assertTrustedRenderer(event);
  return getPublishingRun();
});

ipcMain.handle("queue-run:prepare", async (event, reset: unknown) => {
  assertTrustedRenderer(event);
  return withSerializedMutation(() => preparePublishingRun(reset));
});

ipcMain.handle("queue-run:update-item", async (event, videoId: unknown, status: unknown, error: unknown) => {
  assertTrustedRenderer(event);
  return withSerializedMutation(() => updatePublishingRunItem(videoId, status, error));
});

ipcMain.handle("queue:add-video", async (event, videoId: unknown) => {
  assertTrustedRenderer(event);
  return withSerializedMutation(() => addVideoToQueue(videoId));
});

ipcMain.handle("queue:remove-video", async (event, videoId: unknown) => {
  assertTrustedRenderer(event);
  return withSerializedMutation(() => removeVideoFromQueue(videoId));
});

ipcMain.handle("queue:move-video", async (event, videoId: unknown, direction: unknown) => {
  assertTrustedRenderer(event);
  return withSerializedMutation(() => moveQueuedVideo(videoId, direction));
});

ipcMain.handle("queue:sort", async (event, sortKey: unknown) => {
  assertTrustedRenderer(event);
  return withSerializedMutation(() => sortQueuedVideos(sortKey));
});

function createMainWindow(): void {
  const window = new BrowserWindow({
    width: 1180,
    height: 780,
    minWidth: 920,
    minHeight: 620,
    show: false,
    backgroundColor: "#0b1325",
    title: "Flash Creator",
    webPreferences: {
      preload: join(__dirname, "../preload/index.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow = window;
  window.once("ready-to-show", () => window.show());
  window.on("closed", () => {
    if (mainWindow === window) mainWindow = null;
  });
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event, url) => {
    if (!isExpectedRendererLocation(url)) event.preventDefault();
  });

  const rendererUrl = process.env.ELECTRON_RENDERER_URL;
  if (rendererUrl) {
    expectedRendererUrl = rendererUrl;
    void window.loadURL(rendererUrl);
  } else {
    const rendererFile = join(__dirname, "../renderer/index.html");
    expectedRendererUrl = pathToFileURL(rendererFile).href;
    void window.loadFile(rendererFile);
  }
}

void app.whenReady().then(() => {
  createMainWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("before-quit", (event) => {
  if (closingForApplicationQuit) return;
  if (!publisherBrowserContext && !publisherBrowserLaunch) return;

  event.preventDefault();
  closingForApplicationQuit = true;
  void (async () => {
    await publisherBrowserLaunch?.catch(() => undefined);
    await closePublisherBrowser().catch(() => undefined);
    app.quit();
  })();
});
