import { randomUUID } from "node:crypto";
import { readFile, mkdir, rename, stat, unlink, writeFile } from "node:fs/promises";
import { basename, extname, join, normalize, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  type IpcMainInvokeEvent,
} from "electron";
import type { MediaLibraryItem, StoredMediaItem, SupportedVideoExtension } from "../shared/media";
import type {
  PublishingQueueItemView,
  PublishingQueueView,
  StoredPublishingQueueItem,
} from "../shared/queue";

const LIBRARY_VERSION = 1;
const LIBRARY_FILENAME = "media-library.json";
const QUEUE_VERSION = 1;
const QUEUE_FILENAME = "publishing-queue.json";
const SUPPORTED_EXTENSIONS = new Set<SupportedVideoExtension>([".mp4", ".mov"]);

interface StoredPublishingQueue {
  version: 1;
  updatedAt: string;
  items: StoredPublishingQueueItem[];
}

let mainWindow: BrowserWindow | null = null;
let expectedRendererUrl = "";
let mutationTail: Promise<void> = Promise.resolve();

function libraryFilePath(): string {
  return join(app.getPath("userData"), LIBRARY_FILENAME);
}

function queueFilePath(): string {
  return join(app.getPath("userData"), QUEUE_FILENAME);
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

ipcMain.handle("media:get-library", async (event) => {
  assertTrustedRenderer(event);
  return getLibrary();
});

ipcMain.handle("media:select-videos", async (event) => {
  assertTrustedRenderer(event);
  return withSerializedMutation(selectVideos);
});

ipcMain.handle("media:remove-video", async (event, videoId: unknown) => {
  assertTrustedRenderer(event);
  return withSerializedMutation(() => removeVideo(videoId));
});

ipcMain.handle("queue:get", async (event) => {
  assertTrustedRenderer(event);
  return getPublishingQueue();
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
