import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import { ArrowRight, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import AssistantPanel from "@/components/AssistantPanel";
import ChatPane from "@/components/ChatPane";
import ConversationList, { type ConversationFilter } from "@/components/ConversationList";
import WaAppShell from "@/components/WaAppShell";
import { demoConversations, type DemoConversation, type DemoMessage } from "@/data/demo";
import { apiRequest, supabase } from "@/lib/supabase";

type LiveConversation = DemoConversation & { lastCustomerMessageAt?: string | null };
const emptyLiveMessages: DemoMessage[] = [];

export default function Home() {
  const liveMode = Boolean(supabase);
  const [liveConversations, setLiveConversations] = useState<LiveConversation[]>([]);
  const [liveMessages, setLiveMessages] = useState<DemoMessage[]>(emptyLiveMessages);
  const [activeId, setActiveId] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ConversationFilter>("all");
  const [showCopilot, setShowCopilot] = useState(true);
  const [mobileShowList, setMobileShowList] = useState(false);
  const [loading, setLoading] = useState(liveMode);

  const refreshList = useCallback(async () => {
    if (!supabase) return;
    const result = await apiRequest<{ conversations: LiveConversation[] }>("/api/conversations");
    setLiveConversations(result.conversations.map(conversation => ({ ...conversation, messages: [] })));
    setActiveId(current => current || result.conversations[0]?.id || "");
  }, []);

  const refreshMessages = useCallback(async (conversationId: string) => {
    if (!supabase || !conversationId) return;
    const result = await apiRequest<{ messages: DemoMessage[] }>(`/api/conversations/${encodeURIComponent(conversationId)}/messages`);
    setLiveMessages(result.messages);
    void apiRequest(`/api/conversations/${encodeURIComponent(conversationId)}/read`, { method: "POST" }).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    void refreshList().catch(error => {
      if (active) toast.error("No se pudo cargar la bandeja", { description: error instanceof Error ? error.message : "Revisa Supabase." });
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [refreshList]);

  useEffect(() => {
    if (!liveMode || !activeId) return;
    let active = true;
    void refreshMessages(activeId).catch(error => {
      if (active) toast.error("No se pudieron cargar los mensajes", { description: error instanceof Error ? error.message : "Revisa la conexión." });
    });
    return () => { active = false; };
  }, [activeId, liveMode, refreshMessages]);

  useEffect(() => {
    if (!liveMode) return;
    const timer = window.setInterval(() => {
      void refreshList().catch(() => undefined);
      if (activeId) void refreshMessages(activeId).catch(() => undefined);
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [activeId, liveMode, refreshList, refreshMessages]);

  const conversations = liveMode ? liveConversations : demoConversations;
  const selected = conversations.find(conversation => conversation.id === activeId) ?? (!liveMode ? demoConversations[0] : undefined);
  const activeConversation = selected ? { ...selected, messages: liveMode ? liveMessages : selected.messages } : undefined;
  const visibleConversations = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase("es");
    return conversations.filter((conversation) => {
      const matchesQuery = !normalized || `${conversation.name} ${conversation.preview}`.toLocaleLowerCase("es").includes(normalized);
      const matchesFilter = filter === "all" || (filter === "unread" ? conversation.unread > 0 : conversation.lastDirection === "in");
      return matchesQuery && matchesFilter;
    });
  }, [conversations, query, filter]);

  const sendMessage = async (text: string) => {
    if (!activeId) return false;
    if (!liveMode) {
      toast.info("Vista demo", { description: "No se envió. Conecta Meta desde Ajustes para activar el envío." });
      return false;
    }
    try {
      await apiRequest(`/api/conversations/${encodeURIComponent(activeId)}/send`, { method: "POST", body: JSON.stringify({ text }) });
      await Promise.all([refreshList(), refreshMessages(activeId)]);
      toast.success("Mensaje enviado por Meta");
      return true;
    } catch (error) {
      toast.error("No se pudo enviar", { description: error instanceof Error ? error.message : "Comprueba la ventana de atención y Meta." });
      return false;
    }
  };

  const afterAssistantSend = async () => {
    if (activeId) await Promise.all([refreshList(), refreshMessages(activeId)]);
  };

  return (
    <WaAppShell>
      {liveMode && !loading && liveConversations.length === 0 ? (
        <main className="wa-live-empty"><span><MessageCircle size={24} /></span><h1>Tu bandeja está lista</h1><p>Cuando llegue el primer mensaje de WhatsApp Business, aparecerá aquí. Asegúrate de guardar Meta en Ajustes y suscribir el webhook al campo <code>messages</code>.</p><Link href="/ajustes/whatsapp" className="wa-primary-button">Revisar conexión Meta <ArrowRight size={15} /></Link></main>
      ) : (
        <div className={`wa-inbox ${showCopilot ? "is-ai-visible" : ""} ${mobileShowList ? "mobile-show-list" : ""}`}>
          <ConversationList conversations={visibleConversations} activeId={activeId} onSelect={(id) => { setActiveId(id); setMobileShowList(false); }} query={query} onQueryChange={setQuery} filter={filter} onFilterChange={setFilter} liveMode={liveMode} />
          {activeConversation ? <>
            <ChatPane conversation={activeConversation} onToggleCopilot={() => setShowCopilot(value => !value)} onBackToList={() => setMobileShowList(true)} isLive={liveMode} onSendMessage={sendMessage} />
            {showCopilot && <AssistantPanel conversation={activeConversation} isLive={liveMode} onSent={afterAssistantSend} />}
          </> : <main className="wa-live-empty"><h1>{loading ? "Cargando conversaciones…" : "No hay conversación seleccionada"}</h1><p>Selecciona una conversación de la lista para ver sus mensajes.</p></main>}
          {!showCopilot && <button className="wa-show-copilot-fab" type="button" onClick={() => setShowCopilot(true)} aria-label="Mostrar copiloto">Abrir copiloto IA</button>}
        </div>
      )}
    </WaAppShell>
  );
}
