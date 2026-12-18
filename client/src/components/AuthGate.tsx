import { FormEvent, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

export default function AuthGate({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(Boolean(supabase));
  const [sessionExists, setSessionExists] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    void supabase.auth.getSession().then(({ data }) => {
      setSessionExists(Boolean(data.session));
      setLoading(false);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => setSessionExists(Boolean(session)));
    return () => subscription.unsubscribe();
  }, []);

  if (!supabase) return children;
  if (loading) return <main className="wa-auth-page"><p>Comprobando sesión…</p></main>;
  if (sessionExists) return children;

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase) return;
    setSubmitting(true);
    setError("");
    const { error: signInError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (signInError) setError("No se pudo iniciar sesión. Revisa el correo y la contraseña de tu cuenta de Supabase.");
    setSubmitting(false);
  };

  return (
    <main className="wa-auth-page">
      <form className="wa-auth-card" onSubmit={onSubmit}>
        <span className="wa-auth-mark">wa</span>
        <p className="wa-settings-kicker">ACCESO PRIVADO</p>
        <h1>Inicia sesión</h1>
        <p>WA Assist no permite registro público. Usa la cuenta que creaste para el propietario en Supabase.</p>
        <label>Correo electrónico<input type="email" autoComplete="username" value={email} onChange={event => setEmail(event.target.value)} required /></label>
        <label>Contraseña<input type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} required /></label>
        {error && <div role="alert" className="wa-auth-error">{error}</div>}
        <button className="wa-primary-button" type="submit" disabled={submitting}>{submitting ? "Ingresando…" : "Entrar a la bandeja"}</button>
      </form>
    </main>
  );
}
