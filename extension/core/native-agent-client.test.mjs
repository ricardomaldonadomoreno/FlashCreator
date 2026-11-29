import test from "node:test";
import assert from "node:assert/strict";
import { requestNativeAgent } from "./native-agent-client.mjs";

function event() {
  const listeners = new Set();
  return {
    addListener(listener) { listeners.add(listener); },
    removeListener(listener) { listeners.delete(listener); },
    emit(value) { for (const listener of [...listeners]) listener(value); },
  };
}

test("Native Messaging client correlates response and passes only the requested local operation", async () => {
  const previousChrome = globalThis.chrome;
  let posted;
  let disconnected = false;
  const port = {
    onMessage: event(),
    onDisconnect: event(),
    postMessage(message) {
      posted = message;
      queueMicrotask(() => this.onMessage.emit({ id: message.id, ok: true, configured: false }));
    },
    disconnect() { disconnected = true; },
  };
  globalThis.chrome = { runtime: { connectNative: (name) => {
    assert.equal(name, "com.flashcreator.agent");
    return port;
  } } };

  try {
    const response = await requestNativeAgent("ai.status");
    assert.equal(response.configured, false);
    assert.equal(posted.type, "ai.status");
    assert.equal(posted.apiKey, undefined);
    assert.equal(disconnected, true);
  } finally {
    if (previousChrome === undefined) delete globalThis.chrome;
    else globalThis.chrome = previousChrome;
  }
});
