import { useEffect, useState } from "react";
import type { MediaLibraryItem } from "../../shared/media";
import type { PublisherConnectionView } from "../../shared/publisher-connection";
import type { PublisherStudioInspection } from "../../shared/publisher-studio-inspection";
import { MAX_PUBLISHING_QUEUE_ITEMS, type PublishingQueueView, type QueueSortKey } from "../../shared/queue";
import { publishingScheduleSignature, type PublishingRunItemStatus, type PublishingRunView } from "../../shared/publishing-run";
import { MAX_POSTS_PER_LOCAL_DAY, scheduleQueueSignature, type PublishingScheduleSettings, type PublishingScheduleView } from "../../shared/schedule";
import { derivePublisherPreflight, type PublisherPreflightProgressStatus, type PublisherPreflightState } from "../../shared/publisher-preflight";

type AppSection = "home" | "publisher" | "video-creator";

const EMPTY_QUEUE: PublishingQueueView = {
  version: 1,
  updatedAt: "",
  items: [],
};
const DISCONNECTED_PUBLISHER: PublisherConnectionView = {
  status: "disconnected",
  message: "Extensión Playwright desconectada.",
  studioTabDetected: null,
};

const COMMON_TIME_ZONES = [
  "UTC", "America/Anchorage", "America/Los_Angeles", "America/Denver", "America/Chicago", "America/New_York",
  "America/Puerto_Rico", "America/Mexico_City", "America/Guatemala", "America/Costa_Rica", "America/Panama",
  "America/Bogota", "America/Lima", "America/Caracas", "America/Guayaquil", "America/Santiago",
  "America/Argentina/Buenos_Aires", "America/Sao_Paulo", "Europe/London", "Europe/Madrid", "Europe/Paris",
  "Europe/Berlin", "Africa/Cairo", "Asia/Dubai", "Asia/Kolkata", "Asia/Bangkok", "Asia/Tokyo",
  "Asia/Seoul", "Australia/Sydney", "Pacific/Auckland",
];
const AVAILABLE_TIME_ZONES = (Intl as typeof Intl & {
  supportedValuesOf?: (key: "timeZone") => string[];
}).supportedValuesOf?.("timeZone") ?? COMMON_TIME_ZONES;

function defaultScheduleSettings(): PublishingScheduleSettings {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  return {
    startDate: `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, "0")}-${String(tomorrow.getDate()).padStart(2, "0")}`,
    startTime: "09:00",
    intervalHours: 8,
    intervalMinutes: 0,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
  };
}

function formatScheduledDate(isoDate: string, timeZone: string): string {
  return new Intl.DateTimeFormat("es", {
    timeZone,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(isoDate));
}

function runStatusLabel(status: PublishingRunItemStatus): string {
  const labels: Record<PublishingRunItemStatus, string> = {
    pending: "Pendiente",
    "in-progress": "En proceso",
    completed: "Completado",
    error: "Error",
  };
  return labels[status];
}

function preflightStatusLabel(status: PublisherPreflightState): string {
  const labels: Record<PublisherPreflightState, string> = {
    ready: "Datos listos",
    attention: "Revisión pendiente",
    blocked: "Requisitos pendientes",
    completed: "Flujo completado",
    unavailable: "Cola no disponible",
  };
  return labels[status];
}

function preflightProgressLabel(status: PublisherPreflightProgressStatus): string {
  const labels: Record<PublisherPreflightProgressStatus, string> = {
    pending: "Pendiente",
    "in-progress": "En proceso · verificar",
    error: "Error · revisar",
    unprepared: "Flujo no preparado",
    unknown: "Estado por verificar",
  };
  return labels[status];
}

function preflightFileLabel(status: "available" | "missing" | "changed"): string {
  const labels = {
    available: "Disponible",
    missing: "No disponible",
    changed: "Modificado",
  };
  return labels[status];
}

function FlashCreatorLogo() {
  return (
    <svg className="brand-logo" aria-hidden="true" width="42" height="42" viewBox="0 0 44 44" fill="none">
      <rect x="3.5" y="3.5" width="37" height="37" rx="11" stroke="#A9CDBE" strokeOpacity=".65" />
      <path d="M25.7 13H18.3a5.3 5.3 0 0 0-5.3 5.3v7.4a5.3 5.3 0 0 0 5.3 5.3h2.4" stroke="#A9CDBE" strokeWidth="2.3" strokeLinecap="round" />
      <path d="M30.5 13h-5.7a5.3 5.3 0 0 0-5.3 5.3v7.4a5.3 5.3 0 0 0 5.3 5.3h6.7" stroke="#F2B53A" strokeWidth="2.3" strokeLinecap="round" />
      <circle cx="32.3" cy="30.9" r="1.7" fill="#F2B53A" />
    </svg>
  );
}

function SectionIcon({ kind }: { kind: "publish" | "create" }) {
  return kind === "publish" ? (
    <svg viewBox="0 0 48 48" aria-hidden="true" fill="none">
      <rect x="7" y="9" width="27" height="30" rx="6" stroke="currentColor" strokeWidth="1.7" />
      <path d="M18 19.5v9l8-4.5-8-4.5Z" fill="currentColor" />
      <path d="M31 17h9v9M39.5 17.5 29 28" stroke="#F2B53A" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ) : (
    <svg viewBox="0 0 48 48" aria-hidden="true" fill="none">
      <path d="M11 34.5 13.5 25 30 8.5a4.2 4.2 0 0 1 6 0l3.5 3.5a4.2 4.2 0 0 1 0 6L23 34.5 13.5 37 11 34.5Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="m27 11.5 9.5 9.5M13.5 25 23 34.5M9 41h30" stroke="#F2B53A" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Ocurrió un error al acceder a los datos locales.";
}

function sourceFolderPath(filePath: string): string {
  const separator = Math.max(filePath.lastIndexOf("/"), filePath.lastIndexOf("\\"));
  return separator > 0 ? filePath.slice(0, separator) : filePath.slice(0, 1) || filePath;
}

function sourceFolderName(folderPath: string): string {
  return folderPath.split(/[\\/]/).filter(Boolean).at(-1) ?? folderPath;
}

interface LibraryFolderGroupProps {
  folderPath: string;
  items: MediaLibraryItem[];
  queueIds: Set<string>;
  isOpen: boolean;
  disabled: boolean;
  queueFull: boolean;
  onToggle: () => void;
  onAddToQueue: (videoId: string) => void;
  onRemove: (videoId: string) => void;
}

function LibraryFolderGroup({
  folderPath,
  items,
  queueIds,
  isOpen,
  disabled,
  queueFull,
  onToggle,
  onAddToQueue,
  onRemove,
}: LibraryFolderGroupProps) {
  const queuedCount = items.filter((item) => queueIds.has(item.id)).length;

  return (
    <li className="library-folder-group">
      <button className="library-folder-button" type="button" onClick={onToggle} aria-expanded={isOpen} title={folderPath}>
        <span className="folder-symbol" aria-hidden="true">▰</span>
        <span className="folder-labels">
          <strong>{sourceFolderName(folderPath)}</strong>
          <span title={folderPath}>{folderPath}</span>
        </span>
        <span className="folder-summary">{items.length} {items.length === 1 ? "video" : "videos"}</span>
        <span className="folder-queued">{queuedCount} en cola</span>
        <span className={`folder-chevron${isOpen ? " is-open" : ""}`} aria-hidden="true">⌄</span>
      </button>

      {isOpen && (
        <ul className="media-list folder-media-list" aria-label={`Videos en ${folderPath}`}>
          {items.map((item) => {
            const isQueued = queueIds.has(item.id);
            const fileState = !item.available
              ? { label: "No encontrado", className: "missing" }
              : item.changedSinceAdded
                ? { label: "Archivo modificado", className: "changed" }
                : { label: "Disponible", className: "available" };

            return (
              <li className="media-row" key={item.id}>
                <span className="file-type" aria-label={item.extension.slice(1).toUpperCase()}>
                  {item.extension.slice(1).toUpperCase()}
                </span>
                <div className="media-info">
                  <strong title={item.name}>{item.name}</strong>
                  <span>{formatFileSize(item.sizeBytes)} <span className="separator">·</span> Modificado {new Date(item.lastModifiedAt).toLocaleDateString()}</span>
                </div>
                <span className={`file-state ${fileState.className}`}><span className="state-dot" />{fileState.label}</span>
                <button
                  className={`queue-add-button${isQueued ? " is-queued" : ""}`}
                  type="button"
                  onClick={() => onAddToQueue(item.id)}
                  disabled={disabled || !item.available || isQueued || queueFull}
                  aria-label={isQueued ? `${item.name} ya está en la cola` : `Agregar ${item.name} a la cola`}
                  title={!item.available ? "El archivo original no está disponible" : isQueued ? "Este video ya está en la cola" : queueFull ? `La cola llegó al límite de ${MAX_PUBLISHING_QUEUE_ITEMS} videos` : "Agregar al final de la cola local"}
                >
                  {isQueued ? "En cola" : "Agregar a cola"}
                </button>
                <button
                  className="remove-button"
                  type="button"
                  onClick={() => onRemove(item.id)}
                  disabled={disabled || isQueued}
                  aria-label={`Quitar ${item.name} de la biblioteca`}
                  title={isQueued ? "Primero quita este video de la cola" : "Quitar de la biblioteca; no elimina el archivo original"}
                >
                  Quitar
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </li>
  );
}

export function App() {
  const [activeSection, setActiveSection] = useState<AppSection>("home");
  const [items, setItems] = useState<MediaLibraryItem[]>([]);
  const [queue, setQueue] = useState<PublishingQueueView>(EMPTY_QUEUE);
  const [schedule, setSchedule] = useState<PublishingScheduleView | null>(null);
  const [publishingRun, setPublishingRun] = useState<PublishingRunView | null>(null);
  const [scheduleSettings, setScheduleSettings] = useState<PublishingScheduleSettings>(defaultScheduleSettings);
  const [scheduleConfigDirty, setScheduleConfigDirty] = useState(false);
  const [schedulePanelOpen, setSchedulePanelOpen] = useState(false);
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(() => new Set());
  const [queueListExpanded, setQueueListExpanded] = useState(false);
  const [schedulePreviewExpanded, setSchedulePreviewExpanded] = useState(false);
  const [queueSortKey, setQueueSortKey] = useState<QueueSortKey | null>(null);
  const [queueReady, setQueueReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [publisherConnection, setPublisherConnection] = useState<PublisherConnectionView>(DISCONNECTED_PUBLISHER);
  const [publisherInspection, setPublisherInspection] = useState<PublisherStudioInspection | null>(null);
  const [publisherBrowserBusy, setPublisherBrowserBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const unsubscribe = window.flashCreator.onPublisherConnectionStateChanged(setPublisherConnection);
    void window.flashCreator.getPublisherConnectionStatus()
      .then((state) => { if (active) setPublisherConnection(state); })
      .catch(() => undefined);

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (activeSection !== "publisher") return;
    let active = true;

    void Promise.allSettled([
      window.flashCreator.getMediaLibrary(),
      window.flashCreator.getPublishingQueue(),
      window.flashCreator.getPublishingSchedule(),
      window.flashCreator.getPublishingRun(),
    ]).then(([libraryResult, queueResult, scheduleResult, runResult]) => {
      if (!active) return;
      if (libraryResult.status === "fulfilled") {
        setItems(libraryResult.value);
      } else {
        setError(errorMessage(libraryResult.reason));
      }
      if (queueResult.status === "fulfilled") {
        setQueue(queueResult.value);
        setQueueReady(true);
      } else {
        setQueue(EMPTY_QUEUE);
        setQueueReady(false);
        setError(errorMessage(queueResult.reason));
      }
      if (scheduleResult.status === "fulfilled") {
        setSchedule(scheduleResult.value);
        setScheduleSettings(scheduleResult.value?.settings ?? defaultScheduleSettings());
        setScheduleConfigDirty(false);
      } else {
        setSchedule(null);
        setError(errorMessage(scheduleResult.reason));
      }
      if (runResult.status === "fulfilled") {
        setPublishingRun(runResult.value);
      } else {
        setPublishingRun(null);
        setError(errorMessage(runResult.reason));
      }
    }).finally(() => {
      if (active) setLoading(false);
    });

    return () => { active = false; };
  }, [activeSection]);

  useEffect(() => {
    if (!publishingRun) return;
    const queueSignature = scheduleQueueSignature(queue.items.map((item) => item.videoId));
    const currentScheduleSignature = schedule ? publishingScheduleSignature(schedule) : null;
    const isStale = !schedule
      || schedule.isStale
      || publishingRun.queueSignature !== queueSignature
      || publishingRun.scheduleSignature !== currentScheduleSignature;
    setPublishingRun((current) => current && current.isStale !== isStale ? { ...current, isStale } : current);
  }, [queue.items, schedule, publishingRun]);

  useEffect(() => {
    if (!schedule) return;
    const currentSignature = scheduleQueueSignature(queue.items.map((item) => item.videoId));
    const previewSignature = scheduleQueueSignature(schedule.preview.map((item) => item.videoId));
    const isStale = schedule.queueSignature !== currentSignature || previewSignature !== currentSignature;
    setSchedule((current) => current && current.isStale !== isStale ? { ...current, isStale } : current);
  }, [queue.items, schedule]);

  function openSection(section: AppSection): void {
    setError(null);
    setNotice(null);
    if (section === "publisher") {
      setLoading(true);
      setQueueReady(false);
    }
    setActiveSection(section);
  }

  async function handlePublisherConnectionToggle(): Promise<void> {
    setPublisherBrowserBusy(true);
    setPublisherInspection(null);
    setError(null);
    setNotice(null);
    try {
      if (publisherConnection.status === "connected" || publisherConnection.status === "connecting") {
        await window.flashCreator.disconnectPublisherConnection();
        setPublisherConnection(await window.flashCreator.getPublisherConnectionStatus());
        setNotice("Playwright se desconectó; Chrome o Edge y sus pestañas siguen abiertos.");
      } else {
        await window.flashCreator.connectPublisherConnection();
        setPublisherConnection(await window.flashCreator.getPublisherConnectionStatus());
        setNotice("Solicitud iniciada. Aprueba manualmente la pestaña de TikTok Studio en Chrome o Edge.");
      }
    } catch (reason) {
      setError(errorMessage(reason));
      setPublisherConnection(await window.flashCreator.getPublisherConnectionStatus().catch(() => DISCONNECTED_PUBLISHER));
    } finally {
      setPublisherBrowserBusy(false);
    }
  }

  async function handleInspectPublisherStudio(): Promise<void> {
    setPublisherBrowserBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await window.flashCreator.inspectPublisherStudio();
      setPublisherInspection(result);
      setNotice(result.uploadControlDetected
        ? `Lectura completada: ${result.interactiveControlCount} controles; se detectó una etiqueta que podría corresponder a carga. No se hizo clic ni se envió nada.`
        : `Lectura completada: ${result.interactiveControlCount} controles; no se detectó una etiqueta de carga. No se hizo clic ni se envió nada.`);
    } catch (reason) {
      setPublisherInspection(null);
      setError(errorMessage(reason));
    } finally {
      setPublisherBrowserBusy(false);
    }
  }

  async function handleAddVideos(): Promise<void> {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await window.flashCreator.selectMediaFiles();
      const addedCount = Math.max(0, updated.length - items.length);
      setItems(updated);
      if (addedCount > 0) setQueueSortKey(null);
      setNotice(addedCount > 0
        ? `Se agregaron ${addedCount} ${addedCount === 1 ? "video" : "videos"} a tu biblioteca local.`
        : "No se agregaron archivos nuevos. Puedes seleccionar MP4 o MOV que aún no estén en la biblioteca.");
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  async function handleAddFolderToQueue(): Promise<void> {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await window.flashCreator.selectFolderAndQueue();
      setItems(result.library);
      setQueue(result.queue);
      if (result.summary.addedToQueue > 0) setQueueSortKey(null);
      setQueueReady(true);

      if (result.canceled) {
        setNotice("No se seleccionó una carpeta; no se hicieron cambios.");
        return;
      }

      const summary = result.summary;
      if (summary.eligibleFiles === 0) {
        const ignored = summary.skippedUnsupported > 0
          ? ` Se ignoraron ${summary.skippedUnsupported} archivos con otros formatos.`
          : "";
        setNotice(`No se encontraron archivos MP4 o MOV en la carpeta seleccionada.${ignored} No se escanean subcarpetas.`);
        return;
      }

      const details = [
        `${summary.eligibleFiles} ${summary.eligibleFiles === 1 ? "video compatible" : "videos compatibles"} encontrados`,
        `${summary.addedToLibrary} nuevos en biblioteca`,
        `${summary.addedToQueue} agregados a la cola`,
      ];
      if (summary.alreadyQueued > 0) details.push(`${summary.alreadyQueued} ya estaban en la cola`);
      if (summary.skippedUnsupported > 0) details.push(`${summary.skippedUnsupported} archivos ignorados por formato`);
      if (summary.unavailableFiles > 0) details.push(`${summary.unavailableFiles} archivos no disponibles`);
      setNotice(`${details.join(" · ")}. Los nuevos se ordenaron alfabéticamente; no se escanean subcarpetas.`);
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveLibraryVideo(videoId: string): Promise<void> {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await window.flashCreator.removeMediaFile(videoId);
      setItems(updated);
      setNotice("Se quitó de la biblioteca. El archivo original sigue en su carpeta.");
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  async function handleAddToQueue(videoId: string): Promise<void> {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      setQueue(await window.flashCreator.addVideoToQueue(videoId));
      setQueueSortKey(null);
      setQueueReady(true);
      setNotice("Video agregado al final de la cola local.");
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveFromQueue(videoId: string): Promise<void> {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      setQueue(await window.flashCreator.removeVideoFromQueue(videoId));
      setQueueSortKey(null);
      setQueueReady(true);
      setNotice("Video quitado de la cola. Sigue en tu biblioteca local.");
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  async function handleMoveInQueue(videoId: string, direction: -1 | 1): Promise<void> {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      setQueue(await window.flashCreator.moveQueuedVideo(videoId, direction));
      setQueueSortKey(null);
      setQueueReady(true);
      setNotice("Orden de la cola actualizado.");
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  async function handleSortQueue(sortKey: QueueSortKey): Promise<void> {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      setQueue(await window.flashCreator.sortPublishingQueue(sortKey));
      setQueueSortKey(sortKey);
      setQueueReady(true);
      const labels: Record<QueueSortKey, string> = {
        name: "nombre (A–Z)",
        modified: "fecha de modificación (más recientes primero)",
        size: "tamaño (mayores primero)",
      };
      setNotice(`Cola ordenada por ${labels[sortKey]}. Este orden se guardó localmente.`);
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  function changeScheduleSettings(nextSettings: PublishingScheduleSettings): void {
    setScheduleSettings(nextSettings);
    setScheduleConfigDirty(true);
  }

  async function handleRecalculateSchedule(): Promise<void> {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await window.flashCreator.recalculatePublishingSchedule(scheduleSettings);
      setSchedule(updated);
      setScheduleSettings(updated.settings);
      setScheduleConfigDirty(false);
      setNotice(`Vista previa guardada localmente para ${updated.preview.length} videos.`);
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  async function handlePreparePublishingRun(reset: boolean): Promise<void> {
    if (reset && !window.confirm("¿Reiniciar el progreso guardado? Todos los videos volverán a Pendiente. Esto no elimina ni modifica los archivos originales.")) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await window.flashCreator.preparePublishingRun(reset);
      setPublishingRun(updated);
      setNotice(reset
        ? "Se reinició el progreso local. Todos los videos quedaron pendientes."
        : "Flujo local preparado y guardado. Todavía no se ha iniciado ninguna acción en TikTok.");
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  function handleQueueReady(): void {
    setError(null);
    setNotice(null);
    if (queue.items.length === 0) {
      setError("Agrega al menos un video antes de marcar la cola como lista.");
      return;
    }
    const unavailableCount = queue.items.filter((item) => !item.media?.available).length;
    if (unavailableCount > 0) {
      setError(`${unavailableCount} ${unavailableCount === 1 ? "video no está disponible" : "videos no están disponibles"}. Revisa o quita esos archivos antes de continuar.`);
      return;
    }
    setQueueListExpanded(false);
    setSchedulePanelOpen(true);
    setNotice("Cola lista. Configura el inicio y el intervalo; después recalcula para guardar la vista previa.");
  }

  const runtime = window.flashCreator.getRuntimeInfo();
  const sectionName = activeSection === "publisher"
    ? "Agente publicador de TikTok"
    : activeSection === "video-creator"
      ? "Creador de videos"
      : "Inicio";
  const queuedVideoIds = new Set(queue.items.map((item) => item.videoId));
  const libraryGroups = new Map<string, MediaLibraryItem[]>();
  for (const item of items) {
    const folder = sourceFolderPath(item.path);
    const group = libraryGroups.get(folder) ?? [];
    group.push(item);
    libraryGroups.set(folder, group);
  }
  const sortedLibraryGroups = [...libraryGroups.entries()].sort(([left], [right]) => left.localeCompare(right, "es", { numeric: true, sensitivity: "base" }));
  const timeZones = [...new Set([scheduleSettings.timeZone, ...AVAILABLE_TIME_ZONES])].sort((left, right) => left.localeCompare(right));
  const currentQueueSignature = scheduleQueueSignature(queue.items.map((item) => item.videoId));
  const scheduleIsStale = scheduleConfigDirty || Boolean(schedule && (
    schedule.isStale
    || schedule.queueSignature !== currentQueueSignature
    || scheduleQueueSignature(schedule.preview.map((item) => item.videoId)) !== currentQueueSignature
  ));
  const publishingRunIsStale = Boolean(publishingRun && (
    publishingRun.isStale
    || scheduleIsStale
    || publishingRun.queueSignature !== currentQueueSignature
    || !schedule
    || publishingRun.scheduleSignature !== publishingScheduleSignature(schedule)
  ));
  const publishingRunStatusByVideoId = new Map(publishingRun?.items.map((item) => [item.videoId, item.status]) ?? []);
  const publishingRunErrorByVideoId = new Map(publishingRun?.items
    .filter((item) => item.lastError)
    .map((item) => [item.videoId, item.lastError!]) ?? []);
  const completedRunItems = publishingRun?.items.filter((item) => item.status === "completed").length ?? 0;
  const preflight = derivePublisherPreflight({
    queueReady,
    queue,
    schedule,
    scheduleConfigDirty,
    publishingRun,
    connection: publisherConnection,
  });

  return (
    <main className="workspace">
      <header className="topbar">
        <button className="brand-lockup" type="button" onClick={() => openSection("home")} aria-label="Volver al inicio de Flash Creator">
          <FlashCreatorLogo />
          <span className="brand-name">Flash Creator</span>
        </button>
        <div className="topbar-actions">
          {activeSection !== "home" && (
            <button className="section-back-button" type="button" onClick={() => openSection("home")}>
              <span aria-hidden="true">←</span> Inicio
            </button>
          )}
          <span className="status-pill"><span className="status-dot" /> Escritorio · {sectionName}</span>
        </div>
      </header>

      {activeSection === "home" ? (
        <section className="home-page" aria-labelledby="welcome-title">
          <div className="home-welcome">
            <p className="eyebrow">TU ESPACIO CREATIVO</p>
            <h1 id="welcome-title">Bienvenido a <span>Flash Creator</span></h1>
            <p className="description">
              Elige una sección para comenzar. Seguiremos sumando herramientas a tu espacio de trabajo.
            </p>
          </div>

          <div className="modules-grid" aria-label="Secciones de Flash Creator">
            <button className="module-card publisher-module" type="button" onClick={() => openSection("publisher")}>
              <span className="module-icon"><SectionIcon kind="publish" /></span>
              <span className="module-kicker">PUBLICACIÓN</span>
              <strong>Agente publicador de TikTok</strong>
              <span className="module-description">Administra tu biblioteca local de videos y prepara este espacio para el flujo de publicación.</span>
              <span className="module-link">Abrir sección <span aria-hidden="true">→</span></span>
            </button>

            <button className="module-card creator-module" type="button" onClick={() => openSection("video-creator")}>
              <span className="module-icon"><SectionIcon kind="create" /></span>
              <span className="module-kicker">CREACIÓN</span>
              <strong>Creador de videos</strong>
              <span className="module-description">Un espacio reservado para las herramientas de creación de videos que construiremos más adelante.</span>
              <span className="module-link">Abrir sección <span aria-hidden="true">→</span></span>
            </button>
          </div>

          <footer className="home-footer">by: Ricardo Maldonado M</footer>
        </section>
      ) : activeSection === "video-creator" ? (
        <section className="coming-soon" aria-labelledby="creator-title">
          <span className="coming-soon-icon"><SectionIcon kind="create" /></span>
          <p className="eyebrow">SECCIÓN PREPARADA</p>
          <h1 id="creator-title">Creador de videos</h1>
          <p className="description">Esta sección queda lista para una próxima etapa. Todavía no incluye herramientas de creación.</p>
          <button className="primary-button return-button" type="button" onClick={() => openSection("home")}>Volver al inicio</button>
        </section>
      ) : (
        <>
          <section className="intro" aria-labelledby="library-title">
            <p className="eyebrow">AGENTE PUBLICADOR DE TIKTOK</p>
            <h1 id="library-title">Tu biblioteca de videos, en este equipo.</h1>
            <p className="description">
              Selecciona una carpeta para agregar sus videos MP4 o MOV del nivel principal a la biblioteca y a la cola,
              en orden alfabético y hasta 90 elementos. Los archivos originales permanecen en su ubicación; no se copian ni se suben.
            </p>
          </section>

          {error && <div className="message error-message page-message" role="alert">{error}</div>}
          {notice && <div className="message notice-message page-message" role="status">{notice}</div>}

          <section className="library-card" aria-labelledby="library-section-title">
            <div className="library-header">
              <div>
                <h2 id="library-section-title">Biblioteca local</h2>
                <p>{items.length} {items.length === 1 ? "video" : "videos"} registrados</p>
              </div>
              <div className="library-actions">
                <button className="folder-queue-button" type="button" onClick={handleAddFolderToQueue} disabled={busy || loading}>
                  {busy ? "Procesando…" : "Agregar carpeta a cola"}
                </button>
                <button className="secondary-button" type="button" onClick={handleAddVideos} disabled={busy || loading}>
                  <span className="plus-mark" aria-hidden="true">+</span>
                  Agregar videos
                </button>
              </div>
            </div>

            {loading ? (
              <div className="empty-state" role="status">Cargando biblioteca y cola local…</div>
            ) : items.length === 0 ? (
              <div className="empty-state">
                <span className="empty-mark" aria-hidden="true">FC</span>
                <strong>Aún no hay videos en la biblioteca</strong>
                <span>Selecciona una carpeta para agregar sus videos MP4 o MOV directamente a biblioteca y cola.</span>
              </div>
            ) : (
              <ul className="library-folder-list" aria-label="Carpetas de origen de la biblioteca local">
                {sortedLibraryGroups.map(([folderPath, folderItems]) => (
                  <LibraryFolderGroup
                    key={folderPath}
                    folderPath={folderPath}
                    items={folderItems}
                    queueIds={queuedVideoIds}
                    isOpen={expandedFolders.has(folderPath)}
                    disabled={busy || loading || !queueReady}
                    queueFull={queue.items.length >= MAX_PUBLISHING_QUEUE_ITEMS}
                    onToggle={() => setExpandedFolders((current) => {
                      const next = new Set(current);
                      if (next.has(folderPath)) next.delete(folderPath);
                      else next.add(folderPath);
                      return next;
                    })}
                    onAddToQueue={(videoId) => void handleAddToQueue(videoId)}
                    onRemove={(videoId) => void handleRemoveLibraryVideo(videoId)}
                  />
                ))}
              </ul>
            )}

            <div className="privacy-note">
              <span className="privacy-indicator" aria-hidden="true" />
              Solo se guardan metadatos y la ruta local. El video original no se copia ni se envía a un servidor.
            </div>
          </section>

          <section className="queue-card" aria-labelledby="queue-title">
            <div className="queue-header">
              <div>
                <h2 id="queue-title">Cola de publicación</h2>
                <p>{queue.items.length}/{MAX_PUBLISHING_QUEUE_ITEMS} videos · {queueSortKey ? "orden automático" : "orden actual"}</p>
              </div>
              <div className="queue-sort-controls" role="group" aria-label="Ordenar la cola">
                <span>Ordenar:</span>
                <button type="button" onClick={() => void handleSortQueue("name")} disabled={busy || queue.items.length < 2} aria-pressed={queueSortKey === "name"} title="Orden alfabético A–Z">Nombre</button>
                <button type="button" onClick={() => void handleSortQueue("modified")} disabled={busy || queue.items.length < 2} aria-pressed={queueSortKey === "modified"} title="Más recientemente modificados primero">Fecha</button>
                <button type="button" onClick={() => void handleSortQueue("size")} disabled={busy || queue.items.length < 2} aria-pressed={queueSortKey === "size"} title="Archivos más grandes primero">Tamaño</button>
              </div>
              <span className="queue-count" aria-label={`${queue.items.length} de ${MAX_PUBLISHING_QUEUE_ITEMS} videos en cola`}>{queue.items.length}/{MAX_PUBLISHING_QUEUE_ITEMS}</span>
            </div>

            {queueReady && queue.items.length > 0 && (
              <div className="list-disclosure-row">
                <span>{queue.items.length} videos en cola · {queueListExpanded ? "lista desplegada" : "lista minimizada"}</span>
                <button
                  className="list-disclosure-button"
                  type="button"
                  onClick={() => setQueueListExpanded((expanded) => !expanded)}
                  aria-expanded={queueListExpanded}
                  aria-controls="publishing-queue-list"
                >
                  {queueListExpanded ? "Minimizar lista" : "Ver lista"}
                  <span aria-hidden="true">{queueListExpanded ? "⌃" : "⌄"}</span>
                </button>
              </div>
            )}

            {!queueReady ? (
              <div className="queue-empty" role="status">La cola no está disponible hasta que se pueda leer de forma segura.</div>
            ) : queue.items.length === 0 ? (
              <div className="queue-empty">
                <strong>La cola está vacía</strong>
                <span>Elige una carpeta para cargar todos sus videos compatibles directamente aquí.</span>
              </div>
            ) : (
              <ol id="publishing-queue-list" className="queue-list" aria-label="Orden de la cola de publicación" hidden={!queueListExpanded}>
                {queue.items.map((queuedItem, index) => {
                  const media = queuedItem.media;
                  const fileState = !media || !media.available
                    ? { label: "No disponible", className: "missing" }
                    : media.changedSinceAdded
                      ? { label: "Archivo modificado", className: "changed" }
                      : { label: "Disponible", className: "available" };
                  const name = media?.name ?? "Video no encontrado en la biblioteca";

                  return (
                    <li className="queue-row" key={queuedItem.videoId}>
                      <span className="queue-position">{String(index + 1).padStart(2, "0")}</span>
                      <div className="queue-media-info">
                        <strong title={name}>{name}</strong>
                        <span className={`file-state ${fileState.className}`}><span className="state-dot" />{fileState.label}</span>
                      </div>
                      <div className="queue-controls" aria-label={`Controles para ${name}`}>
                        <button
                          className="queue-order-button"
                          type="button"
                          onClick={() => void handleMoveInQueue(queuedItem.videoId, -1)}
                          disabled={busy || index === 0}
                          aria-label={`Mover ${name} arriba`}
                          title="Mover arriba"
                        >↑</button>
                        <button
                          className="queue-order-button"
                          type="button"
                          onClick={() => void handleMoveInQueue(queuedItem.videoId, 1)}
                          disabled={busy || index === queue.items.length - 1}
                          aria-label={`Mover ${name} abajo`}
                          title="Mover abajo"
                        >↓</button>
                        <button
                          className="remove-button queue-remove-button"
                          type="button"
                          onClick={() => void handleRemoveFromQueue(queuedItem.videoId)}
                          disabled={busy}
                          aria-label={`Quitar ${name} de la cola`}
                          title="Quitar de la cola; conservar en la biblioteca"
                        >Quitar</button>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}

            <div className="queue-finish-row">
              <span>Cuando revises el orden, continúa a configurar las fechas y el intervalo.</span>
              <button className="queue-finish-button" type="button" onClick={handleQueueReady} disabled={!queueReady || busy || queue.items.length === 0}>
                Listo <span aria-hidden="true">→</span>
              </button>
            </div>

            <div className="privacy-note queue-privacy-note">
              <span className="privacy-indicator" aria-hidden="true" />
              La cola local solo guarda el ID y el orden. Quitar un video de la cola no lo elimina de la biblioteca ni de tu PC.
            </div>
          </section>

          {schedulePanelOpen && (
            <section className="schedule-card" aria-labelledby="schedule-title">
              <div className="schedule-header">
                <div>
                  <p className="eyebrow">SIGUIENTE PASO · AGENDA LOCAL</p>
                  <h2 id="schedule-title">Programa la fecha y el intervalo</h2>
                  <p>Máximo {MAX_POSTS_PER_LOCAL_DAY} videos por día calendario en la zona horaria seleccionada.</p>
                </div>
                <button className="schedule-close-button" type="button" onClick={() => setSchedulePanelOpen(false)}>Cerrar</button>
              </div>

              <div className="schedule-form">
                <label className="schedule-field">
                  <span>Fecha inicial</span>
                  <input
                    type="date"
                    value={scheduleSettings.startDate}
                    onChange={(event) => changeScheduleSettings({ ...scheduleSettings, startDate: event.target.value })}
                    disabled={busy}
                  />
                </label>
                <label className="schedule-field">
                  <span>Hora inicial</span>
                  <input
                    type="time"
                    value={scheduleSettings.startTime}
                    onChange={(event) => changeScheduleSettings({ ...scheduleSettings, startTime: event.target.value })}
                    disabled={busy}
                  />
                </label>
                <div className="schedule-field interval-field">
                  <span>Intervalo entre videos</span>
                  <div className="interval-inputs">
                    <label><input type="number" min="0" max="720" step="1" value={scheduleSettings.intervalHours} onChange={(event) => changeScheduleSettings({ ...scheduleSettings, intervalHours: Number(event.target.value) })} disabled={busy} /><span>horas</span></label>
                    <label><input type="number" min="0" max="59" step="1" value={scheduleSettings.intervalMinutes} onChange={(event) => changeScheduleSettings({ ...scheduleSettings, intervalMinutes: Number(event.target.value) })} disabled={busy} /><span>minutos</span></label>
                  </div>
                </div>
                <label className="schedule-field timezone-field">
                  <span>Zona horaria</span>
                  <select value={scheduleSettings.timeZone} onChange={(event) => changeScheduleSettings({ ...scheduleSettings, timeZone: event.target.value })} disabled={busy}>
                    {timeZones.map((timeZone) => <option key={timeZone} value={timeZone}>{timeZone.replaceAll("_", " ")}</option>)}
                  </select>
                </label>
              </div>

              {scheduleIsStale && (
                <div className="schedule-stale" role="status">
                  La configuración o el orden de la cola cambió. La vista previa guardada está desactualizada; recalcula antes de continuar.
                </div>
              )}

              <div className="schedule-actions">
                <span>Se guardan localmente la configuración, la zona horaria y cada fecha calculada.</span>
                <button className="primary-button" type="button" onClick={() => void handleRecalculateSchedule()} disabled={busy || queue.items.length === 0}>
                  {busy ? "Calculando…" : "Guardar y recalcular vista previa"}
                </button>
              </div>

              {!schedule || schedule.preview.length === 0 ? (
                <div className="schedule-empty">Todavía no hay una vista previa calculada.</div>
              ) : (
                <>
                  <div className="preview-heading">
                    <h3>Vista previa {scheduleIsStale ? "(desactualizada)" : "guardada"}</h3>
                    <span>{schedule.preview.length} videos · calculada {formatScheduledDate(schedule.calculatedAt, schedule.settings.timeZone)}</span>
                    <button
                      className="list-disclosure-button schedule-preview-toggle"
                      type="button"
                      onClick={() => setSchedulePreviewExpanded((expanded) => !expanded)}
                      aria-expanded={schedulePreviewExpanded}
                      aria-controls="schedule-preview-list"
                    >
                      {schedulePreviewExpanded ? "Minimizar horarios" : "Ver horarios"}
                      <span aria-hidden="true">{schedulePreviewExpanded ? "⌃" : "⌄"}</span>
                    </button>
                  </div>
                  <ol id="schedule-preview-list" className="schedule-preview-list" aria-label="Fechas y horas previstas por video" hidden={!schedulePreviewExpanded}>
                    {schedule.preview.map((entry, index) => {
                      const queued = queue.items.find((item) => item.videoId === entry.videoId);
                      return (
                        <li key={entry.videoId}>
                          <span className="preview-position">{String(index + 1).padStart(2, "0")}</span>
                          <strong title={queued?.media?.name ?? entry.videoId}>{queued?.media?.name ?? "Video no encontrado en la cola"}</strong>
                          <time dateTime={entry.scheduledAt}>{formatScheduledDate(entry.scheduledAt, schedule.settings.timeZone)}</time>
                          <span className={`run-status ${publishingRunStatusByVideoId.get(entry.videoId) ?? "unprepared"}`}>
                            title={publishingRunErrorByVideoId.get(entry.videoId)}
                            {publishingRunStatusByVideoId.has(entry.videoId)
                              ? runStatusLabel(publishingRunStatusByVideoId.get(entry.videoId)!)
                              : "Sin preparar"}
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                </>
              )}

              <div className="run-preparation">
                <div>
                  <h3>Progreso del flujo</h3>
                  {!publishingRun ? (
                    <p>Aún no hay progreso preparado. Al prepararlo, cada video queda registrado como pendiente.</p>
                  ) : (
                    <p>
                      {publishingRunIsStale ? "El progreso corresponde a otra versión de la cola o la agenda." : `${completedRunItems} de ${publishingRun.items.length} videos completados.`}
                      {publishingRunIsStale ? " Recalcula la agenda y reinicia explícitamente para crear un plan nuevo." : " El estado se conserva si cierras y vuelves a abrir la aplicación."}
                    </p>
                  )}
                </div>
                {!publishingRun ? (
                  <button className="primary-button" type="button" onClick={() => void handlePreparePublishingRun(false)} disabled={busy || !schedule || scheduleIsStale || queue.items.length === 0}>
                    {busy ? "Preparando…" : "Preparar progreso local"}
                  </button>
                ) : (
                  <button className="secondary-button run-reset-button" type="button" onClick={() => void handlePreparePublishingRun(true)} disabled={busy || !schedule || scheduleIsStale || queue.items.length === 0}>
                    Reiniciar progreso
                  </button>
                )}
              </div>

              <div className="privacy-note">
                <span className="privacy-indicator" aria-hidden="true" />
                El progreso y la agenda se guardan localmente. La comprobación usa el título y la URL de pestañas autorizadas; no extrae el contenido visible ni cookies, y no hace clics, cargas o publicaciones.
              </div>
            </section>
          )}

          <section className={`preflight-card ${preflight.state}`} aria-labelledby="preflight-title">
            <div className="preflight-header">
              <div>
                <p className="eyebrow">PRÓXIMO PASO · SOLO LECTURA</p>
                <h2 id="preflight-title">Comprobación previa</h2>
                <p>Revisa el siguiente video, su horario local y los requisitos antes de continuar.</p>
              </div>
              <span className={`preflight-state-pill ${preflight.state}`} role="status">
                <span className="state-dot" /> {preflightStatusLabel(preflight.state)}
              </span>
            </div>

            <p className="preflight-summary" role="status">{preflight.summary}</p>

            {preflight.nextItem ? (
              <div className="preflight-next-item">
                <span className="preflight-position">{String(preflight.nextItem.position).padStart(2, "0")}</span>
                <div className="preflight-video-info">
                  <strong title={preflight.nextItem.videoName ?? undefined}>
                    {preflight.nextItem.videoName ?? "Video sin datos de archivo"}
                  </strong>
                  <span>Archivo: {preflightFileLabel(preflight.nextItem.fileStatus)}</span>
                  <span>Progreso: {preflightProgressLabel(preflight.nextItem.progressStatus)}</span>
                </div>
                <div className="preflight-time">
                  <span>Horario previsto</span>
                  {preflight.nextItem.scheduledAt && preflight.nextItem.timeZone ? (
                    <time dateTime={preflight.nextItem.scheduledAt}>
                      {formatScheduledDate(preflight.nextItem.scheduledAt, preflight.nextItem.timeZone)}
                    </time>
                  ) : (
                    <strong>No disponible</strong>
                  )}
                </div>
              </div>
            ) : (
              <div className="preflight-empty">{preflight.summary}</div>
            )}

            {preflight.warnings.length > 0 && (
              <ul className="preflight-warnings" aria-label="Requisitos pendientes">
                {preflight.warnings.map((warning) => <li key={warning}>{warning}</li>)}
              </ul>
            )}

            <div className="privacy-note preflight-privacy-note">
              <span className="privacy-indicator" aria-hidden="true" />
              Solo consulta metadatos locales y el estado de conexión. No hace clics, navegación, cargas ni publicaciones.
            </div>
          </section>

          <section className="browser-card" aria-labelledby="browser-card-title">
            <div className="browser-card-copy">
              <p className="eyebrow">PUENTE LOCAL · EXTENSIÓN PLAYWRIGHT</p>
              <h2 id="browser-card-title">Conecta una pestaña existente</h2>
              <p>
                Usa Chrome o Edge con la extensión oficial de Playwright instalada. Aprueba manualmente la pestaña abierta de TikTok Studio;
                antes de inspeccionarla, deja activa esa pestaña en Chrome o Edge. La conexión comprueba la lista de pestañas. Si pulsas «Inspeccionar interfaz», Flash Creator lee el árbol accesible, lo procesa localmente y muestra solo un resumen; no guarda el texto ni lo envía a servicios externos, y no hace clics, navega, carga o publica.
              </p>
            </div>
            <div className="browser-card-actions">
              <span className={`browser-state-pill ${publisherConnection.status}`} role="status">
                <span className="state-dot" /> {publisherConnection.status === "connected"
                  ? "Extensión conectada"
                  : publisherConnection.status === "connecting"
                    ? "Esperando aprobación"
                    : publisherConnection.status === "error"
                      ? "Error de conexión"
                      : "Desconectada"}
              </span>
              {publisherConnection.status === "connected" && (
                <span className={`browser-state-pill studio-tab-${publisherConnection.studioTabDetected === true ? "detected" : "missing"}`} role="status">
                  <span className="state-dot" /> {publisherConnection.studioTabDetected === true
                    ? "TikTok Studio detectado"
                    : "TikTok Studio no detectado"}
                </span>
              )}
              <p className={`browser-connection-detail ${publisherConnection.status}`} role={publisherConnection.status === "error" ? "alert" : "status"}>
                {publisherConnection.message}
              </p>
              {publisherInspection && (
                <p className="browser-inspection-result" role="status">
                  Inspección: {publisherInspection.interactiveControlCount} controles accesibles; {publisherInspection.uploadControlDetected
                    ? "se detectó una etiqueta que podría indicar carga."
                    : "no se detectó una etiqueta de carga."} Detección orientativa; no se realizó ninguna acción.
                </p>
              )}
              {publisherConnection.status === "connected" && publisherConnection.studioTabDetected === true && (
                <button
                  className="secondary-button browser-action-button"
                  type="button"
                  onClick={() => void handleInspectPublisherStudio()}
                  disabled={publisherBrowserBusy}
                >
                  {publisherBrowserBusy ? "Leyendo…" : "Inspeccionar interfaz"}
                </button>
              )}
              <button
                className={`${publisherConnection.status === "connected" ? "secondary-button" : "primary-button"} browser-action-button`}
                type="button"
                onClick={() => void handlePublisherConnectionToggle()}
                disabled={publisherBrowserBusy}
              >
                {publisherBrowserBusy
                  ? "Procesando…"
                  : publisherConnection.status === "connecting"
                    ? "Cancelar conexión"
                    : publisherConnection.status === "connected"
                      ? "Desconectar"
                      : "Conectar Playwright"}
              </button>
            </div>
          </section>

          <footer className="runtime-card" aria-label="Versiones del runtime">
            <span>Entorno local</span>
            <div><strong>Electron</strong><code>{runtime.electron}</code></div>
            <div><strong>Chromium</strong><code>{runtime.chromium}</code></div>
            <div><strong>Node</strong><code>{runtime.node}</code></div>
          </footer>
        </>
      )}
    </main>
  );
}
