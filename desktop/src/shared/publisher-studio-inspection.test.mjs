import assert from "node:assert/strict";
import test from "node:test";
import { summarizePublisherStudioSnapshot } from "./publisher-studio-inspection.ts";

const inspectedAt = "2026-12-05T20:00:00.000Z";

test("summarizes interactive controls and detects an upload label without returning page text", () => {
  const snapshot = [
    '- heading "TikTok Studio"',
    '- button "Subir video"',
    '- link "Analytics"',
    '- button "Cuenta Ricardo"',
    '- generic: "private account detail"',
  ].join("\n");

  const result = summarizePublisherStudioSnapshot(snapshot, inspectedAt);

  assert.deepEqual(result, {
    inspectedAt,
    interactiveControlCount: 3,
    uploadControlDetected: true,
  });
  assert.equal(JSON.stringify(result).includes("Ricardo"), false);
  assert.equal(JSON.stringify(result).includes("private account detail"), false);
});

test("reports an accessible page even if no upload-related control is present", () => {
  const result = summarizePublisherStudioSnapshot('- button "Analytics"\n- link "Help"', inspectedAt);

  assert.equal(result.interactiveControlCount, 2);
  assert.equal(result.uploadControlDetected, false);
});
