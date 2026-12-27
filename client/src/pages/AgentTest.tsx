import { FormEvent, useEffect, useState } from "react";
import { Bot, CircleAlert, Link2, RotateCcw, Send, Sparkles } from "lucide-react";
import { Link } from "wouter";
import { toast } from "sonner";
import WaAppShell from "@/components/WaAppShell";
import { apiRequest, supabase } from "@/lib/supabase";

type Message = { role: "user" | "assistant"; content: string };
type Provider = { id: string; provider: string; label: string; model: string; automaticFreeChain?: boolean; fallbackFreeOnly: boolean; isActive: boolean; hasApiKey: boolean };
type AgentConfig = { agentInstructions: string; generalKnowledge: string; products: unknown[] };

export default function AgentTest() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [activeProvider, setActiveProvider] = useState<Provider | null>(null);
  const [config, setConfig] = useState<AgentConfig | null>(null);
  const [statusLoading, setStatusLoading] = useState(Boolean(supabase));

  // Solo lectura: muestra qué quedó fijo en Ajustes/Agente y qué hay en
  // Ajustes/Conocimiento. No cambia proveedores, modelo ni conocimiento.
  useEffect(() => {
    if (!supabase) { setStatusLoading(false); return; }
    let cancelled = false;
    (async () => {
      const [providersResult, configResult] = await Promise.allSettled([
        apiRequest<{ providers: Provider[] }>("/api/providers"),
        apiRequest<AgentConfig>("/api/agent-config"),
      ]);
      if (cancelled) return;
      if (providersResult.status === "fulfilled") {
        setActiveProvider(providersResult.value.providers.find(provider => provider.isActive) ?? null);
      }
      if (configResult.status === "fulfilled") setConfig(configResult.value);
      setStatusLoading(false);
    })();
    return () => { cancelled = true; };
  }, []);

  const hasFixedModel = Boolean(activeProvider?.hasApiKey && activeProvider.model);
  const hasKnowledge = Boolean(config?.generalKnowledge.trim() || config?.agentInstructions.trim() || (config?.products.length ?? 0) > 0);
  const productCount = config?.products.length ?? 0;

  const send = async (event: FormEvent) => {
    event.preventDefault();
    const message = input.trim();
    if (!message || sending) return;
    const next = [...messages, { role: "user" as const, content: message }];
    setMessages(next);
    setInput("");
    setSending(true);
    try {
      const result = await apiRequest<{ reply: string; modelUsed?: string; usedFallback?: boolean }>("/api/agent-test", { method: "POST", body: JSON.stringify({ message, messages }) });
      setMessages([...next, { role: "assistant", content: result.reply }]);
      if (result.modelUsed) {
        setActiveProvider(current => current ? { ...current, model: result.modelUsed ?? current.model } : current);
      }
      if (result.usedFallback) toast.info("Respondió un modelo de respaldo", { description: result.modelUsed ?? "OpenRouter seleccionó el siguiente modelo configurado." });
    } catch (error) {
      // El mensaje de la persona se queda en pantalla: solo falló la
      // respuesta del agente, no se pierde lo que escribió.
      toast.error("No se pudo probar el agente", { description: error instanceof Error ? error.message : "Revisa el proveedor y el modelo." });
    } finally {
      setSending(false);
    }
  };

  const reset = () => { setMessages([]); setInput(""); };

  return <WaAppShell><main className="wa-agent-test-page"><header className="wa-agent-test-header"><div><div className="wa-settings-kicker">LABORATORIO DEL AGENTE</div><h1>Prueba tu agente</h1><p>Este chat prueba solo la conexión fijada en Ajustes/Agente. No usa tu base de conocimiento, skills ni productos, así que responde aunque todavía no tengas nada cargado allí.</p></div><button type="button" className="wa-secondary-button" onClick={reset} disabled={sending}><RotateCcw size={15} /> Nuevo chat</button></header><section className="wa-agent-test-card"><div className="wa-agent-test-notice"><Sparkles size={16} /><span>El contexto se reinicia al pulsar Nuevo chat. Tus ajustes y productos permanecen guardados, pero esta prueba no los carga.</span></div><div className="wa-agent-test-status" role="status">
    {statusLoading ? <span>Revisando la configuración guardada…</span> : !supabase ? <span><CircleAlert size={14} /> Supabase no está configurado en esta vista.</span> : !activeProvider ? <span><CircleAlert size={14} /> Todavía no hay un agente activo. <Link href="/ajustes/agente">Configúralo en Ajustes/Agente</Link>.</span> : !hasFixedModel ? <span><CircleAlert size={14} /> El agente está en modo automático pero todavía no hay un modelo fijo funcionando. <Link href="/ajustes/agente">Prueba la conexión en Ajustes/Agente</Link> para fijarlo.</span> : <span><Sparkles size={14} /> <strong>{activeProvider.label}</strong> · modelo fijo: <code>{activeProvider.model}</code> · prueba de conexión, sin conocimiento{hasKnowledge ? <> (en Conocimiento tienes {productCount > 0 ? `${productCount} producto${productCount === 1 ? "" : "s"} y ` : ""}información guardada, pero aquí no se carga)</> : ""}</span>}
  </div><div className="wa-agent-test-messages">{messages.length === 0 ? <div className="wa-agent-test-empty"><span><Bot size={24} /></span><strong>Comienza una prueba</strong><p>Escribe cualquier mensaje: si la conexión fijada en Ajustes/Agente funciona, el agente responde de forma general. Esta página no lee tu base de conocimiento.</p></div> : messages.map((message, index) => <div className={`wa-agent-test-message ${message.role}`} key={`${message.role}-${index}`}><span className="wa-agent-test-role">{message.role === "user" ? "Tú" : "Agente"}</span><p>{message.content}</p></div>)}{sending && <div className="wa-agent-test-message assistant"><span className="wa-agent-test-role">Agente</span><p>Escribiendo…</p></div>}</div><form className="wa-agent-test-composer" onSubmit={send}><input value={input} onChange={event => setInput(event.target.value)} placeholder="Escribe un mensaje para probarlo…" aria-label="Mensaje de prueba" /><button type="submit" className="wa-primary-button" disabled={!input.trim() || sending}><Send size={16} /> Enviar</button></form><p className="wa-agent-test-footnote"><Link2 size={12} /> El modelo se define y se fija en <Link href="/ajustes/agente">Ajustes/Agente</Link>. El conocimiento, skills y productos viven en <Link href="/ajustes/conocimiento">Ajustes/Conocimiento</Link> y los usan el chat público y WhatsApp, no esta prueba.</p></section></main></WaAppShell>;
}
