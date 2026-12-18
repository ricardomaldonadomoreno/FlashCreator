import { useEffect, useState, type ReactNode } from "react";
import { useLocation } from "wouter";
import { supabase } from "@/lib/supabase";

export default function AuthGate({ children }: { children: ReactNode }) {
  const [, navigate] = useLocation();
  const [loading, setLoading] = useState(Boolean(supabase));
  const [sessionExists, setSessionExists] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSessionExists(Boolean(data.session));
      setLoading(false);
      if (!data.session) navigate("/login", { replace: true });
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      setSessionExists(Boolean(session));
      setLoading(false);
      if (!session) navigate("/login", { replace: true });
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [navigate]);

  if (!supabase) return children;
  if (loading) return <main className="wa-auth-page"><p>Comprobando sesión…</p></main>;
  if (!sessionExists) return null;
  return children;
}
