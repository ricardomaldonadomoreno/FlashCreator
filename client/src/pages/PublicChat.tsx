import { FormEvent, useEffect, useState } from "react";
import { Bot, RotateCcw, Send, Sparkles } from "lucide-react";
import { useParams } from "wouter";
import { toast } from "sonner";

type Message = { role: "user" | "assistant"; content: string };

async function publicRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(path, { ...init, headers, credentials: "same-origin" });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof body.error === "string" ? body.error : `Solicitud fallida (${response.status}).`);
  return body as T;
}

export default function PublicChat() {
  const params = useParams<{ slug?: string }>();
  const slug = (params.slug ?? "").toLowerCase();
  const [displayName, setDisplayName] = useState("Nuestro agente");
  const [loadingInfo, setLoadingInfo] = useState(true);
  const [unavailable, setUnavailable] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void publicRequest<{ displayName: string; enabled: boolean }>(`/api/public-chat/${encodeURIComponent(slug)}`)
      .then(result => { if (!cancelled) setDisplayName(result.displayName || "Nuestro agente"); })
      .catch(() => { if (!cancelled) setUnavailable(true); })
      .finally(() => { if (!cancelled) setLoadingInfo(false); });
    return () => { cancelled = true; };
  }, [slug]);

  const send = async (event: FormEvent) => {
    event.preventDefault();
    const message = input.trim();
    if (!message || sending || unavailable) return;
    const next = [...messages, { role: "user" as const, content: message }];
    setMessages(next);
    setInput("");
    setSending(true);
    try {
      const result = await publicRequest<{ reply: string }>(`/api/public-chat/${encodeURIComponent(slug)}/messages`, { method: "POST", body: JSON.stringify({ message, messages }) });
      setMessages([...next, { role: "assistant", content: result.reply }]);
    } catch (error) {
      setMessages(messages);
      toast.error("No se pudo enviar el mensaje", { description: error instanceof Error ? error.message : "Inténtalo de nuevo." });
    } finally {
      setSending(false);
    }
  };

  const reset = () => { setMessages([]); setInput(""); };

  return (
    <main className="wa-agent-test-page wa-public-chat-page">
      <header className="wa-agent-test-header">
        <div>
          <div className="wa-settings-kicker">CHAT DEL NEGOCIO</div>
          <h1>{loadingInfo ? "Conectando…" : unavailable ? "Chat no disponible" : `Hola, soy ${displayName}`}</h1>
          <p>{unavailable ? "Este enlace no está activo o no existe. Revisa el enlace o vuelve más tarde." : "Pregúntame por productos, precios o servicios. Respondo con la información de este negocio."}</p>
        </div>
        {!unavailable && <button type="button" className="wa-secondary-button" onClick={reset} disabled={sending}><RotateCcw size={15} /> Nuevo chat</button>}
      </header>
      <section className="wa-agent-test-card">
        <div className="wa-agent-test-notice"><Sparkles size={16} /><span>{unavailable ? "Este chat no está recibiendo mensajes." : "Las respuestas las genera el agente de este negocio con su conocimiento cargado."}</span></div>
        <div className="wa-agent-test-messages">
          {unavailable ? (
            <div className="wa-agent-test-empty"><span><Bot size={24} /></span><strong>Chat no disponible</strong><p>Si llegaste aquí desde un enlace, pídele al negocio que lo revise.</p></div>
          ) : messages.length === 0 ? (
            <div className="wa-agent-test-empty"><span><Bot size={24} /></span><strong>Comienza la conversación</strong><p>Escribe tu primera pregunta.</p></div>
          ) : messages.map((message, index) => (
            <div className={`wa-agent-test-message ${message.role}`} key={`${message.role}-${index}`}>
              <span className="wa-agent-test-role">{message.role === "user" ? "Tú" : displayName}</span>
              <p>{message.content}</p>
            </div>
          ))}
          {sending && <div className="wa-agent-test-message assistant"><span className="wa-agent-test-role">{displayName}</span><p>Escribiendo…</p></div>}
        </div>
        {!unavailable && (
          <form className="wa-agent-test-composer" onSubmit={event => void send(event)}>
            <input value={input} onChange={event => setInput(event.target.value)} placeholder="Escribe tu mensaje…" aria-label="Mensaje para el agente" />
            <button type="submit" className="wa-primary-button" disabled={!input.trim() || sending}><Send size={16} /> Enviar</button>
          </form>
        )}
      </section>
    </main>
  );
}
