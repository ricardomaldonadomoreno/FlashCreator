import test from "node:test";
import assert from "node:assert/strict";
import { PassThrough } from "node:stream";
import { createHostController } from "../src/host-controller.mjs";
import { listOpenRouterModels, testOpenRouterConnection } from "../src/openrouter-provider.mjs";
import { readNativeMessages, writeNativeMessage } from "../src/protocol.mjs";
import { createMemorySecretStore } from "../src/local-settings.mjs";

function decodeFrame(frame) {
  const length = frame.readUInt32LE(0);
  return JSON.parse(frame.subarray(4, 4 + length).toString("utf8"));
}

function frame(message) {
  const payload = Buffer.from(JSON.stringify(message));
  const result = Buffer.alloc(4 + payload.length);
  result.writeUInt32LE(payload.length, 0);
  payload.copy(result, 4);
  return result;
}

test("Native Messaging accepts fragmented frames and preserves message order", async () => {
  const input = new PassThrough();
  const messages = [];
  const finished = readNativeMessages(input, async (message) => messages.push(message));
  const bytes = Buffer.concat([frame({ type: "one" }), frame({ type: "two" })]);
  input.write(bytes.subarray(0, 3));
  input.write(bytes.subarray(3, 17));
  input.end(bytes.subarray(17));
  await finished;
  assert.deepEqual(messages, [{ type: "one" }, { type: "two" }]);
});

test("Native Messaging writes a little-endian length-prefixed JSON response", async () => {
  const output = new PassThrough();
  const chunks = [];
  output.on("data", (chunk) => chunks.push(chunk));
  await writeNativeMessage(output, { id: "req_1", ok: true });
  assert.deepEqual(decodeFrame(Buffer.concat(chunks)), { id: "req_1", ok: true });
});

test("OpenRouter connection test uses Bearer auth and a bounded non-streaming request", async () => {
  let captured;
  const result = await testOpenRouterConnection({ apiKey: "test-key", model: "provider/test-model" }, {
    fetchImpl: async (url, options) => {
      captured = { url, options };
      return new Response(JSON.stringify({ model: "provider/test-model", choices: [{ message: { content: "OK" } }] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    },
  });
  assert.equal(captured.url, "https://openrouter.ai/api/v1/chat/completions");
  assert.equal(captured.options.headers.Authorization, "Bearer test-key");
  const body = JSON.parse(captured.options.body);
  assert.equal(body.stream, false);
  assert.equal(body.max_tokens, 4);
  assert.equal(result.ok, true);
});

test("OpenRouter errors never echo the submitted API key", async () => {
  await assert.rejects(
    testOpenRouterConnection({ apiKey: "secret-key", model: "x" }, {
      fetchImpl: async () => new Response(JSON.stringify({ error: { message: "Invalid key secret-key" } }), { status: 401 }),
    }),
    (error) => error.code === "invalid_key" && !error.message.includes("secret-key"),
  );
});

test("OpenRouter model listing returns bounded chat model metadata only", async () => {
  let captured;
  const models = await listOpenRouterModels("test-key", {
    fetchImpl: async (url, options) => {
      captured = { url, options };
      return new Response(JSON.stringify({ data: [
        { id: "text/model", name: "Text model", endpoints: ["/api/v1/chat/completions"], architecture: { input_modalities: ["text"] }, secret: "discard" },
        { id: "vision/model", name: "Vision model", endpoints: ["/api/v1/chat/completions"], architecture: { input_modalities: ["text", "image"] } },
        { id: "other/model", name: "Other", endpoints: ["/api/v1/embeddings"] },
      ] }), { status: 200 });
    },
  });
  assert.equal(captured.url, "https://openrouter.ai/api/v1/models?limit=500");
  assert.equal(captured.options.headers.Authorization, "Bearer test-key");
  assert.deepEqual(models, [
    { id: "text/model", name: "Text model", vision: false },
    { id: "vision/model", name: "Vision model", vision: true },
  ]);
});

test("host controller keeps secrets separate and supports status, models, update, test and clear", async () => {
  const secretStore = createMemorySecretStore();
  let settings = { provider: null, model: "" };
  let modelListCalls = 0;
  const settingsStore = {
    async read() { return { ...settings }; },
    async write(next) { settings = { ...next }; },
  };
  const controller = createHostController({
    secretStore,
    settingsStore,
    listModels: async (apiKey) => {
      modelListCalls += 1;
      return [{ id: "provider/test-model", name: "Test", vision: Boolean(apiKey) }];
    },
    testConnection: async ({ apiKey, model }) => ({ ok: true, provider: "openrouter", model, latencyMs: apiKey ? 8 : 0 }),
  });

  const saved = await controller({ id: "save_1", type: "ai.save", provider: "openrouter", apiKey: "secret", model: "" });
  assert.equal(saved.ok, true);
  assert.equal(saved.configured, false);
  assert.deepEqual(settings, { provider: "openrouter", model: "" });
  assert.equal(await secretStore.get(), "secret");

  const status = await controller({ id: "status_1", type: "ai.status" });
  assert.equal(status.hasApiKey, true);
  assert.equal(status.configured, false);
  assert.equal(status.apiKey, undefined);

  const catalog = await controller({ id: "models_1", type: "ai.models" });
  assert.equal(catalog.ok, true);
  assert.equal(modelListCalls, 1);

  const updated = await controller({ id: "update_1", type: "ai.update", provider: "openrouter", model: "provider/test-model" });
  assert.equal(updated.ok, true);
  assert.deepEqual(settings, { provider: "openrouter", model: "provider/test-model" });
  assert.equal(await secretStore.get(), "secret");

  const tested = await controller({ id: "test_1", type: "ai.test" });
  assert.equal(tested.ok, true);

  const cleared = await controller({ id: "clear_1", type: "ai.clear" });
  assert.equal(cleared.ok, true);
  assert.equal(await secretStore.get(), null);
  assert.deepEqual(settings, { provider: null, model: "" });
});
