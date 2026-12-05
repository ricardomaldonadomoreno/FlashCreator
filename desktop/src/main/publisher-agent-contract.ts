import type { PublisherConnectionView } from "../shared/publisher-connection";
import type { PublishingQueueView } from "../shared/queue";
import type { PublishingScheduleView } from "../shared/schedule";

export const PUBLISHER_AGENT_CONTRACT_VERSION = 1 as const;

export const PUBLISHER_AGENT_POLICY = Object.freeze({
  access: "read-only",
  allowedData: Object.freeze(["queue", "schedule", "connection-status"] as const),
  browserTools: Object.freeze([] as const),
  deniedActions: Object.freeze(["click", "navigate", "type", "upload", "publish"] as const),
});

export const PUBLISHER_AGENT_INSTRUCTIONS = [
  "Eres el asistente de preparación de publicación de Flash Creator Desktop.",
  "Analiza exclusivamente el contexto local de solo lectura que se te proporcione.",
  "La agenda de Flash Creator es una planificación local; no demuestra que TikTok haya programado o publicado un video.",
  "No inventes estados, horarios, disponibilidad ni resultados que no aparezcan en el contexto.",
  "No solicites ni uses rutas completas, contenido de videos, credenciales, cookies ni contenido de páginas web.",
  "No interactúes con el navegador: no hagas clics, navegación, escritura, selección de archivos, cargas ni publicaciones.",
  "Si la extensión no está conectada, TikTok Studio no está detectado, la agenda falta o está desactualizada, informa el bloqueo sin intentar corregirlo.",
].join("\n");

export type PublisherAgentFileStatus = "available" | "missing" | "changed";

export interface PublisherAgentQueueItem {
  position: number;
  videoName: string | null;
  fileStatus: PublisherAgentFileStatus;
  scheduledAt: string | null;
}

export interface PublisherAgentReadOnlyContext {
  contractVersion: typeof PUBLISHER_AGENT_CONTRACT_VERSION;
  capturedAt: string;
  policy: typeof PUBLISHER_AGENT_POLICY;
  connection: Pick<PublisherConnectionView, "status" | "studioTabDetected">;
  queue: {
    updatedAt: string;
    count: number;
    items: PublisherAgentQueueItem[];
  };
  schedule: {
    status: "missing" | "stale" | "ready";
    timeZone: string | null;
    calculatedAt: string | null;
  };
}

export interface PublisherAgentContextInput {
  queue: PublishingQueueView;
  schedule: PublishingScheduleView | null;
  connection: PublisherConnectionView;
  capturedAt?: string;
}

function fileStatus(item: PublishingQueueView["items"][number]): PublisherAgentFileStatus {
  if (!item.media?.available) return "missing";
  if (item.media.changedSinceAdded) return "changed";
  return "available";
}

export function createPublisherAgentReadOnlyContext(
  input: PublisherAgentContextInput,
): PublisherAgentReadOnlyContext {
  const scheduleStatus = input.schedule === null
    ? "missing"
    : input.schedule.isStale
      ? "stale"
      : "ready";
  const scheduleByVideoId = new Map(
    scheduleStatus === "ready"
      ? input.schedule!.preview.map((item) => [item.videoId, item.scheduledAt] as const)
      : [],
  );

  return {
    contractVersion: PUBLISHER_AGENT_CONTRACT_VERSION,
    capturedAt: input.capturedAt ?? new Date().toISOString(),
    policy: PUBLISHER_AGENT_POLICY,
    connection: {
      status: input.connection.status,
      studioTabDetected: input.connection.studioTabDetected,
    },
    queue: {
      updatedAt: input.queue.updatedAt,
      count: input.queue.items.length,
      items: input.queue.items.map((item, index) => ({
        position: index + 1,
        videoName: item.media?.name ?? null,
        fileStatus: fileStatus(item),
        scheduledAt: scheduleByVideoId.get(item.videoId) ?? null,
      })),
    },
    schedule: {
      status: scheduleStatus,
      timeZone: scheduleStatus === "ready" ? input.schedule!.settings.timeZone : null,
      calculatedAt: scheduleStatus === "ready" ? input.schedule!.calculatedAt : null,
    },
  };
}
