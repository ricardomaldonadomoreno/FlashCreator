import { useState } from "react";
import { ArrowLeft, Check, CheckCheck, ChevronDown, MoreHorizontal, PanelRightOpen, Paperclip, Phone, Send, Smile, Video } from "lucide-react";
import { toast } from "sonner";
import type { DemoConversation } from "@/data/demo";

type Props = { conversation: DemoConversation; onToggleCopilot: () => void; onBackToList: () => void; isLive?: boolean; onSendMessage?: (text: string) => Promise<boolean> };

export default function ChatPane({ conversation, onToggleCopilot, onBackToList, isLive = false, onSendMessage }: Props) {
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const onSend = async () => {
    if (!message.trim() || sending) return;
    if (!isLive) {
      toast.info("Vista demo", { description: "No se envió. Conecta Meta desde Ajustes para activar el envío." });
      setMessage("");
      return;
    }
    setSending(true);
    try {
      const sent = await onSendMessage?.(message.trim());
      if (sent) setMessage("");
    } finally { setSending(false); }
  };

  return (
    <section className="wa-chat-pane" aria-label={`Conversación con ${conversation.name}`}>
      <header className="wa-chat-header">
        <button type="button" className="wa-mobile-back wa-icon-button" onClick={onBackToList} aria-label="Volver a conversaciones"><ArrowLeft size={18} /></button>
        <span className={`wa-avatar wa-avatar-${conversation.color}`}>{conversation.initials}</span>
        <div className="wa-chat-contact"><strong>{conversation.name}</strong><span><i className="wa-online-dot" /> {isLive ? "WhatsApp Business" : "Cliente de demostración"}</span></div>
        <div className="wa-chat-actions">
          <button type="button" className="wa-icon-button wa-action-label" onClick={() => toast.info("Llamadas no incluidas en el MVP")} aria-label="Llamada de voz"><Phone size={17} /><span>Llamar</span><ChevronDown size={13} /></button>
          <button type="button" className="wa-icon-button" onClick={() => toast.info("Videollamadas no incluidas en el MVP")} aria-label="Videollamada"><Video size={18} /></button>
          <button type="button" className="wa-icon-button" aria-label="Más opciones"><MoreHorizontal size={19} /></button>
          <span className="wa-header-divider" />
          <button type="button" className="wa-copilot-toggle" onClick={onToggleCopilot} aria-label="Abrir asistente IA"><PanelRightOpen size={17} /><span>Asistente IA</span></button>
        </div>
      </header>
      <div className="wa-chat-meta"><span className="wa-lock-mark"><Check size={12} /></span> {isLive ? "Conversación recibida por Cloud API" : "Datos de ejemplo · no hay conexión activa con WhatsApp"}</div>
      <div className="wa-messages-area">
        <div className="wa-date-chip">MENSAJES</div>
        {!isLive && <div className="wa-encryption-note"><span className="wa-lock-mark"><Check size={11} /></span> Las conversaciones reales aparecerán al conectar Meta.</div>}
        {conversation.messages.map((item) => (
          <div key={item.id} className={`wa-message-row ${item.direction === "out" ? "is-outgoing" : "is-incoming"}`}>
            <div className={`wa-message-bubble ${item.direction === "out" ? "wa-bubble-out" : "wa-bubble-in"}`}>
              <p>{item.text}</p>
              <span className="wa-message-time">{item.time}{item.direction === "out" && item.status && <CheckCheck size={14} className="wa-message-status" aria-label={`Estado: ${item.status}`} />}</span>
            </div>
          </div>
        ))}
        {!isLive && <div className="wa-demo-note"><span className="wa-demo-dot" /> Muestra ficticia para revisar la interfaz</div>}
      </div>
      <div className="wa-service-window"><span className="wa-clock-dot" /> Texto libre disponible solo durante las 24 h siguientes al mensaje del cliente</div>
      <form className="wa-composer" onSubmit={event => { event.preventDefault(); void onSend(); }}>
        <button type="button" className="wa-icon-button" aria-label="Añadir emoji" onClick={() => toast.info("Selector de emojis no incluido en el MVP")}><Smile size={20} /></button>
        <button type="button" className="wa-icon-button" aria-label="Adjuntar archivo" onClick={() => toast.info("Adjuntos no incluidos en el MVP")}><Paperclip size={19} /></button>
        <input value={message} onChange={event => setMessage(event.target.value)} placeholder={isLive ? "Escribe una respuesta para revisar y enviar" : "Escribe un mensaje de ejemplo"} aria-label="Escribir respuesta" />
        <button className="wa-send-button" type="submit" aria-label={isLive ? "Enviar mensaje" : "Enviar mensaje de ejemplo"} disabled={!message.trim() || sending}><Send size={17} /></button>
      </form>
      <div className="wa-composer-footnote">{isLive ? "El mensaje se envía por Meta al pulsar enviar. La IA nunca lo envía automáticamente." : "En producción, cada respuesta se revisa y aprueba antes de enviarse."}</div>
    </section>
  );
}
