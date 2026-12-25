import { FormEvent, useEffect, useState } from "react";
import { AlertTriangle, Bot, PowerOff, RotateCcw, Send, Sparkles } from "lucide-react";
import { useParams } from "wouter";

type Message = { role: "user" | "assistant"; content: string };
type ChatAlert =
  | { kind: "disabled"; title: string; text: string }
  | { kind: "provider-missing"; title: string; text: string }
  | { kind: "provider-error"; title: string; text: string }
  | { kind: "network"; title: string; text: string };

class PublicRequestError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function publicRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  let response: Response;
  try {
    response = await fetch(path, { ...init, headers, credentials: "same-origin" });
  } catch {
    throw new PublicRequestError("Sin conexión con el servidor.", 0, "network");
  }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new PublicRequestError(
      typeof body.error === "string" ? body.error : `Solicitud fallida (${response.status}).`,
      response.status,
      typeof body.code === "string" ? body.code : undefined,
    );
  }
  return body as T;
}

function alertFromError(error: unknown): ChatAlert {
  const code = error instanceof PublicRequestError ? error.code : undefined;
  const status = error instanceof PublicRequestError ? error.status : 0;
  if (code === "chat_disabled" || status === 404) {
    return { kind: "disabled", title: "Este chat está apagado", text: "El negocio desactivó temporalmente este chat web. Vuelve más tarde o contáctalo por otro medio." };
  }
  if (code === "provider_missing" || status === 409) {
    return { kind: "provider-missing", title: "El agente aún no está listo", text: "Este negocio todavía no activó su proveedor de IA, por eso el agente no puede responder ahora." };
  }
  if (code === "network" || status === 0) {
    return { kind: "network", title: "Sin conexión", text: "No pudimos contactar el servidor. Revisa tu conexión y vuelve a intentarlo." };
  }
  return { kind: "provider-error", title: "El agente no pudo responder", text: "El proveedor de IA falló al generar la respuesta. Tu mensaje se conservó: vuelve a intentarlo en unos segundos." };
}

export default function PublicChat() {
  const params = useParams<{ slug?: string }>();
  const slug = (params.slug ?? "").toLowerCase();
  const [displayName, setDisplayName] = useState("Nuestro agente");
  const [loadingInfo, setLoadingInfo] = useState(true);
  const [chatAlert, setChatAlert] = useState<ChatAlert | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [retryText, setRetryText] = useState("");

  const disabled = chatAlert?.kind === "disabled";
  const showComposer = !disabled;

  useEffect(() => {
    let cancelled = false;
    void publicRequest<{ displayName: string; enabled: boolean }>(`/api/public-chat/${encodeURIComponent(slug)}`)
      .then(result => { if (!cancelled) setDisplayName(result.displayName || "Nuestro agente"); })
      .catch(error => { if (!cancelled) setChatAlert(alertFromError(error)); })
      .finally(() => { if (!cancelled) setLoadingInfo(false); });
    return () => { cancelled = true; };
  }, [slug]);

  const attemptSend = async (message: string) => {
    const userMessage: Message = { role: "user", content: message };
    const history = messages;
    const next = [...history, userMessage];
    setMessages(next);
    setInput("");
    setRetryText("");
    setChatAlert(null);
    setSending(true);
    try {
      const result = await publicRequest<{ reply: string }>(`/api/public-chat/${encodeURIComponent(slug)}/messages`, { method: "POST", body: JSON.stringify({ message, messages: history }) });
      setMessages([...next, { role: "assistant", content: result.reply }]);
    } catch (error) {
      const alert = alertFromError(error);
      setChatAlert(alert);
      setInput(message);
      if (alert.kind === "provider-error" || alert.kind === "network" || alert.kind === "provider-missing") setRetryText(message);
    } finally {
      setSending(false);
    }
  };

  const send = async (event: FormEvent) => {
    event.preventDefault();
    const message = input.trim();
    if (!message || sending || disabled) return;
    await attemptSend(message);
  };

  const retry = () => {
    if (!retryText || sending || disabled) return;
    void attemptSend(retryText);
  };

  const reset = () => { setMessages([]); setInput(""); setRetryText(""); setChatAlert(null); };

  const noticeText = loadingInfo
    ? "Conectando con el chat del negocio…"
    : chatAlert
      ? `${chatAlert.title}. ${chatAlert.text}`
      : "Las respuestas las genera el agente de este negocio con su conocimiento cargado.";

  return (
    <main className="wa-agent-test-page wa-public-chat-page">
      <header className="wa-agent-test-header">
        <div>
          <div className="wa-settings-kicker">CHAT DEL NEGOCIO</div>
          <h1>{loadingInfo ? "Conectando…" : disabled ? "Chat no disponible" : `Hola, soy ${displayName}`}</h1>
          <p>{disabled ? "Este enlace no está activo o no existe. Revisa el enlace o vuelve más tarde." : "Pregúntame por productos, precios o servicios. Respondo con la información de este negocio."}</p>
        </div>
        {!disabled && <button type="button" className="wa-secondary-button" onClick={reset} disabled={sending}><RotateCcw size={15} /> Nuevo chat</button>}
      </header>
      <section className="wa-agent-test-card" aria-label="Chat con el agente del negocio">
        <div className={`wa-agent-test-notice ${chatAlert ? "is-alert" : ""}`} role={chatAlert ? "alert" : undefined}>
          {chatAlert ? <AlertTriangle size={16} /> : <Sparkles size={16} />}
          <span>{noticeText}</span>
        </div>
        <div className="wa-agent-test-messages">
          {disabled ? (
            <div className="wa-agent-test-empty is-alert">
              <span><PowerOff size={24} /></span>
              <strong>Este chat está apagado</strong>
              <p>El negocio desactivó temporalmente este chat web. Vuelve más tarde o contáctalo por otro medio.</p>
            </div>
          ) : messages.length === 0 ? (
            <div className="wa-agent-test-empty"><span><Bot size={24} /></span><strong>Comienza la conversación</strong><p>Escribe tu primera pregunta.</p></div>
          ) : messages.map((message, index) => (
            <div className={`wa-agent-test-message ${message.role}`} key={`${message.role}-${index}-${message.content.slice(0, 24)}`}>
              <span className="wa-agent-test-role">{message.role === "user" ? "Tú" : displayName}</span>
              <p>{message.content}</p>
            </div>
          ))}
          {sending && <div className="wa-agent-test-message assistant"><span className="wa-agent-test-role">{displayName}</span><p>Escribiendo…</p></div>}
          {chatAlert && !disabled && (
            <div className="wa-chat-inline-alert" role="alert">
              <AlertTriangle size={16} />
              <div>
                <strong>{chatAlert.title}</strong>
                <p>{chatAlert.text}</p>
                {retryText && <button type="button" className="wa-secondary-button" onClick={retry} disabled={sending}><RotateCcw size={13} /> Reintentar envío</button>}
              </div>
            </div>
          )}
        </div>
        {showComposer && (
          <form className="wa-agent-test-composer" onSubmit={event => void send(event)}>
            <input value={input} onChange={event => setInput(event.target.value)} placeholder="Escribe tu mensaje…" aria-label="Mensaje para el agente" />
            <button type="submit" className="wa-primary-button" disabled={!input.trim() || sending}><Send size={16} /> Enviar</button>
          </form>
        )}
      </section>
    </main>
  );
}
