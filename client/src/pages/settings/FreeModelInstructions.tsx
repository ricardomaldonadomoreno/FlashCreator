import { useState } from "react";
import { ArrowLeft, Check, Copy, FileUp } from "lucide-react";
import { Link } from "wouter";
import { toast } from "sonner";
import { apiRequest, supabase } from "@/lib/supabase";
import { EXTERNAL_BUSINESS_PROMPT, EXTERNAL_SKILL_PROMPT } from "@/lib/externalAgentPrompt";

type MarkdownDraft = { name: string; description: string; content: string; triggers: string; alwaysActive: boolean };

function CopyPromptButton({ prompt, label }: { prompt: string; label: string }) {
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
  return <button type="button" className="wa-free-copy-button" onClick={() => void copyPrompt()} aria-label={copied ? "¡Copiado!" : label} title={copied ? "¡Copiado!" : label}>{copied ? <Check size={14} /> : <Copy size={14} />}</button>;
}

async function importMarkdownDrafts(file: File | undefined): Promise<MarkdownDraft[]> {
  if (!file) throw new Error("No se eligió ningún archivo.");
  const markdown = await file.text();
  if (!markdown.trim()) throw new Error("El archivo está vacío.");
  const result = await apiRequest<{ draft: MarkdownDraft; drafts?: MarkdownDraft[] }>("/api/agent-skill-templates/import-markdown", { method: "POST", body: JSON.stringify({ markdown, fileName: file.name }) });
  return result.drafts?.length ? result.drafts : [result.draft];
}

function AddHabilidadButton() {
  const [busy, setBusy] = useState(false);
  const add = async (file: File | undefined) => {
    if (!file || busy || !supabase) return;
    setBusy(true);
    try {
      const drafts = await importMarkdownDrafts(file);
      for (const draft of drafts) {
        const name = draft.name.replace(/^conocimiento:\s*/i, "").trim() || draft.name;
        await apiRequest("/api/agent-skills", { method: "POST", body: JSON.stringify({ ...draft, name, isActive: true }) });
      }
      toast.success("Habilidad agregada", { description: `${drafts.length} habilidad${drafts.length === 1 ? "" : "es"} en Habilidades del agente. No se usó tu modelo.` });
    } catch (error) {
      toast.error("No se pudo agregar la habilidad", { description: error instanceof Error ? error.message : "Revisa que sea un .md válido." });
    } finally {
      setBusy(false);
    }
  };
  return <label className={`wa-secondary-button ${busy || !supabase ? "is-disabled" : ""}`}><FileUp size={14} /> {busy ? "Agregando…" : "Agregar habilidad"}<input type="file" accept=".md,.markdown,.txt,text/markdown,text/plain" hidden disabled={busy || !supabase} onChange={event => { void add(event.target.files?.[0]); event.currentTarget.value = ""; }} /></label>;
}

function AddFichaButton() {
  const [busy, setBusy] = useState(false);
  const add = async (files: FileList | File[] | null | undefined) => {
    const fileList = files ? Array.from(files) : [];
    if (!fileList.length || busy || !supabase) return;
    setBusy(true);
    try {
      let createdCount = 0;
      const failedFiles: string[] = [];
      for (const file of fileList) {
        try {
          const drafts = await importMarkdownDrafts(file);
          for (const draft of drafts) {
            const name = /^conocimiento:/i.test(draft.name.trim()) ? draft.name : `Conocimiento: ${draft.name}`;
            await apiRequest("/api/agent-skills", { method: "POST", body: JSON.stringify({ ...draft, name, alwaysActive: false, isActive: true }) });
            createdCount += 1;
          }
        } catch {
          failedFiles.push(file.name);
        }
      }
      if (createdCount) {
        toast.success("Fichas agregadas", { description: `${createdCount} ficha${createdCount === 1 ? "" : "s"} desde ${fileList.length} archivo${fileList.length === 1 ? "" : "s"} en Datos del negocio. No se usó tu modelo.` });
      }
      if (failedFiles.length) {
        toast.error(failedFiles.length === fileList.length ? "No se pudo agregar ninguna ficha" : "Algunas fichas no se agregaron", { description: `Revisa que sean .md válidos: ${failedFiles.join(", ")}.` });
      }
    } catch (error) {
      toast.error("No se pudo agregar la ficha", { description: error instanceof Error ? error.message : "Revisa que sea un .md válido." });
    } finally {
      setBusy(false);
    }
  };
  return <label className={`wa-secondary-button ${busy || !supabase ? "is-disabled" : ""}`}><FileUp size={14} /> {busy ? "Agregando…" : "Agregar ficha"}<input type="file" multiple accept=".md,.markdown,.txt,text/markdown,text/plain" hidden disabled={busy || !supabase} onChange={event => { void add(event.target.files); event.currentTarget.value = ""; }} /></label>;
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
            <li>Tu IA te generará <strong>archivos .md</strong>. Súbelos aquí con <strong>“Agregar habilidad”</strong>.</li>
          </ol>
          <AddHabilidadButton />
        </div>
        <div className="wa-free-route-prompt">
          <CopyPromptButton prompt={EXTERNAL_SKILL_PROMPT} label="Copiar prompt de habilidad" />
          <pre className="wa-skills-external-prompt">{EXTERNAL_SKILL_PROMPT}</pre>
        </div>
      </div>
    </section>

    <section className="wa-knowledge-section" aria-labelledby="free-business-title">
      <div className="wa-knowledge-section-heading"><span className="wa-knowledge-step">02</span><div><h3 id="free-business-title">Crear datos del negocio</h3><p>Las fichas: qué vende y ofrece tu negocio.</p></div></div>
      <div className="wa-free-route">
        <div className="wa-free-route-steps">
          <ol className="wa-knowledge-steps">
            <li>Ve a <strong>tu agente</strong> (ChatGPT, Claude, etc.).</li>
            <li><strong>Copia el prompt de la derecha</strong> y pásale el link de tu web, tus archivos y tus mensajes a clientes. Si falta algo, tu agente debe pedírtelo antes de inventar.</li>
            <li>Tu IA te generará <strong>archivos .md</strong>. Súbelos aquí con <strong>“Agregar ficha”</strong>. Son fichas privadas de tu negocio: no se comparten ni van a la biblioteca de skills.</li>
          </ol>
          <AddFichaButton />
        </div>
        <div className="wa-free-route-prompt">
          <CopyPromptButton prompt={EXTERNAL_BUSINESS_PROMPT} label="Copiar prompt de datos del negocio" />
          <pre className="wa-skills-external-prompt">{EXTERNAL_BUSINESS_PROMPT}</pre>
        </div>
      </div>
    </section>
  </div>;
}
