import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { GitBranch, Globe, LogOut, MessageCircle, Moon, Settings2, Sparkles, Sun } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { useTheme } from "@/contexts/ThemeContext";

type Props = { children: ReactNode };

export default function WaAppShell({ children }: Props) {
  const [location] = useLocation();
  const { theme, toggleTheme } = useTheme();
  const inSettings = location.startsWith("/ajustes");
  const inWebChat = location.startsWith("/chat-web");
  const inFlows = location.startsWith("/flujos");
  const liveMode = Boolean(supabase);
  const [accountLabel, setAccountLabel] = useState("Cuenta privada");

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    void supabase.auth.getUser().then(({ data }) => {
      if (active && data.user?.email) setAccountLabel(data.user.email);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) setAccountLabel(session?.user.email ?? "Cuenta privada");
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  const signOut = async () => {
    if (!supabase) return;
    const { error } = await supabase.auth.signOut();
    if (error) toast.error("No se pudo cerrar sesión");
  };

  return (
    <div className="wa-app-shell">
      <aside className="wa-rail" aria-label="Navegación principal">
          <Link href="/bandeja" className="wa-brand-mark" aria-label="FlashCreator, bandeja">
          <span className="wa-brand-icon"><MessageCircle size={21} strokeWidth={2.4} /></span>
          <span className="wa-brand-spark"><Sparkles size={11} /></span>
        </Link>
        <nav className="wa-rail-nav">
          <Link href="/bandeja" className={`wa-rail-link ${!inSettings && !inWebChat && !inFlows ? "is-active" : ""}`} aria-label="Bandeja" title="Bandeja"><MessageCircle size={19} strokeWidth={2} /><span className="wa-rail-label">Bandeja</span></Link>
          <Link href="/chat-web" className={`wa-rail-link ${inWebChat ? "is-active" : ""}`} aria-label="Chat Web" title="Chat Web"><Globe size={19} strokeWidth={2} /><span className="wa-rail-label">Chat Web</span></Link>
          <Link href="/flujos" className={`wa-rail-link ${inFlows ? "is-active" : ""}`} aria-label="Flujos" title="Flujos"><GitBranch size={19} strokeWidth={2} /><span className="wa-rail-label">Flujos</span></Link>
          <Link href="/ajustes/whatsapp" className={`wa-rail-link ${inSettings ? "is-active" : ""}`} aria-label="Ajustes" title="Ajustes"><Settings2 size={19} strokeWidth={2} /><span className="wa-rail-label">Ajustes</span></Link>
        </nav>
        <div className="wa-rail-bottom">
          <button type="button" className="wa-icon-button wa-theme-toggle" onClick={() => toggleTheme?.()} title={theme === "dark" ? "Modo claro" : "Modo oscuro"} aria-label={theme === "dark" ? "Activar modo claro" : "Activar modo oscuro"}>
            {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
          </button>
          <span className="wa-owner-avatar" title={liveMode ? accountLabel : "Demo"}>{liveMode ? (accountLabel.slice(0, 2).toUpperCase() || "FC") : "D"}</span>
          <span className="wa-owner-caption" title={accountLabel}>{liveMode ? accountLabel : "Cuenta demo"}</span>
          {liveMode && <button type="button" className="wa-icon-button" onClick={() => void signOut()} title="Cerrar sesión" aria-label="Cerrar sesión"><LogOut size={15} /></button>}
        </div>
      </aside>
      <main className="wa-page-content">
        <div className="wa-demo-ribbon"><span className={`wa-demo-dot ${liveMode ? "is-live" : ""}`} /> {liveMode ? "Sesión privada de FlashCreator" : "Vista de demostración"} <span className="wa-demo-separator">·</span> {liveMode ? "Tus datos están ligados a tu cuenta" : "datos ficticios; conexiones no activas"}</div>
        <div className="wa-page-body">{children}</div>
      </main>
    </div>
  );
}
