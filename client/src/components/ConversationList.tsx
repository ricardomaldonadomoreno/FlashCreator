import { Search, SlidersHorizontal, CheckCheck, Circle } from "lucide-react";
import type { DemoConversation } from "@/data/demo";

export type ConversationFilter = "all" | "unread" | "needs-reply";

type Props = {
  conversations: DemoConversation[];
  activeId: string;
  onSelect: (id: string) => void;
  query: string;
  onQueryChange: (value: string) => void;
  filter: ConversationFilter;
  onFilterChange: (value: ConversationFilter) => void;
  liveMode?: boolean;
};

const filters: { id: ConversationFilter; label: string }[] = [
  { id: "all", label: "Todas" },
  { id: "unread", label: "No leídas" },
  { id: "needs-reply", label: "Por responder" },
];

export default function ConversationList({ conversations, activeId, onSelect, query, onQueryChange, filter, onFilterChange, liveMode = false }: Props) {
  return (
    <section className="wa-conversation-panel" aria-label="Lista de conversaciones">
      <header className="wa-list-header">
        <div>
          <div className="wa-eyebrow">WHATSAPP BUSINESS</div>
          <h1>Bandeja</h1>
        </div>
        <button className="wa-icon-button" type="button" aria-label="Más opciones de bandeja" title="Más opciones">
          <SlidersHorizontal size={17} />
        </button>
      </header>
      <div className="wa-list-search-wrap">
        <Search size={16} aria-hidden="true" />
        <input value={query} onChange={(event) => onQueryChange(event.target.value)} placeholder="Buscar o iniciar un chat" aria-label="Buscar conversaciones" />
        {query && <button className="wa-search-clear" onClick={() => onQueryChange("")} aria-label="Limpiar búsqueda">×</button>}
      </div>
      <div className="wa-filter-row" role="group" aria-label="Filtrar conversaciones">
        {filters.map((item) => (
          <button key={item.id} type="button" className={`wa-filter-chip ${filter === item.id ? "is-selected" : ""}`} onClick={() => onFilterChange(item.id)}>
            {item.label}
          </button>
        ))}
      </div>
      <div className="wa-list-label-row">
        <span>Conversaciones recientes</span>
        <span className="wa-count-pill">{conversations.length}</span>
      </div>
      <div className="wa-conversation-scroll">
        {conversations.map((conversation) => {
          const lastMessage = conversation.messages[conversation.messages.length - 1];
          const outgoing = lastMessage ? lastMessage.direction === "out" : conversation.lastDirection === "out";
          return (
            <button key={conversation.id} type="button" className={`wa-conversation-item ${activeId === conversation.id ? "is-active" : ""}`} onClick={() => onSelect(conversation.id)}>
              <span className={`wa-avatar wa-avatar-${conversation.color}`}>{conversation.initials}</span>
              <span className="wa-conversation-copy">
                <span className="wa-conversation-top"><strong>{conversation.name}</strong><time>{conversation.time}</time></span>
                <span className="wa-conversation-bottom">
                  <span className="wa-conversation-preview">
                    {outgoing && <CheckCheck size={14} className="wa-read-mark" aria-label="Mensaje enviado" />}
                    {conversation.preview}
                  </span>
                  {conversation.unread > 0 ? <span className="wa-unread-count">{conversation.unread}</span> : <Circle size={12} className="wa-empty-indicator" />}
                </span>
              </span>
            </button>
          );
        })}
        {conversations.length === 0 && (
          <div className="wa-empty-state"><span className="wa-empty-icon"><Search size={18} /></span><strong>Sin resultados</strong><span>Prueba otro nombre o filtro.</span></div>
        )}
      </div>
      <footer className="wa-list-footer"><CheckCheck size={14} /> {liveMode ? "Bandeja con datos de Supabase" : "Sincronización de ejemplo"} <span>·</span> {liveMode ? "Cloud API" : "no conectada"}</footer>
    </section>
  );
}
