import { useState } from "react";
import { Check, Code2, Copy, Globe } from "lucide-react";
import { toast } from "sonner";

type Props = { publicUrl: string; displayName: string };

function escapeHtml(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function escapeJs(value: string) {
  return value.replace(/\\/g, "\\\\").replace(/'/g, "\\'").replace(/\n/g, " ").replace(/\r/g, " ");
}

function iframeCode(publicUrl: string, displayName: string) {
  const name = escapeHtml(displayName);
  return `<iframe
  src="${publicUrl}"
  title="${name}"
  style="width:100%;height:640px;border:0;border-radius:16px;box-shadow:0 10px 40px rgba(0,0,0,.12)"
  loading="lazy"
></iframe>`;
}

function widgetCode(publicUrl: string, displayName: string) {
  const name = escapeHtml(displayName);
  const jsName = escapeJs(displayName);
  return `<!-- Chat web de FlashCreator -->
<button id="fc-chat-btn" aria-label="Abrir chat" style="position:fixed;right:20px;bottom:20px;z-index:9999;border:0;border-radius:999px;padding:14px 20px;background:#1f7a4d;color:#fff;font:600 15px system-ui;cursor:pointer;box-shadow:0 8px 24px rgba(0,0,0,.25)">💬 ${name}</button>
<iframe id="fc-chat-frame" src="${publicUrl}" title="${name}" style="display:none;position:fixed;right:20px;bottom:84px;z-index:9999;width:min(400px,calc(100vw - 32px));height:min(600px,calc(100dvh - 120px));border:0;border-radius:16px;box-shadow:0 16px 48px rgba(0,0,0,.28);background:#fff" loading="lazy"></iframe>
<script>
  (function () {
    var btn = document.getElementById('fc-chat-btn');
    var frame = document.getElementById('fc-chat-frame');
    btn.addEventListener('click', function () {
      var open = frame.style.display !== 'none';
      frame.style.display = open ? 'none' : 'block';
      btn.textContent = open ? '💬 ${jsName}' : '✕ Cerrar chat';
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
