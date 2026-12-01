import { useMemo } from "react";

export function App() {
  const runtime = useMemo(() => window.flashCreator.getRuntimeInfo(), []);

  return (
    <main className="workspace">
      <header className="topbar">
        <div className="brand-lockup" aria-label="Flash Creator">
          <span className="brand-mark">FC</span>
          <span className="brand-name">Flash Creator</span>
        </div>
        <span className="status-pill"><span className="status-dot" /> Escritorio · prototipo</span>
      </header>

      <section className="welcome-card" aria-labelledby="welcome-title">
        <p className="eyebrow">ESTUDIO LOCAL DE CONTENIDO</p>
        <h1 id="welcome-title">La base de escritorio está lista.</h1>
        <p className="description">
          Este primer paso solo valida la ventana de Electron, React y el puente seguro.
          La biblioteca, la cola y Playwright se incorporarán en pasos posteriores.
        </p>
        <div className="next-step">
          <span className="next-step-index">01</span>
          <div>
            <strong>Siguiente etapa</strong>
            <span>Diseñar la biblioteca local de videos y su cola.</span>
          </div>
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
