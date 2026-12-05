import type { PublisherConnectionView } from "./publisher-connection";
import type { PublishingQueueItemView, PublishingQueueView } from "./queue";
import type { PublishingRunView } from "./publishing-run";
import type { PublishingScheduleView } from "./schedule";

export type PublisherPreflightState = "ready" | "attention" | "blocked" | "completed" | "unavailable";
export type PublisherPreflightFileStatus = "available" | "missing" | "changed";
export type PublisherPreflightProgressStatus = "pending" | "in-progress" | "error" | "unprepared" | "unknown";

export interface PublisherPreflightItem {
  position: number;
  videoName: string | null;
  fileStatus: PublisherPreflightFileStatus;
  scheduledAt: string | null;
  timeZone: string | null;
  progressStatus: PublisherPreflightProgressStatus;
}

export interface PublisherPreflightReport {
  state: PublisherPreflightState;
  summary: string;
  nextItem: PublisherPreflightItem | null;
  warnings: string[];
}

export interface PublisherPreflightInput {
  queueReady: boolean;
  queue: PublishingQueueView;
  schedule: PublishingScheduleView | null;
  scheduleConfigDirty: boolean;
  publishingRun: PublishingRunView | null;
  connection: PublisherConnectionView;
}

function fileStatus(item: PublishingQueueItemView): PublisherPreflightFileStatus {
  if (!item.media?.available) return "missing";
  if (item.media.changedSinceAdded) return "changed";
  return "available";
}

function queueSignature(videoIds: string[]): string {
  return JSON.stringify(videoIds);
}

function scheduleSignature(schedule: PublishingScheduleView): string {
  return JSON.stringify({
    queueSignature: schedule.queueSignature,
    settings: schedule.settings,
    preview: schedule.preview,
  });
}

function connectionWarnings(connection: PublisherConnectionView): string[] {
  const warnings: string[] = [];
  if (connection.status !== "connected") {
    const message = connection.status === "connecting"
      ? "La extensión Playwright todavía no está conectada."
      : connection.status === "error"
        ? "La conexión con Playwright tiene un error."
        : "La extensión Playwright está desconectada.";
    warnings.push(message);
  } else if (connection.studioTabDetected !== true) {
    warnings.push("TikTok Studio no está detectado entre las pestañas autorizadas.");
  }
  return warnings;
}

export function derivePublisherPreflight(input: PublisherPreflightInput): PublisherPreflightReport {
  if (!input.queueReady) {
    return {
      state: "unavailable",
      summary: "No se pudo leer la cola local para comprobar el siguiente video.",
      nextItem: null,
      warnings: [],
    };
  }

  if (input.queue.items.length === 0) {
    return {
      state: "blocked",
      summary: "La cola está vacía; agrega videos para comprobar el siguiente paso.",
      nextItem: null,
      warnings: [],
    };
  }

  const queueIds = input.queue.items.map((item) => item.videoId);
  const currentQueueSignature = queueSignature(queueIds);
  const scheduleIsCurrent = Boolean(input.schedule
    && !input.schedule.isStale
    && !input.scheduleConfigDirty
    && input.schedule.queueSignature === currentQueueSignature
    && queueSignature(input.schedule.preview.map((item) => item.videoId)) === currentQueueSignature);
  const runIsCurrent = Boolean(input.publishingRun
    && !input.publishingRun.isStale
    && scheduleIsCurrent
    && input.publishingRun.queueSignature === currentQueueSignature
    && input.schedule
    && input.publishingRun.scheduleSignature === scheduleSignature(input.schedule));

  let candidate: PublishingQueueItemView | null = null;
  let progressStatus: PublisherPreflightProgressStatus = "unprepared";

  if (input.publishingRun && !runIsCurrent) {
    // Do not guess the next item when saved progress belongs to a different plan.
  } else if (input.publishingRun) {
    const statusByVideoId = new Map(input.publishingRun.items.map((item) => [item.videoId, item.status]));
    const candidateIndex = input.queue.items.findIndex((item) => statusByVideoId.get(item.videoId) !== "completed");
    if (candidateIndex < 0) {
      return {
        state: "completed",
        summary: "Todos los videos del flujo local están marcados como completados.",
        nextItem: null,
        warnings: [],
      };
    }
    candidate = input.queue.items[candidateIndex];
    const currentStatus = statusByVideoId.get(candidate.videoId);
    progressStatus = currentStatus === "pending" || currentStatus === "in-progress" || currentStatus === "error"
      ? currentStatus
      : "unknown";
  } else {
    candidate = input.queue.items[0];
  }

  const warnings = connectionWarnings(input.connection);
  if (!input.schedule) {
    warnings.push("Todavía no hay una agenda guardada.");
  } else if (!scheduleIsCurrent) {
    warnings.push("La agenda está desactualizada o los cambios aún no se han guardado; recalcula la vista previa.");
  }

  if (input.publishingRun && !runIsCurrent) {
    warnings.push("El progreso guardado no coincide con la cola o la agenda actual; revísalo antes de continuar.");
  } else if (!input.publishingRun) {
    warnings.push("El progreso local aún no está preparado; esta comprobación no inicia ninguna acción.");
  } else if (progressStatus === "in-progress") {
    warnings.push("El primer video incompleto quedó en proceso; verifica manualmente su estado antes de continuar.");
  } else if (progressStatus === "error") {
    warnings.push("El primer video incompleto tiene un error guardado; revísalo antes de continuar.");
  } else if (progressStatus === "unknown") {
    warnings.push("No se pudo confirmar el estado del próximo video en el progreso guardado.");
  }

  if (!candidate) {
    return {
      state: "blocked",
      summary: "No se puede determinar el siguiente video hasta revisar el progreso guardado.",
      nextItem: null,
      warnings,
    };
  }

  const candidateFileStatus = fileStatus(candidate);
  if (candidateFileStatus === "missing") {
    warnings.push("El archivo original no está disponible en la ubicación registrada.");
  } else if (candidateFileStatus === "changed") {
    warnings.push("El archivo cambió desde que se agregó a la biblioteca; revísalo antes de continuar.");
  }

  const plannedSlot = scheduleIsCurrent
    ? input.schedule!.preview.find((item) => item.videoId === candidate!.videoId)
    : undefined;
  if (scheduleIsCurrent && !plannedSlot) {
    warnings.push("No se encontró un horario para este elemento en la vista previa guardada.");
  }

  const hasBlockingPrerequisite = input.connection.status !== "connected"
    || input.connection.studioTabDetected !== true
    || !scheduleIsCurrent
    || !plannedSlot
    || candidateFileStatus !== "available"
    || Boolean(input.publishingRun && !runIsCurrent)
    || progressStatus === "unknown";
  const needsReview = progressStatus === "unprepared" || progressStatus === "in-progress" || progressStatus === "error";
  const state: PublisherPreflightState = hasBlockingPrerequisite
    ? "blocked"
    : needsReview
      ? "attention"
      : "ready";

  return {
    state,
    summary: state === "ready"
      ? "El siguiente video y su horario están disponibles. Esta vista previa no inicia ninguna acción."
      : state === "attention"
        ? "Se identificó el elemento, pero hay que preparar o revisar el progreso antes de continuar."
        : "Hay requisitos pendientes antes de continuar.",
    nextItem: {
      position: input.queue.items.findIndex((item) => item.videoId === candidate!.videoId) + 1,
      videoName: candidate.media?.name ?? null,
      fileStatus: candidateFileStatus,
      scheduledAt: plannedSlot?.scheduledAt ?? null,
      timeZone: scheduleIsCurrent ? input.schedule!.settings.timeZone : null,
      progressStatus,
    },
    warnings,
  };
}
