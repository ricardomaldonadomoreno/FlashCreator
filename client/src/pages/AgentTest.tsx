import { FormEvent, useState } from "react";
import { Bot, RotateCcw, Send, Sparkles } from "lucide-react";
import { toast } from "sonner";
import WaAppShell from "@/components/WaAppShell";
import { apiRequest } from "@/lib/supabase";

type Message = { role: "user" | "assistant"; content: string };

export default function AgentTest() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);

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
      if (result.usedFallback) toast.info("Respondió un modelo de respaldo", { description: result.modelUsed ?? "OpenRouter seleccionó el siguiente modelo configurado." });
    } catch (error) {
      setMessages(messages);
      toast.error("No se pudo probar el agente", { description: error instanceof Error ? error.message : "Revisa el proveedor y el modelo." });
    } finally {
      setSending(false);
    }
  };

  const reset = () => { setMessages([]); setInput(""); };

  return <WaAppShell><main className="wa-agent-test-page"><header className="wa-agent-test-header"><div><div className="wa-settings-kicker">LABORATORIO DEL AGENTE</div><h1>Prueba tu agente</h1><p>Este chat usa tus instrucciones, conocimiento y productos. No es una conversación de WhatsApp.</p></div><button type="button" className="wa-secondary-button" onClick={reset} disabled={sending}><RotateCcw size={15} /> Nuevo chat</button></header><section className="wa-agent-test-card"><div className="wa-agent-test-notice"><Sparkles size={16} /><span>El contexto se reinicia al pulsar Nuevo chat. Tus ajustes y productos permanecen guardados.</span></div><div className="wa-agent-test-messages">{messages.length === 0 ? <div className="wa-agent-test-empty"><span><Bot size={24} /></span><strong>Comienza una prueba</strong><p>Pregúntale por tus productos o pídele que responda como vendedor.</p></div> : messages.map((message, index) => <div className={`wa-agent-test-message ${message.role}`} key={`${message.role}-${index}`}><span className="wa-agent-test-role">{message.role === "user" ? "Tú" : "Agente"}</span><p>{message.content}</p></div>)}{sending && <div className="wa-agent-test-message assistant"><span className="wa-agent-test-role">Agente</span><p>Escribiendo…</p></div>}</div><form className="wa-agent-test-composer" onSubmit={send}><input value={input} onChange={event => setInput(event.target.value)} placeholder="Escribe un mensaje para probarlo…" aria-label="Mensaje de prueba" /><button type="submit" className="wa-primary-button" disabled={!input.trim() || sending}><Send size={16} /> Enviar</button></form></section></main></WaAppShell>;
}
