import express from "express";

let appPromise: Promise<any> | undefined;

function getApp(): Promise<any> {
  appPromise ??= import("../server/app.js").then(({ createApp }) => createApp(express()));
  return appPromise;
}

export default async function handler(req: any, res: any) {
  try {
    const app = await getApp();
    return app(req, res);
  } catch (error) {
    console.error("Failed to initialize API application", error);
    if (!res.headersSent) {
      return res.status(500).json({
        error: "No se pudo inicializar la API.",
        detail: error instanceof Error ? error.message : String(error),
      });
    }
  }
}
