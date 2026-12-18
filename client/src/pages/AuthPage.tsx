import { FormEvent, useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Bot, Check, LockKeyhole } from "lucide-react";
import { Link, useLocation } from "wouter";
import { supabase } from "@/lib/supabase";

type AuthMode = "login" | "signup";

export default function AuthPage({ mode }: { mode: AuthMode }) {
  const [, navigate] = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    void supabase.auth.getSession().then(({ data }) => {
      if (data.session) navigate("/bandeja", { replace: true });
    });
  }, [navigate]);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase) {
      setError("Supabase todavía no está configurado en esta aplicación.");
      return;
    }
    setSubmitting(true);
    setError("");
    setMessage("");
    const result = mode === "login"
      ? await supabase.auth.signInWithPassword({ email: email.trim(), password })
      : await supabase.auth.signUp({ email: email.trim(), password });
    if (result.error) {
      setError(mode === "login" ? "No se pudo iniciar sesión. Revisa el correo y la contraseña." : result.error.message);
    } else if (mode === "signup") {
      setMessage("Cuenta creada. Revisa tu correo para confirmar el acceso antes de iniciar sesión.");
    } else {
      navigate("/bandeja", { replace: true });
    }
    setSubmitting(false);
  };

  const isLogin = mode === "login";
  return (
    <main className="imbot-auth-page">
      <div className="imbot-auth-visual"><Link href="/" className="imbot-auth-logo"><span><Bot size={19} /></span> Im <strong>Bot</strong></Link><div><div className="imbot-eyebrow"><span><Check size={13} /></span> TU ESPACIO DE TRABAJO</div><h1>Atiende cada conversación con más contexto.</h1><p>Conecta tu negocio, configura tu asistente y empieza a preparar respuestas para vender mejor por WhatsApp.</p></div><div className="imbot-auth-quote">“La IA propone. Tú decides cómo atender.”</div></div>
      <div className="imbot-auth-panel"><Link href="/" className="imbot-back-home"><ArrowLeft size={15} /> Volver al inicio</Link><div className="imbot-auth-form-wrap"><span className="imbot-auth-form-icon"><LockKeyhole size={19} /></span><div className="imbot-auth-kicker">{isLogin ? "BIENVENIDO DE VUELTA" : "COMIENZA AHORA"}</div><h2>{isLogin ? "Inicia sesión" : "Crea tu cuenta"}</h2><p>{isLogin ? "Entra a tu bandeja privada de Im Bot." : "Configura tu espacio para comenzar a atender."}</p><form onSubmit={onSubmit}><label>Correo electrónico<input type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} required /></label><label>Contraseña<input type="password" autoComplete={isLogin ? "current-password" : "new-password"} minLength={6} value={password} onChange={event => setPassword(event.target.value)} required /></label>{error && <div className="imbot-auth-error" role="alert">{error}</div>}{message && <div className="imbot-auth-success" role="status">{message}</div>}<button type="submit" className="imbot-button imbot-auth-submit" disabled={submitting}>{submitting ? "Procesando…" : isLogin ? "Entrar a Im Bot" : "Crear mi cuenta"}<ArrowRight size={16} /></button></form><div className="imbot-auth-switch">{isLogin ? "¿Todavía no tienes cuenta?" : "¿Ya tienes una cuenta?"} <Link href={isLogin ? "/registro" : "/login"}>{isLogin ? "Crea una" : "Inicia sesión"}</Link></div></div></div>
    </main>
  );
}
