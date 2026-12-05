export interface PublisherStudioInspection {
  inspectedAt: string;
  interactiveControlCount: number;
  uploadControlDetected: boolean;
}

const INTERACTIVE_CONTROL_LINE = /^\s*-\s*(?:button|link|textbox|combobox|checkbox|radio|tab|menuitem|option|spinbutton|switch)\b/iu;
const UPLOAD_LABEL = /\b(?:upload|subir|cargar)(?:\s+(?:video|vídeo|contenido))?\b/iu;

export function summarizePublisherStudioSnapshot(
  snapshot: string,
  inspectedAt = new Date().toISOString(),
): PublisherStudioInspection {
  const controls = snapshot
    .split(/\r?\n/u)
    .filter((line) => INTERACTIVE_CONTROL_LINE.test(line));

  return {
    inspectedAt,
    interactiveControlCount: controls.length,
    uploadControlDetected: controls.some((line) => UPLOAD_LABEL.test(line)),
  };
}
