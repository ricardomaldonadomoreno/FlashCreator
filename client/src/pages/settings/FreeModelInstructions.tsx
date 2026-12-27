import { useState } from "react";
import { ArrowLeft, Check, Copy } from "lucide-react";
import { Link } from "wouter";
import { toast } from "sonner";
import { EXTERNAL_BUSINESS_PROMPT, EXTERNAL_SKILL_PROMPT } from "@/lib/externalAgentPrompt";

type PromptKind = "skill" | "business";

export default function FreeModelInstructions() {
  const [kind, setKind] = useState<PromptKind>("skill");
  const [topic, setTopic] = useState("");
  const [copied, setCopied] = useState(false);
  const prompt = kind === "skill"
    ? topic.trim() ? `Tema de la habilidad que necesito: ${topic.trim()}\n\n${EXTERNAL_SKILL_PROMPT}` : EXTERNAL_SKILL_PROMPT
    : EXTERNAL_BUSINESS_PROMPT;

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

  return <div className="wa-knowledge-form">
    <header className="wa-knowledge-heading">
      <div>
        <div className="wa-settings-kicker">MODELOS GRATUITOS DE OPENROUTER</div>
        <h2>Crear habilidades y datos con otro agente</h2>
        <p>Los modelos gratuitos tienen límites diarios y de velocidad. Por eso la ruta recomendada es crear los archivos con un agente externo e importarlos aquí: importar un archivo ya hecho no usa el modelo fijo de la app.</p>
      </div>
      <Link href="/ajustes/conocimiento" className="wa-secondary-button"><ArrowLeft size={15} /> Volver a Conocimiento</Link>
    </header>

    <section className="wa-knowledge-section" aria-labelledby="free-instructions-title">
      <div className="wa-knowledge-section-heading"><span className="wa-knowledge-step">★</span><div><h3 id="free-instructions-title">Instrucciones, paso a paso</h3><p>La misma ruta sirve para habilidades y para fichas del negocio. Solo cambia el prompt.</p></div></div>
      <ol className="wa-knowledge-steps">
        <li><strong>Elige qué vas a crear</strong> y escribe el tema si es una habilidad.</li>
        <li><strong>Copia el prompt</strong> y pégalo en tu agente externo (ChatGPT, Claude, Copilot, etc.), junto con los datos de tu negocio si vas a crear fichas.</li>
        <li><strong>Pide la respuesta como archivo Markdown .md</strong> y guárdala. Si son varias fichas, pide un .md por tema.</li>
        <li><strong>Importa el archivo</strong> en Conocimiento: las habilidades en “Importar .md” de Habilidades del agente; las fichas de datos, también como .md. También puedes subirlos a un repo público y usar “Importar de GitHub”.</li>
        <li><strong>Revísalos como borrador y guarda.</strong> En Datos del negocio, cada ficha queda en su tarjeta; en Habilidades, la lista sigue contraída hasta que la abras.</li>
      </ol>
    </section>

    <section className="wa-knowledge-section" aria-labelledby="free-prompt-title">
      <div className="wa-knowledge-section-heading"><span className="wa-knowledge-step">02</span><div><h3 id="free-prompt-title">Prompt listo para copiar</h3><p>Sin gastar tu modelo gratuito.</p></div></div>
      <div className="wa-knowledge-prompt-tabs" role="group" aria-label="Tipo de prompt">
        <button type="button" className={kind === "skill" ? "wa-primary-button" : "wa-secondary-button"} aria-pressed={kind === "skill"} onClick={() => setKind("skill")}>Habilidad del agente</button>
        <button type="button" className={kind === "business" ? "wa-primary-button" : "wa-secondary-button"} aria-pressed={kind === "business"} onClick={() => setKind("business")}>Ficha de datos del negocio</button>
      </div>
      {kind === "skill" && <label className="wa-form-field"><span className="wa-field-label">¿Qué habilidad necesitas? (opcional)</span><input maxLength={300} value={topic} onChange={event => setTopic(event.target.value)} placeholder="Ej. Cómo responder cuando alguien pide rebaja sin bajar el precio" /></label>}
      <pre className="wa-skills-external-prompt">{prompt}</pre>
      <div className="wa-knowledge-import-actions"><button type="button" className="wa-secondary-button" onClick={() => void copyPrompt()}>{copied ? <Check size={14} /> : <Copy size={14} />} {copied ? "¡Copiado!" : "Copiar prompt"}</button></div>
      <p className="wa-knowledge-example">Importar un .md o un repo público de GitHub no necesita el modelo fijo. El importador “Completar con información” de Datos del negocio sí usa el modelo fijo y, con un modelo gratuito, puede fallar por límites: en ese caso usa esta ruta externa.</p>
    </section>
  </div>;
}
