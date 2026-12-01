import { useEffect, useState } from "react";
import type { MediaLibraryItem } from "../../shared/media";
import { MAX_PUBLISHING_QUEUE_ITEMS, type PublishingQueueView } from "../../shared/queue";

type AppSection = "home" | "publisher" | "video-creator";

const EMPTY_QUEUE: PublishingQueueView = {
  version: 1,
  updatedAt: "",
  items: [],
};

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

export function App() {
  const [activeSection, setActiveSection] = useState<AppSection>("home");
  const [items, setItems] = useState<MediaLibraryItem[]>([]);
  const [queue, setQueue] = useState<PublishingQueueView>(EMPTY_QUEUE);
  const [queueReady, setQueueReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (activeSection !== "publisher") return;
    let active = true;

    void Promise.allSettled([
      window.flashCreator.getMediaLibrary(),
      window.flashCreator.getPublishingQueue(),
    ]).then(([libraryResult, queueResult]) => {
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
    }).finally(() => {
      if (active) setLoading(false);
    });

    return () => { active = false; };
  }, [activeSection]);

  function openSection(section: AppSection): void {
    setError(null);
    setNotice(null);
    if (section === "publisher") {
      setLoading(true);
      setQueueReady(false);
    }
    setActiveSection(section);
  }

  async function handleAddVideos(): Promise<void> {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await window.flashCreator.selectMediaFiles();
      const addedCount = Math.max(0, updated.length - items.length);
      setItems(updated);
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
      setQueueReady(true);
      setNotice("Orden de la cola actualizado.");
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  const runtime = window.flashCreator.getRuntimeInfo();
  const sectionName = activeSection === "publisher"
    ? "Agente publicador de TikTok"
    : activeSection === "video-creator"
      ? "Creador de videos"
      : "Inicio";
  const queuedVideoIds = new Set(queue.items.map((item) => item.videoId));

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
              <ul className="media-list" aria-label="Videos de la biblioteca local">
                {items.map((item) => {
                  const isQueued = queuedVideoIds.has(item.id);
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
                      <span className={`file-state ${fileState.className}`}>
                        <span className="state-dot" />{fileState.label}
                      </span>
                      <button
                        className={`queue-add-button${isQueued ? " is-queued" : ""}`}
                        type="button"
                        onClick={() => void handleAddToQueue(item.id)}
                        disabled={busy || loading || !queueReady || !item.available || isQueued || queue.items.length >= MAX_PUBLISHING_QUEUE_ITEMS}
                        aria-label={isQueued ? `${item.name} ya está en la cola` : `Agregar ${item.name} a la cola`}
                        title={!item.available ? "El archivo original no está disponible" : isQueued ? "Este video ya está en la cola" : queue.items.length >= MAX_PUBLISHING_QUEUE_ITEMS ? `La cola llegó al límite de ${MAX_PUBLISHING_QUEUE_ITEMS} videos` : "Agregar al final de la cola local"}
                      >
                        {isQueued ? "En cola" : "Agregar a cola"}
                      </button>
                      <button
                        className="remove-button"
                        type="button"
                        onClick={() => void handleRemoveLibraryVideo(item.id)}
                        disabled={busy || !queueReady || isQueued}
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

            <div className="privacy-note">
              <span className="privacy-indicator" aria-hidden="true" />
              Solo se guardan metadatos y la ruta local. El video original no se copia ni se envía a un servidor.
            </div>
          </section>

          <section className="queue-card" aria-labelledby="queue-title">
            <div className="queue-header">
              <div>
                <h2 id="queue-title">Cola de publicación</h2>
                <p>{queue.items.length}/{MAX_PUBLISHING_QUEUE_ITEMS} videos · orden local</p>
              </div>
              <span className="queue-count" aria-label={`${queue.items.length} de ${MAX_PUBLISHING_QUEUE_ITEMS} videos en cola`}>{queue.items.length}/{MAX_PUBLISHING_QUEUE_ITEMS}</span>
            </div>

            {!queueReady ? (
              <div className="queue-empty" role="status">La cola no está disponible hasta que se pueda leer de forma segura.</div>
            ) : queue.items.length === 0 ? (
              <div className="queue-empty">
                <strong>La cola está vacía</strong>
                <span>Elige una carpeta para cargar todos sus videos compatibles directamente aquí.</span>
              </div>
            ) : (
              <ol className="queue-list" aria-label="Orden de la cola de publicación">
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

            <div className="privacy-note queue-privacy-note">
              <span className="privacy-indicator" aria-hidden="true" />
              La cola local solo guarda el ID y el orden. Quitar un video de la cola no lo elimina de la biblioteca ni de tu PC.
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
