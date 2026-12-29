import { ArrowRight, Bot, Check, FileText, Image, MessageCircle, Moon, Sparkles, Sun, WandSparkles } from "lucide-react";
import { Link } from "wouter";
import { useTheme } from "@/contexts/ThemeContext";

const benefits = [
  "Respuestas adaptadas a cada conversación",
  "Información de tu negocio como contexto",
  "Soporte para modelos de IA gratuitos y de pago",
];

export default function Landing() {
  const { theme, toggleTheme } = useTheme();
  return (
    <main className="imbot-landing">
      <nav className="imbot-nav">
        <Link href="/" className="imbot-logo" aria-label="Ricky Bot, inicio">
          <span className="imbot-logo-mark"><Bot size={20} /></span>
          <span>Ricky <strong>Bot</strong></span>
        </Link>
        <div className="imbot-nav-actions">
          <button type="button" className="imbot-theme-toggle" onClick={() => toggleTheme?.()} title={theme === "dark" ? "Modo claro" : "Modo oscuro"} aria-label={theme === "dark" ? "Activar modo claro" : "Activar modo oscuro"}>
            {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
          </button>
          <Link href="/login" className="imbot-nav-login">Iniciar sesión</Link>
          <Link href="/registro" className="imbot-button imbot-button-small">Crear cuenta <ArrowRight size={15} /></Link>
        </div>
      </nav>

      <section className="imbot-hero">
        <div className="imbot-hero-copy">
          <div className="imbot-eyebrow"><span><Sparkles size={13} /></span> AGENTE DE CIERRE DE VENTAS POR MENSAJERÍA</div>
          <h1>Responde mejor.<br /><em>Cierra más.</em></h1>
          <p className="imbot-hero-lead">Ricky Bot ayuda a tu negocio a atender conversaciones por WhatsApp y por tu página web con respuestas profesionales, amigables y orientadas a cerrar cada venta.</p>
          <div className="imbot-hero-actions">
            <Link href="/registro" className="imbot-button">Empieza gratis <ArrowRight size={17} /></Link>
            <Link href="/login" className="imbot-text-link">Ya tengo una cuenta <ArrowRight size={15} /></Link>
          </div>
          <div className="imbot-trust-line"><span className="imbot-trust-check"><Check size={12} /></span> Tú mantienes el control de cada respuesta</div>
        </div>

        <div className="imbot-hero-visual" aria-label="Ejemplo de conversación asistida por Ricky Bot">
          <div className="imbot-glow" />
          <div className="imbot-chat-window">
            <div className="imbot-chat-topbar"><span className="imbot-chat-avatar">CM</span><div><strong>Claudia Morales</strong><small>en WhatsApp · activa ahora</small></div><span className="imbot-online-dot" /></div>
            <div className="imbot-chat-body">
              <div className="imbot-bubble imbot-bubble-in">Hola, me interesa el plan para mi tienda. ¿Puedo empezar esta semana?<small>10:42</small></div>
              <div className="imbot-ai-note"><span><WandSparkles size={13} /></span><div><strong>Ricky Bot sugiere</strong><p>Una respuesta clara y orientada a cerrar la venta.</p></div></div>
              <div className="imbot-bubble imbot-bubble-out">¡Hola, Claudia! Sí, podemos ayudarte a comenzar esta semana. Te cuento cómo funciona el plan y coordinamos el primer paso. <small>10:43 · <Check size={10} /></small></div>
            </div>
            <div className="imbot-chat-compose"><span>Respuesta revisada por ti</span><button type="button" aria-label="Enviar ejemplo"><ArrowRight size={16} /></button></div>
          </div>
          <div className="imbot-floating-card imbot-floating-ai"><span><Sparkles size={15} /></span><div><strong>Respuesta contextual</strong><small>Sin frases prefabricadas</small></div></div>
          <div className="imbot-floating-card imbot-floating-sale"><span><Check size={15} /></span><div><strong>Conversación lista</strong><small>para avanzar la venta</small></div></div>
        </div>
      </section>

      <section className="imbot-proof-strip">
        <span>Diseñado para negocios que venden por mensajería</span>
        <div><span><MessageCircle size={15} /> WhatsApp</span><span><Bot size={15} /> Página web</span><span><WandSparkles size={15} /> IA flexible</span></div>
      </section>

      <section className="imbot-features" id="como-funciona">
        <div className="imbot-section-heading"><div className="imbot-eyebrow">CÓMO TRABAJA</div><h2>Tu negocio enseña.<br /><em>Ricky Bot cierra.</em></h2><p>Le das el contexto que necesita y lo limitas a la información que puede usar. Así cada conversación por WhatsApp o por tu web mantiene tu forma de atender.</p></div>
        <div className="imbot-feature-grid">
          <article className="imbot-feature-card"><span className="imbot-feature-icon"><FileText size={20} /></span><span className="imbot-card-number">01</span><h3>Conoce tu negocio</h3><p>Agrega servicios, precios, políticas, preguntas frecuentes y documentos para que la IA responda con base en tu información.</p></article>
          <article className="imbot-feature-card imbot-feature-card-accent"><span className="imbot-feature-icon"><MessageCircle size={20} /></span><span className="imbot-card-number">02</span><h3>Entiende el chat</h3><p>No repite un guion. Lee el contexto de la conversación y adapta el tono, la intención y el siguiente paso.</p></article>
          <article className="imbot-feature-card"><span className="imbot-feature-icon"><Image size={20} /></span><span className="imbot-card-number">03</span><h3>Convierte mejor</h3><p>Prepara respuestas profesionales y amigables para resolver dudas, calificar oportunidades y acercar cada negocio al cierre.</p></article>
        </div>
      </section>

      <section className="imbot-cta">
        <div><span className="imbot-cta-mark"><Bot size={21} /></span><h2>Tu próxima conversación puede ser una venta.</h2><p>Empieza con el modelo que prefieras y cambia cuando tu negocio lo necesite.</p></div>
        <Link href="/registro" className="imbot-button imbot-button-light">Crear mi cuenta <ArrowRight size={17} /></Link>
      </section>

      <footer className="imbot-footer"><span>Ricky <strong>Bot</strong></span><span>Agente de cierre de ventas por mensajería.</span></footer>
    </main>
  );
}
