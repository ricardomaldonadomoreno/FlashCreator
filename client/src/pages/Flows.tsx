import { ArrowRight, CircleCheck, FileText, GitBranch, MessageSquare, Plus, Sparkles, Zap } from "lucide-react";
import { Link } from "wouter";
import WaAppShell from "@/components/WaAppShell";

const previewSteps = [
  { number: "01", icon: MessageSquare, title: "Bienvenida", text: "Hola {{nombre}}, gracias por escribirnos." },
  { number: "02", icon: GitBranch, title: "Pregunta con opciones", text: "¿Qué necesitas hoy?" },
  { number: "03", icon: CircleCheck, title: "Respuesta y cierre", text: "El flujo responde y termina la conversación." },
];

export default function Flows() {
  return (
    <WaAppShell>
      <div className="wa-flows-page">
        <header className="wa-flows-header">
          <div>
            <div className="wa-eyebrow">AUTOMATIZACIÓN SIMPLE</div>
            <h1>Flujos</h1>
            <p>Crea conversaciones guiadas con mensajes claros, sin depender de la IA.</p>
          </div>
          <button type="button" className="wa-primary-button wa-flows-create-button" disabled title="El editor se habilitará en el siguiente paso">
            <Plus size={15} /> Crear flujo
          </button>
        </header>

        <main className="wa-flows-content">
          <section className="wa-flows-hero-card">
            <div className="wa-flows-hero-copy">
              <span className="wa-flows-icon-badge"><GitBranch size={22} /></span>
              <div>
                <h2>Tu primer flujo empieza aquí</h2>
                <p>Un flujo organiza los mensajes de una conversación: saluda, pregunta, dirige al cliente y cierra sin llamadas complicadas.</p>
                <div className="wa-flows-actions-row">
                  <button type="button" className="wa-secondary-button" disabled title="La importación Markdown se habilitará en el siguiente paso"><FileText size={14} /> Importar Markdown</button>
                  <span className="wa-flows-coming-soon"><Zap size={12} /> Editor paso a paso próximamente</span>
                </div>
              </div>
            </div>
            <div className="wa-flows-status-note">
              <span className="wa-flows-status-dot" />
              Los flujos están apagados hasta conectarlos
            </div>
          </section>

          <section className="wa-flows-layout-grid">
            <div className="wa-flows-preview-card">
              <div className="wa-flows-section-heading">
                <div>
                  <div className="wa-eyebrow">VISTA PREVIA</div>
                  <h2>Así funcionará</h2>
                </div>
                <span className="wa-flows-draft-pill">Borrador</span>
              </div>
              <div className="wa-flows-step-list">
                {previewSteps.map(({ number, icon: Icon, title, text }, index) => (
                  <div className="wa-flows-step" key={title}>
                    <div className="wa-flows-step-marker"><span>{number}</span><Icon size={15} /></div>
                    <div className="wa-flows-step-copy"><strong>{title}</strong><p>{text}</p></div>
                    {index < previewSteps.length - 1 && <ArrowRight className="wa-flows-step-arrow" size={15} />}
                  </div>
                ))}
              </div>
            </div>

            <aside className="wa-flows-help-card">
              <span className="wa-flows-help-icon"><Sparkles size={17} /></span>
              <div>
                <h3>Diseñado para ser fácil</h3>
                <p>Podrás describir tu negocio en Markdown y convertirlo en una conversación ordenada. Después podrás revisar cada mensaje antes de activarlo.</p>
                <Link href="/ajustes/agente" className="wa-flows-help-link">Ver configuración del agente <ArrowRight size={13} /></Link>
              </div>
            </aside>
          </section>
        </main>
      </div>
    </WaAppShell>
  );
}
