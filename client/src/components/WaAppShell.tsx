import type { ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { LogOut, MessageCircle, Settings2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";

type Props = { children: ReactNode };

export default function WaAppShell({ children }: Props) {
  const [location] = useLocation();
  const inSettings = location === "/ajustes";
  const liveMode = Boolean(supabase);

  const signOut = async () => {
    if (!supabase) return;
    const { error } = await supabase.auth.signOut();
    if (error) toast.error("No se pudo cerrar sesión");
  };

  return (
    <div className="wa-app-shell">
      <aside className="wa-rail" aria-label="Navegación principal">
        <Link href="/" className="wa-brand-mark" aria-label="WA Assist, bandeja">
          <span className="wa-brand-icon"><MessageCircle size={21} strokeWidth={2.4} /></span>
          <span className="wa-brand-spark"><Sparkles size={11} /></span>
        </Link>
        <nav className="wa-rail-nav">
          <Link href="/" className={`wa-rail-link ${!inSettings ? "is-active" : ""}`} aria-label="Bandeja" title="Bandeja"><MessageCircle size={19} strokeWidth={2} /><span className="wa-rail-label">Bandeja</span></Link>
          <Link href="/ajustes" className={`wa-rail-link ${inSettings ? "is-active" : ""}`} aria-label="Ajustes" title="Ajustes"><Settings2 size={19} strokeWidth={2} /><span className="wa-rail-label">Ajustes</span></Link>
        </nav>
        <div className="wa-rail-bottom">
          <span className="wa-owner-avatar" title={liveMode ? "Cuenta privada" : "Demo"}>{liveMode ? "RM" : "D"}</span>
          <span className="wa-owner-caption">{liveMode ? "Cuenta privada" : "Cuenta demo"}</span>
          {liveMode && <button type="button" className="wa-icon-button" onClick={() => void signOut()} title="Cerrar sesión" aria-label="Cerrar sesión"><LogOut size={15} /></button>}
        </div>
      </aside>
      <main className="wa-page-content">
        <div className="wa-demo-ribbon"><span className="wa-demo-dot" /> {liveMode ? "Sesión privada de Supabase" : "Vista de demostración"} <span className="wa-demo-separator">·</span> {liveMode ? "Bandeja con datos reales al conectar Meta" : "datos ficticios; conexiones no activas"}</div>
        <div className="wa-page-body">{children}</div>
      </main>
    </div>
  );
}
