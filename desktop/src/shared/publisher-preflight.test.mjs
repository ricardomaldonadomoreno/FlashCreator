import assert from "node:assert/strict";
import test from "node:test";
import { derivePublisherPreflight } from "./publisher-preflight.ts";

const queueIds = ["video-1", "video-2"];
const queueSignature = JSON.stringify(queueIds);
const scheduleSignature = (schedule) => JSON.stringify({
  queueSignature: schedule.queueSignature,
  settings: schedule.settings,
  preview: schedule.preview,
});
const queue = {
  version: 1,
  updatedAt: "2026-12-05T12:00:00.000Z",
  items: [
    {
      videoId: "video-1",
      addedAt: "2026-12-05T11:00:00.000Z",
      media: {
        id: "media-1",
        path: "/private/first.mp4",
        name: "first.mp4",
        extension: ".mp4",
        mimeType: "video/mp4",
        sizeBytes: 1024,
        lastModifiedAt: "2026-12-04T10:00:00.000Z",
        lastModifiedMs: 1796378400000,
        addedAt: "2026-12-05T11:00:00.000Z",
        available: true,
        changedSinceAdded: false,
      },
    },
    {
      videoId: "video-2",
      addedAt: "2026-12-05T11:01:00.000Z",
      media: {
        id: "media-2",
        path: "/private/second.mp4",
        name: "second.mp4",
        extension: ".mp4",
        mimeType: "video/mp4",
        sizeBytes: 2048,
        lastModifiedAt: "2026-12-04T11:00:00.000Z",
        lastModifiedMs: 1796382000000,
        addedAt: "2026-12-05T11:01:00.000Z",
        available: true,
        changedSinceAdded: false,
      },
    },
  ],
};

const scheduleDocument = {
  version: 1,
  settings: {
    startDate: "2026-12-06",
    startTime: "09:00",
    intervalHours: 8,
    intervalMinutes: 0,
    timeZone: "America/Bogota",
  },
  preview: [
    { videoId: "video-1", scheduledAt: "2026-12-06T14:00:00.000Z" },
    { videoId: "video-2", scheduledAt: "2026-12-06T22:00:00.000Z" },
  ],
  queueSignature,
  calculatedAt: "2026-12-05T12:05:00.000Z",
};
const schedule = { ...scheduleDocument, isStale: false };

function createRun(statuses = ["completed", "pending"]) {
  return {
    version: 1,
    queueSignature,
    scheduleSignature: scheduleSignature(scheduleDocument),
    createdAt: "2026-12-05T12:06:00.000Z",
    updatedAt: "2026-12-05T12:06:00.000Z",
    items: queueIds.map((videoId, index) => ({
      videoId,
      status: statuses[index],
      updatedAt: "2026-12-05T12:06:00.000Z",
    })),
    isStale: false,
  };
}

const connected = {
  status: "connected",
  message: "Connected.",
  studioTabDetected: true,
};

function derive(overrides = {}) {
  return derivePublisherPreflight({
    queueReady: true,
    queue,
    schedule,
    scheduleConfigDirty: false,
    publishingRun: createRun(),
    connection: connected,
    ...overrides,
  });
}

test("selects the first incomplete item and pairs it with its saved local schedule", () => {
  const result = derive();

  assert.equal(result.state, "ready");
  assert.equal(result.nextItem.position, 2);
  assert.equal(result.nextItem.videoName, "second.mp4");
  assert.equal(result.nextItem.scheduledAt, "2026-12-06T22:00:00.000Z");
  assert.equal(result.nextItem.progressStatus, "pending");
  assert.deepEqual(result.warnings, []);
});

test("blocks readiness if Playwright is disconnected or TikTok Studio is not detected", () => {
  const disconnected = derive({
    connection: { status: "disconnected", message: "", studioTabDetected: null },
  });
  assert.equal(disconnected.state, "blocked");
  assert.ok(disconnected.warnings.some((warning) => warning.includes("desconectada")));

  const studioMissing = derive({
    connection: { status: "connected", message: "", studioTabDetected: false },
  });
  assert.equal(studioMissing.state, "blocked");
  assert.ok(studioMissing.warnings.some((warning) => warning.includes("TikTok Studio")));
});

test("blocks an unavailable or modified file and withholds stale schedule times", () => {
  const missingMediaQueue = {
    ...queue,
    items: queue.items.map((item, index) => index === 1
      ? { ...item, media: { ...item.media, available: false } }
      : item),
  };
  const unavailable = derive({ queue: missingMediaQueue });
  assert.equal(unavailable.state, "blocked");
  assert.equal(unavailable.nextItem.fileStatus, "missing");
  assert.ok(unavailable.warnings.some((warning) => warning.includes("no está disponible")));

  const stale = derive({ scheduleConfigDirty: true, publishingRun: null });
  assert.equal(stale.state, "blocked");
  assert.equal(stale.nextItem.scheduledAt, null);
  assert.equal(stale.nextItem.timeZone, null);
});

test("requires manual review for an interrupted or errored first incomplete item", () => {
  for (const status of ["in-progress", "error"]) {
    const result = derive({ publishingRun: createRun([status, "pending"]) });
    assert.equal(result.state, "attention");
    assert.equal(result.nextItem.position, 1);
    assert.equal(result.nextItem.progressStatus, status);
    assert.ok(result.warnings.some((warning) => warning.includes("verifica manualmente") || warning.includes("error guardado")));
  }
});

test("does not guess the next item from stale progress and reports completion accurately", () => {
  const staleProgress = derive({
    publishingRun: { ...createRun(), isStale: true },
  });
  assert.equal(staleProgress.state, "blocked");
  assert.equal(staleProgress.nextItem, null);

  const completed = derive({ publishingRun: createRun(["completed", "completed"]) });
  assert.equal(completed.state, "completed");
  assert.equal(completed.nextItem, null);
});

test("labels an unprepared flow without starting any action", () => {
  const result = derive({ publishingRun: null });
  assert.equal(result.state, "attention");
  assert.equal(result.nextItem.progressStatus, "unprepared");
  assert.ok(result.warnings.some((warning) => warning.includes("no está preparado")));
});
