type Props = { size?: number; className?: string };

/**
 * Globo de chat verde familiar (estilo mensajería tipo WhatsApp),
 * dibujado con SVG propio: no usa logos ni marcas de Meta/WhatsApp.
 */
export default function WhatsChatIcon({ size = 28, className }: Props) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <path
        fill="#25D366"
        d="M24 3C12.4 3 3 12.4 3 24c0 3.8 1 7.4 2.9 10.6L3 45l10.7-2.8c3 1.7 6.6 2.8 10.3 2.8 11.6 0 21-9.4 21-21S35.6 3 24 3Z"
      />
      <path
        fill="#fff"
        d="M24 8.2c-8.7 0-15.8 7.1-15.8 15.8 0 2.8.7 5.4 2.1 7.7l.4.7-1.5 5.6 5.8-1.5.6.4c2.4 1.4 5.2 2.2 8.4 2.2 8.7 0 15.8-7.1 15.8-15.8S32.7 8.2 24 8.2Zm7.8 20.9c-.3.9-1.9 1.8-2.6 1.9-.7.1-1.5.3-5.1-1.1-4.3-1.7-7-6.1-7.2-6.4-.2-.3-1.7-2.2-1.7-4.3 0-2 1.1-3 1.5-3.4.4-.4.8-.5 1.1-.5h.8c.3 0 .6-.1 1 .7.3.8 1.2 3 1.3 3.2.1.2.2.5 0 .8-.3.6-.6.9-.9 1.2-.3.3-.6.6-.3 1.1.3.5 1.3 2.1 2.8 3.4 1.9 1.7 3.5 2.2 4 2.4.5.2.8.1 1.1-.3.3-.4 1.2-1.4 1.5-1.9.3-.5.6-.4 1-.2l3.2 1.5c.3.2.5.3.6.4 0 .1 0 .7-.3 1.5Z"
        opacity=".96"
      />
    </svg>
  );
}
