import { useState } from "react";
import { ArrowLeft, Check, Copy } from "lucide-react";
import { Link } from "wouter";
import { toast } from "sonner";
import { EXTERNAL_BUSINESS_PROMPT, EXTERNAL_SKILL_PROMPT } from "@/lib/externalAgentPrompt";

function CopyPromptButton({ prompt }: { prompt: string }) {
  const [copied, setCopied] = useState(false);
  const copyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
      toast.success("Prompt copiado", { description: "Pégalo en el agente que uses y pide el archivo .md." });
    } catch {
      toast.error("No se pudo copiar automáticamente", { description: "Selecciona el texto del prompt y cópialo manualmente." });
    }
  };
  return <button type="button" className="wa-secondary-button" onClick={() => void copyPrompt()}>{copied ? <Check size={14} /> : <Copy size={14} />} {copied ? "¡Copiado!" : "Copiar prompt"}</button>;
}

export default function FreeModelInstructions() {
  return <div className="wa-knowledge-form">
    <header className="wa-knowledge-heading">
      <div>
        <div className="wa-settings-kicker">MODELOS GRATUITOS DE OPENROUTER</div>
        <h2>Crea tus archivos con otro agente</h2>
        <p>Tu modelo free no los procesa. No importa: tu agente de siempre sí. Solo tienes que importar el archivo.</p>
      </div>
      <Link href="/ajustes/conocimiento" className="wa-secondary-button"><ArrowLeft size={15} /> Volver a Conocimiento</Link>
    </header>

    <section className="wa-knowledge-section" aria-labelledby="free-skill-title">
      <div className="wa-knowledge-section-heading"><span className="wa-knowledge-step">01</span><div><h3 id="free-skill-title">Crear características del agente</h3><p>Las habilidades: cómo debe responder tu agente.</p></div></div>
      <div className="wa-free-route">
        <div className="wa-free-route-steps">
          <ol className="wa-knowledge-steps">
            <li>Ve a <strong>tu agente</strong> (ChatGPT, Claude, etc.).</li>
            <li><strong>Copia el prompt de la derecha</strong> y edítalo con las características que quieres.</li>
            <li>Tu IA te generará <strong>archivos .md</strong>. Impórtalos con el botón <strong>“Agregar skill”</strong> de Habilidades del agente.</li>
          </ol>
          <Link href="/ajustes/conocimiento" className="wa-secondary-button">Ir a Habilidades del agente</Link>
        </div>
        <div className="wa-free-route-prompt">
          <pre className="wa-skills-external-prompt">{EXTERNAL_SKILL_PROMPT}</pre>
          <div className="wa-knowledge-import-actions"><CopyPromptButton prompt={EXTERNAL_SKILL_PROMPT} /></div>
        </div>
      </div>
    </section>

    <section className="wa-knowledge-section" aria-labelledby="free-business-title">
      <div className="wa-knowledge-section-heading"><span className="wa-knowledge-step">02</span><div><h3 id="free-business-title">Crear datos del negocio</h3><p>Las fichas: qué vende y ofrece tu negocio.</p></div></div>
      <div className="wa-free-route">
        <div className="wa-free-route-steps">
          <ol className="wa-knowledge-steps">
            <li>Ve a <strong>tu agente</strong> (ChatGPT, Claude, etc.).</li>
            <li><strong>Copia el prompt de la derecha</strong> y agrégale el link de tu página, archivos de texto o documentos, según te permita tu agente.</li>
            <li>Tu IA te generará <strong>archivos .md</strong>. Impórtalos con el botón <strong>“Agregar ficha”</strong> de Datos del negocio. Son fichas privadas de tu negocio: no se comparten ni van a la biblioteca de skills.</li>
          </ol>
          <Link href="/ajustes/conocimiento" className="wa-secondary-button">Ir a Datos del negocio</Link>
        </div>
        <div className="wa-free-route-prompt">
          <pre className="wa-skills-external-prompt">{EXTERNAL_BUSINESS_PROMPT}</pre>
          <div className="wa-knowledge-import-actions"><CopyPromptButton prompt={EXTERNAL_BUSINESS_PROMPT} /></div>
        </div>
      </div>
    </section>
  </div>;
}
