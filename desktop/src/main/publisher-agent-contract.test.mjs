import assert from "node:assert/strict";
import test from "node:test";
import {
  createPublisherAgentReadOnlyContext,
  PUBLISHER_AGENT_INSTRUCTIONS,
  PUBLISHER_AGENT_POLICY,
} from "./publisher-agent-contract.ts";

const queue = {
  version: 1,
  updatedAt: "2026-12-05T12:00:00.000Z",
  items: [
    {
      videoId: "private-video-id",
      addedAt: "2026-12-05T11:00:00.000Z",
      media: {
        id: "private-media-id",
        path: "/private/user/videos/first.mp4",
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
      videoId: "missing-video-id",
      addedAt: "2026-12-05T11:01:00.000Z",
      media: null,
    },
  ],
};

const schedule = {
  version: 1,
  settings: {
    startDate: "2026-12-06",
    startTime: "09:00",
    intervalHours: 8,
    intervalMinutes: 0,
    timeZone: "America/Bogota",
  },
  preview: [{ videoId: "private-video-id", scheduledAt: "2026-12-06T14:00:00.000Z" }],
  queueSignature: '["private-video-id","missing-video-id"]',
  calculatedAt: "2026-12-05T12:05:00.000Z",
  isStale: false,
};

const connection = {
  status: "connected",
  message: "Sensitive diagnostic details and another-tab URL must not be shared.",
  studioTabDetected: true,
};

test("builds a read-only snapshot with queue order, file state, schedule, and connection", () => {
  const context = createPublisherAgentReadOnlyContext({
    queue,
    schedule,
    connection,
    capturedAt: "2026-12-05T12:10:00.000Z",
  });

  assert.deepEqual(context.queue.items, [
    {
      position: 1,
      videoName: "first.mp4",
      fileStatus: "available",
      scheduledAt: "2026-12-06T14:00:00.000Z",
    },
    {
      position: 2,
      videoName: null,
      fileStatus: "missing",
      scheduledAt: null,
    },
  ]);
  assert.deepEqual(context.connection, { status: "connected", studioTabDetected: true });
  assert.equal(context.schedule.status, "ready");
  assert.equal(context.schedule.timeZone, "America/Bogota");
  assert.equal(context.capturedAt, "2026-12-05T12:10:00.000Z");
});

test("does not expose internal IDs, filesystem paths, or connection diagnostics", () => {
  const serialized = JSON.stringify(createPublisherAgentReadOnlyContext({ queue, schedule, connection }));

  for (const privateValue of [
    "private-video-id",
    "private-media-id",
    "/private/user/videos/first.mp4",
    "Sensitive diagnostic details",
  ]) {
    assert.equal(serialized.includes(privateValue), false, privateValue);
  }
});

test("marks stale or missing schedules and withholds their planned times", () => {
  const staleContext = createPublisherAgentReadOnlyContext({
    queue,
    schedule: { ...schedule, isStale: true },
    connection,
  });
  assert.equal(staleContext.schedule.status, "stale");
  assert.equal(staleContext.schedule.timeZone, null);
  assert.equal(staleContext.queue.items[0].scheduledAt, null);

  const missingContext = createPublisherAgentReadOnlyContext({ queue, schedule: null, connection });
  assert.equal(missingContext.schedule.status, "missing");
  assert.equal(missingContext.queue.items[0].scheduledAt, null);
});

test("keeps browser tools empty and explicitly forbids browser actions in its instructions", () => {
  assert.deepEqual(PUBLISHER_AGENT_POLICY.browserTools, []);
  assert.equal(PUBLISHER_AGENT_POLICY.access, "read-only");
  assert.match(PUBLISHER_AGENT_INSTRUCTIONS, /No interactúes con el navegador/u);
  assert.match(PUBLISHER_AGENT_INSTRUCTIONS, /cargas ni publicaciones/u);
});
