import { useState } from "react";
import { Check, Code2, Copy, Globe } from "lucide-react";
import { toast } from "sonner";

type Props = { publicUrl: string; displayName: string };

function escapeHtml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function escapeJs(value: string) {
  return JSON.stringify(value).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");
}

function embedIds(publicUrl: string) {
  const suffix = publicUrl.split("/").pop()?.replace(/[^a-zA-Z0-9_-]/g, "") || "chat";
  return { button: `fc-chat-btn-${suffix}`, frame: `fc-chat-frame-${suffix}` };
}

function iframeCode(publicUrl: string, displayName: string) {
  const name = escapeHtml(displayName);
  return `<iframe
  src="${escapeHtml(publicUrl)}"
  title="${name}"
  style="width:100%;height:640px;border:0;border-radius:16px;box-shadow:0 10px 40px rgba(0,0,0,.12)"
  loading="lazy"
></iframe>`;
}

function widgetCode(publicUrl: string, displayName: string) {
  const name = escapeHtml(displayName);
  const jsName = escapeJs(displayName);
  const ids = embedIds(publicUrl);
  return `<!-- Chat web de FlashCreator -->
<button id="${ids.button}" aria-label="Abrir chat con ${name}" title="${name}" style="position:fixed;right:20px;bottom:20px;z-index:9999;display:grid;place-items:center;width:58px;height:58px;border:0;border-radius:50%;background:#25d366;color:#fff;cursor:pointer;box-shadow:0 8px 24px rgba(0,0,0,.28)"><svg width="30" height="30" viewBox="0 0 48 48" fill="none" aria-hidden="true"><path fill="#fff" d="M24 4C13 4 4 13 4 24c0 3.5.9 6.9 2.7 9.9L4 44l10.4-2.7C17.2 42.8 20.5 44 24 44c11 0 20-9 20-20S35 4 24 4Z"/><path fill="#25d366" d="M24 11.5c-6.9 0-12.5 5.6-12.5 12.5 0 2.2.6 4.3 1.7 6.1l.3.6-1.2 4.4 4.6-1.2.5.3c.2.2.5.5.8.6.3.7 1 2.4 1 2.6.1.2.2.4 0 .7-.2.5-.5.7-.7 1-.3.3-.5.5-.2.9.2.4 1 1.7 2.2 2.7 1.5 1.4 2.8 1.8 3.2 2 .4.2.6.1.9-.2.2-.3 1-1.1 1.2-1.5.2-.4.5-.3.8-.2l2.5 1.2c.3.1.4.2.5.3 0 .1 0 .6-.3 1.2Z"/></svg></button>
<iframe id="${ids.frame}" src="${escapeHtml(publicUrl)}" title="${name}" style="display:none;position:fixed;right:20px;bottom:90px;z-index:9999;width:min(400px,calc(100vw - 32px));height:min(600px,calc(100dvh - 120px));border:0;border-radius:18px;box-shadow:0 16px 48px rgba(0,0,0,.28);background:#efeae2" loading="lazy"></iframe>
<script>
  (function () {
    var btn = document.getElementById('${ids.button}');
    var frame = document.getElementById('${ids.frame}');
    btn.addEventListener('click', function () {
      var open = frame.style.display !== 'none';
      frame.style.display = open ? 'none' : 'block';
      btn.setAttribute('aria-label', open ? 'Abrir chat con ' + ${jsName} : 'Cerrar chat');
      btn.style.background = open ? '#25d366' : '#008069';
    });
  })();
</script>`;
}

function CodeBlock({ title, code }: { title: string; code: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("No se pudo copiar", { description: "Selecciona el código y cópialo manualmente." });
    }
  };
  return (
    <div className="wa-embed-code">
      <div className="wa-embed-code-head">
        <strong>{title}</strong>
        <button type="button" className="wa-secondary-button" onClick={() => void copy()}>{copied ? <Check size={14} /> : <Copy size={14} />} {copied ? "Copiado" : "Copiar código"}</button>
      </div>
      <pre><code>{code}</code></pre>
    </div>
  );
}

export default function WebChatEmbed({ publicUrl, displayName }: Props) {
  return (
    <section className="wa-connection-card" aria-label="Cómo incrustar el chat web">
      <div className="wa-card-heading">
        <div className="wa-provider-icon wa-openrouter-provider"><Code2 size={20} /></div>
        <div>
          <h2>Incrusta el chat en tu página</h2>
          <p>Copia uno de estos códigos y pégalo en el HTML de tu web. No necesitas claves ni tocar FlashCreator.</p>
        </div>
      </div>
      <div className="wa-provider-callout wa-ai-callout"><Globe size={16} /><span>El chat solo responde mientras esté activado en la tarjeta de arriba. Si lo apagas, el código mostrará «Chat no disponible».</span></div>
      <ol className="wa-embed-steps">
        <li><strong>Elige el estilo.</strong> El botón flotante es el más usado: aparece en una esquina y se abre al hacer clic.</li>
        <li><strong>Copia el código</strong> con el botón de cada bloque.</li>
        <li><strong>Pégalo en tu página</strong>, justo antes de la etiqueta <code>&lt;/body&gt;</code>. En WordPress usa un bloque HTML personalizado; en Wix o Shopify, un elemento de HTML integrado.</li>
        <li><strong>Publica y prueba.</strong> Abre tu página, pulsa el botón flotante y haz una pregunta de prueba.</li>
      </ol>
      <CodeBlock title="Botón flotante (recomendado)" code={widgetCode(publicUrl, displayName)} />
      <CodeBlock title="Marco fijo (iframe)" code={iframeCode(publicUrl, displayName)} />
      <p className="wa-field-hint">El botón flotante funciona en cualquier página HTML. El marco fijo ocupa un bloque completo de tu página, ideal para una sección de «Pregúntanos».</p>
    </section>
  );
}
