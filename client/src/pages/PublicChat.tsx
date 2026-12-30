import { FormEvent, useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCheck, Lock, PowerOff, RotateCcw, Send } from "lucide-react";
import { useParams } from "wouter";
import WhatsChatIcon from "@/components/WhatsChatIcon";

type Message = { role: "user" | "assistant"; content: string; time: string };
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

function nowTime() {
  return new Date().toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" });
}

function TypingDots() {
  return (
    <span className="wa-typing" aria-label="El agente está escribiendo">
      <i /><i /><i />
    </span>
  );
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
  const scrollRef = useRef<HTMLDivElement>(null);

  const disabled = chatAlert?.kind === "disabled";
  const showComposer = !disabled;
  const statusLine = loadingInfo
    ? "Conectando…"
    : disabled
      ? "Chat no disponible"
      : sending
        ? "escribiendo…"
        : "en línea · responde al instante";

  useEffect(() => {
    let cancelled = false;
    void publicRequest<{ displayName: string; enabled: boolean }>(`/api/public-chat/${encodeURIComponent(slug)}`)
      .then(result => { if (!cancelled) setDisplayName(result.displayName || "Nuestro agente"); })
      .catch(error => { if (!cancelled) setChatAlert(alertFromError(error)); })
      .finally(() => { if (!cancelled) setLoadingInfo(false); });
    return () => { cancelled = true; };
  }, [slug]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, sending, chatAlert]);

  const attemptSend = async (message: string) => {
    const history = messages.slice(-6).map(({ role, content }) => ({ role, content: content.slice(0, 900) }));
    const userMessage: Message = { role: "user", content: message, time: nowTime() };
    const next = [...messages, userMessage];
    setMessages(next);
    setInput("");
    setRetryText("");
    setChatAlert(null);
    setSending(true);
    try {
      const result = await publicRequest<{ reply: string }>(`/api/public-chat/${encodeURIComponent(slug)}/messages`, { method: "POST", body: JSON.stringify({ message, messages: history }) });
      setMessages([...next, { role: "assistant", content: result.reply, time: nowTime() }]);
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

  return (
    <main className="wa-webchat-page">
      <section className="wa-webchat-shell" aria-label="Chat con el agente del negocio">
        <header className="wa-webchat-header">
          <div className="wa-webchat-avatar" aria-hidden="true">
            {disabled ? <PowerOff size={22} /> : <WhatsChatIcon size={40} />}
          </div>
          <div className="wa-webchat-heading">
            <strong>{loadingInfo ? "Conectando…" : disabled ? "Chat no disponible" : displayName}</strong>
            <span className={sending ? "is-typing" : ""}>{statusLine}</span>
          </div>
          {!disabled && (
            <button type="button" className="wa-webchat-icon-btn" onClick={reset} disabled={sending} aria-label="Nuevo chat" title="Nuevo chat">
              <RotateCcw size={17} />
            </button>
          )}
        </header>

        {chatAlert && !disabled && (
          <div className="wa-webchat-banner" role="alert">
            <AlertTriangle size={15} />
            <span><strong>{chatAlert.title}.</strong> {chatAlert.text}</span>
          </div>
        )}

        <div className="wa-webchat-body" ref={scrollRef}>
          <div className="wa-webchat-encryption">
            <Lock size={12} />
            <span>Los mensajes de este chat web los responde el agente de IA del negocio. No es la app de WhatsApp.</span>
          </div>

          {disabled ? (
            <div className="wa-webchat-empty is-alert">
              <span><PowerOff size={26} /></span>
              <strong>Este chat está apagado</strong>
              <p>El negocio desactivó temporalmente este chat web. Vuelve más tarde o contáctalo por otro medio.</p>
            </div>
          ) : messages.length === 0 ? (
            <div className="wa-webchat-empty">
              <WhatsChatIcon size={54} />
              <strong>Comienza la conversación</strong>
              <p>Escribe tu primera pregunta sobre productos, precios o servicios.</p>
            </div>
          ) : messages.map((message, index) => (
            <div className={`wa-webchat-row ${message.role}`} key={`${message.role}-${index}-${message.time}`}>
              <div className="wa-webchat-bubble">
                {message.role === "assistant" && <span className="wa-webchat-sender">{displayName}</span>}
                <p>{message.content}</p>
                <span className="wa-webchat-meta">
                  <time>{message.time}</time>
                  {message.role === "user" && <CheckCheck size={15} className="wa-webchat-ticks" aria-label="Mensaje enviado" />}
                </span>
              </div>
            </div>
          ))}

          {sending && (
            <div className="wa-webchat-row assistant">
              <div className="wa-webchat-bubble">
                <span className="wa-webchat-sender">{displayName}</span>
                <TypingDots />
              </div>
            </div>
          )}

          {chatAlert && !disabled && (
            <div className="wa-webchat-inline-alert" role="alert">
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
          <form className="wa-webchat-composer" onSubmit={event => void send(event)}>
            <div className="wa-webchat-input-wrap">
              <input
                value={input}
                onChange={event => setInput(event.target.value)}
                placeholder="Escribe un mensaje…"
                aria-label="Mensaje para el agente"
                maxLength={4000}
              />
            </div>
            <button type="submit" className="wa-webchat-send" disabled={!input.trim() || sending} aria-label="Enviar mensaje">
              <Send size={19} />
            </button>
          </form>
        )}
      </section>
      <p className="wa-webchat-footnote">Chat web del negocio · No es WhatsApp</p>
    </main>
  );
}
