import { useEffect, useState } from "react";
import type { MediaLibraryItem } from "../../shared/media";

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Ocurrió un error al acceder a la biblioteca local.";
}

export function App() {
  const [items, setItems] = useState<MediaLibraryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    window.flashCreator.getMediaLibrary()
      .then((library) => { if (active) setItems(library); })
      .catch((reason: unknown) => { if (active) setError(errorMessage(reason)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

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

  async function handleRemove(videoId: string): Promise<void> {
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

  const runtime = window.flashCreator.getRuntimeInfo();

  return (
    <main className="workspace">
      <header className="topbar">
        <div className="brand-lockup" aria-label="Flash Creator">
          <span className="brand-mark">FC</span>
          <span className="brand-name">Flash Creator</span>
        </div>
        <span className="status-pill"><span className="status-dot" /> Escritorio · biblioteca local</span>
      </header>

      <section className="intro" aria-labelledby="library-title">
        <p className="eyebrow">ESTUDIO LOCAL DE CONTENIDO</p>
        <h1 id="library-title">Tu biblioteca de videos, en este equipo.</h1>
        <p className="description">
          Agrega clips MP4 o MOV para organizarlos en Flash Creator. La app guarda la referencia local;
          no copia ni sube el archivo.
        </p>
      </section>

      <section className="library-card" aria-labelledby="library-section-title">
        <div className="library-header">
          <div>
            <h2 id="library-section-title">Biblioteca local</h2>
            <p>{items.length} {items.length === 1 ? "video" : "videos"} registrados</p>
          </div>
          <button className="primary-button" type="button" onClick={handleAddVideos} disabled={busy || loading}>
            <span className="plus-mark" aria-hidden="true">+</span>
            {busy ? "Procesando…" : "Agregar videos"}
          </button>
        </div>

        {error && <div className="message error-message" role="alert">{error}</div>}
        {notice && <div className="message notice-message" role="status">{notice}</div>}

        {loading ? (
          <div className="empty-state" role="status">Cargando la biblioteca guardada en este equipo…</div>
        ) : items.length === 0 ? (
          <div className="empty-state">
            <span className="empty-mark" aria-hidden="true">FC</span>
            <strong>Aún no hay videos en la biblioteca</strong>
            <span>Selecciona uno o varios archivos MP4 o MOV para empezar.</span>
          </div>
        ) : (
          <ul className="media-list" aria-label="Videos de la biblioteca local">
            {items.map((item) => {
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
                    className="remove-button"
                    type="button"
                    onClick={() => void handleRemove(item.id)}
                    disabled={busy}
                    aria-label={`Quitar ${item.name} de la biblioteca`}
                    title="Quitar de la biblioteca; no elimina el archivo original"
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

      <footer className="runtime-card" aria-label="Versiones del runtime">
        <span>Entorno local</span>
        <div><strong>Electron</strong><code>{runtime.electron}</code></div>
        <div><strong>Chromium</strong><code>{runtime.chromium}</code></div>
        <div><strong>Node</strong><code>{runtime.node}</code></div>
      </footer>
    </main>
  );
}
