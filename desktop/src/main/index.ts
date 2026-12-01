import { randomUUID } from "node:crypto";
import { readFile, mkdir, rename, stat, writeFile } from "node:fs/promises";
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

const LIBRARY_VERSION = 1;
const LIBRARY_FILENAME = "media-library.json";
const SUPPORTED_EXTENSIONS = new Set<SupportedVideoExtension>([".mp4", ".mov"]);

let mainWindow: BrowserWindow | null = null;
let expectedRendererUrl = "";

function libraryFilePath(): string {
  return join(app.getPath("userData"), LIBRARY_FILENAME);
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
  if (typeof videoId !== "string" || videoId.length === 0 || videoId.length > 128) {
    throw new Error("El identificador del video no es válido.");
  }

  const items = await readStoredLibrary();
  const nextItems = items.filter((item) => item.id !== videoId);
  if (nextItems.length !== items.length) await writeStoredLibrary(nextItems);
  return getLibrary();
}

function assertTrustedRenderer(event: IpcMainInvokeEvent): void {
  const frame = event.senderFrame;
  if (!mainWindow || event.sender !== mainWindow.webContents || !frame || frame !== event.sender.mainFrame) {
    throw new Error("Solicitud rechazada: origen de interfaz no confiable.");
  }
  if (frame.url !== expectedRendererUrl) {
    throw new Error("Solicitud rechazada: la ventana no está mostrando la interfaz local.");
  }
}

ipcMain.handle("media:get-library", async (event) => {
  assertTrustedRenderer(event);
  return getLibrary();
});

ipcMain.handle("media:select-videos", async (event) => {
  assertTrustedRenderer(event);
  return selectVideos();
});

ipcMain.handle("media:remove-video", async (event, videoId: unknown) => {
  assertTrustedRenderer(event);
  return removeVideo(videoId);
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
    if (url !== expectedRendererUrl) event.preventDefault();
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
