import { useEffect, useState } from "react";
import { ArrowDownRight, Bot, Check, Clock3, Copy, Lightbulb, MoreHorizontal, RotateCw, Send, Sparkles, ThumbsDown, WandSparkles } from "lucide-react";
import { toast } from "sonner";
import { exampleDraft, type DemoConversation } from "@/data/demo";
import { apiRequest } from "@/lib/supabase";

type Props = { conversation: DemoConversation; isLive?: boolean; onSent?: () => Promise<void> };

export default function AssistantPanel({ conversation, isLive = false, onSent }: Props) {
  const [draft, setDraft] = useState("");
  const [hasDraft, setHasDraft] = useState(false);
  const [working, setWorking] = useState(false);
  const [sending, setSending] = useState(false);
  useEffect(() => { setDraft(""); setHasDraft(false); }, [conversation.id]);

  const generate = async () => {
    if (working) return;
    setWorking(true);
    if (!isLive) {
      window.setTimeout(() => {
        setDraft(conversation.id === "sofia" ? exampleDraft : `Hola, ${conversation.name.split(" ")[0]}. Gracias por escribirnos. Con gusto te ayudo con eso; ¿me puedes compartir un poco más de detalle para confirmarte?`);
        setHasDraft(true);
        setWorking(false);
        toast.success("Borrador de muestra listo", { description: "La IA real se activa al recibir conversaciones de WhatsApp Business." });
      }, 420);
      return;
    }
    try {
      const result = await apiRequest<{ draft: string; modelUsed?: string; usedFallback?: boolean }>(`/api/conversations/${encodeURIComponent(conversation.id)}/draft`, { method: "POST", body: JSON.stringify({}) });
      setDraft(result.draft);
      setHasDraft(true);
      toast.success(result.usedFallback ? "Borrador preparado con un modelo de respaldo" : "Borrador preparado", { description: result.usedFallback ? `${result.modelUsed ?? "El modelo alternativo"} respondió. Revísalo antes de enviarlo.` : "Revísalo antes de enviarlo." });
    } catch (error) {
      toast.error("No se pudo generar el borrador", { description: error instanceof Error ? error.message : "Verifica el proveedor activo en Ajustes." });
    } finally { setWorking(false); }
  };

  const copyDraft = async () => {
    try { await navigator.clipboard.writeText(draft); toast.success("Borrador copiado"); }
    catch { toast.info("Selecciona y copia el texto manualmente"); }
  };

  const approveAndSend = async () => {
    if (!draft.trim() || sending) return;
    if (!isLive) {
      toast.info("No se envió", { description: "Este borrador es ficticio. Conecta Meta y Supabase para activar el envío real." });
      return;
    }
    setSending(true);
    try {
      await apiRequest(`/api/conversations/${encodeURIComponent(conversation.id)}/send`, { method: "POST", body: JSON.stringify({ text: draft.trim() }) });
      setHasDraft(false);
      setDraft("");
      await onSent?.();
      toast.success("Borrador aprobado y enviado por Meta");
    } catch (error) {
      toast.error("No se pudo enviar", { description: error instanceof Error ? error.message : "Comprueba la ventana de 24 horas y Meta." });
    } finally { setSending(false); }
  };

  return (
    <aside className="wa-assistant-panel" aria-label="Copiloto de inteligencia artificial">
      <header className="wa-assistant-header"><span className="wa-ai-avatar"><Sparkles size={17} /></span><div><strong>Copiloto IA</strong><span>Asistencia bajo tu control</span></div><button type="button" className="wa-icon-button" aria-label="Más opciones del asistente"><MoreHorizontal size={19} /></button></header>
      <div className="wa-assistant-scroll">
        <div className="wa-ai-intro-card"><div className="wa-ai-intro-top"><span className="wa-ai-mini-icon"><Bot size={15} /></span><span>EN ESTA CONVERSACIÓN</span><span className="wa-demo-tag">{isLive ? "PRIVADA" : "DEMO"}</span></div><p>Prepara una respuesta clara usando el contexto reciente de <strong>{conversation.name.split(" ")[0]}</strong>.</p><div className="wa-context-line"><span><Clock3 size={13} /> {conversation.messages.length} mensajes en contexto</span><span className="wa-context-dot" /><span>Solo este chat</span></div></div>
        <div className="wa-assistant-section-head"><span>RESPUESTAS RÁPIDAS</span><button type="button" aria-label="Más sugerencias"><MoreHorizontal size={16} /></button></div>
        <div className="wa-suggestion-card"><span className="wa-suggestion-icon"><Lightbulb size={16} /></span><div><strong>Responde con claridad</strong><p>Confirma el siguiente paso sin inventar datos.</p></div><ArrowDownRight size={15} className="wa-suggestion-arrow" /></div>
        <div className="wa-assistant-section-head wa-draft-heading"><span>BORRADOR</span>{hasDraft && <span className="wa-draft-status"><i /> Revisión pendiente</span>}</div>
        {!hasDraft ? <div className="wa-empty-draft"><div className="wa-empty-draft-icon"><WandSparkles size={21} /></div><strong>Una respuesta, lista para revisar</strong><p>La IA puede resumir el contexto y proponer una respuesta. Tú decides qué se envía.</p><button type="button" className="wa-primary-button wa-generate-button" onClick={() => void generate()} disabled={working}>{working ? <RotateCw size={16} className="wa-spin" /> : <Sparkles size={16} />}{working ? "Generando…" : isLive ? "Generar respuesta" : "Probar borrador"}</button><span className="wa-demo-hint">{isLive ? "El contexto se comparte solo al pulsar generar." : "Usa texto ficticio; OpenRouter aún no está conectado."}</span></div> : (
          <div className="wa-draft-card"><div className="wa-draft-card-top"><span className="wa-ai-mini-icon"><Sparkles size={14} /></span><span>Respuesta sugerida</span><button type="button" onClick={() => void copyDraft()} aria-label="Copiar borrador"><Copy size={15} /></button></div><textarea value={draft} onChange={event => setDraft(event.target.value)} aria-label="Editar borrador de respuesta" rows={5} /><div className="wa-draft-note"><span className="wa-draft-note-mark"><Check size={12} /></span> Edita el texto y revísalo antes de continuar.</div><div className="wa-draft-actions"><button type="button" className="wa-secondary-button" onClick={() => { setHasDraft(false); setDraft(""); }}><ThumbsDown size={14} /> Descartar</button><button type="button" className="wa-primary-button" disabled={sending} onClick={() => void approveAndSend()}><Send size={14} /> {sending ? "Enviando…" : "Aprobar y enviar"}</button></div><button type="button" className="wa-regenerate-link" onClick={() => void generate()}><RotateCw size={13} /> Regenerar respuesta</button></div>
        )}
        <div className="wa-assistant-privacy"><span className="wa-lock-mark"><Check size={11} /></span><span>El contenido solo se enviará al proveedor activo cuando pidas generar una respuesta.</span></div>
      </div>
      <footer className="wa-assistant-footer"><span className="wa-openrouter-mark">IA</span> {isLive ? "Proveedor activo configurado en servidor" : "Vista de demostración"} <span className="wa-footer-divider">·</span> Agente IA</footer>
    </aside>
  );
}
