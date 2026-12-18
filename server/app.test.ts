import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer, type Server } from "node:http";
import { createApp } from "./app";

let server: Server;
let baseUrl = "";
let previousUrl: string | undefined;
let previousServiceKey: string | undefined;

beforeAll(async () => {
  previousUrl = process.env.SUPABASE_URL;
  previousServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.SUPABASE_URL = "";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "";
  server = createServer(createApp());
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Test HTTP server failed to start");
  baseUrl = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  if (previousUrl === undefined) delete process.env.SUPABASE_URL;
  else process.env.SUPABASE_URL = previousUrl;
  if (previousServiceKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  else process.env.SUPABASE_SERVICE_ROLE_KEY = previousServiceKey;
});

describe("WA Assist Express routes", () => {
  it("reports health without requiring a user session", async () => {
    const response = await fetch(`${baseUrl}/api/health`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
  });

  it("fails closed when private settings need Supabase server credentials", async () => {
    const response = await fetch(`${baseUrl}/api/settings`);
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "Supabase todavía no está configurado en el servidor." });
  });

  it("does not verify a Meta webhook without persisted verification credentials", async () => {
    const response = await fetch(`${baseUrl}/api/webhooks/meta?hub.mode=subscribe&hub.verify_token=guess&hub.challenge=challenge`);
    expect(response.status).toBe(403);
  });
});
