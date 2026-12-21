import express from "express";
import { registerApiRoutes } from "./api.js";

export function createApp(app: any = express()) {
  app.disable("x-powered-by");
  app.post("/api/webhooks/meta", express.raw({ type: "application/json", limit: "4mb" }));
  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ extended: false, limit: "1mb" }));
  registerApiRoutes(app);
  return app;
}
