import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createConnection } from "@playwright/mcp";
import { hasTikTokStudioTabInList, type PublisherConnectionView } from "../shared/publisher-connection";
import { summarizePublisherStudioSnapshot, type PublisherStudioInspection } from "../shared/publisher-studio-inspection";

type McpServer = Awaited<ReturnType<typeof createConnection>>;
type StateListener = (state: PublisherConnectionView) => void;

const INITIAL_STATE: PublisherConnectionView = {
  status: "disconnected",
  message: "Extensión Playwright desconectada.",
  studioTabDetected: null,
};

function toolText(result: unknown): string {
  const content = result && typeof result === "object"
    ? (result as { content?: unknown }).content
    : undefined;
  return Array.isArray(content)
    ? content
      .filter((item): item is { type: "text"; text: string } => Boolean(item)
        && typeof item === "object"
        && (item as { type?: unknown }).type === "text"
        && typeof (item as { text?: unknown }).text === "string")
      .map((item) => item.text.trim())
      .filter(Boolean)
      .join("\n")
    : "";
}

function toolErrorMessage(result: unknown): string {
  const text = toolText(result).replace(/^### Error\s*/u, "").trim();
  return text || "Playwright no pudo confirmar la conexión con la extensión.";
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export class PublisherMcpConnection {
  private state: PublisherConnectionView = INITIAL_STATE;
  private readonly listeners = new Set<StateListener>();
  private server: McpServer | null = null;
  private client: Client | null = null;
  private connectionPromise: Promise<void> | null = null;
  private heartbeat: NodeJS.Timeout | null = null;
  private generation = 0;

  getState(): PublisherConnectionView {
    return { ...this.state };
  }

  subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    listener(this.getState());
    return () => this.listeners.delete(listener);
  }

  private setState(nextState: PublisherConnectionView): void {
    this.state = nextState;
    for (const listener of this.listeners) listener(this.getState());
  }

  async connect(): Promise<void> {
    if (this.connectionPromise) return this.connectionPromise;
    if (this.client && this.state.status === "connected") return;

    const generation = ++this.generation;
    this.setState({
      status: "connecting",
      message: "Esperando que apruebes manualmente una pestaña en Chrome o Edge…",
      studioTabDetected: null,
    });

    const operation = this.startConnection(generation);
    this.connectionPromise = operation;
    try {
      await operation;
    } finally {
      if (this.connectionPromise === operation) this.connectionPromise = null;
    }
  }

  private async startConnection(generation: number): Promise<void> {
    let server: McpServer | null = null;
    let client: Client | null = null;

    try {
      server = await createConnection({
        extension: true,
        capabilities: ["core", "core-tabs"],
        tabGroup: false,
        sessionName: "Flash Creator",
        webmcp: false,
      });
      if (generation !== this.generation) {
        await server.close();
        return;
      }

      const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
      client = new Client({ name: "flash-creator-desktop", version: "0.1.0" });
      await server.connect(serverTransport);
      await client.connect(clientTransport);

      const { tools } = await client.listTools();
      if (!tools.some((tool) => tool.name === "browser_tabs")) {
        throw new Error("La versión de Playwright MCP no expuso la consulta de pestañas necesaria.");
      }
      if (!tools.some((tool) => tool.name === "browser_snapshot")) {
        throw new Error("La versión de Playwright MCP no expuso la lectura de página necesaria.");
      }
      if (generation !== this.generation) {
        await client.close();
        await server.close();
        return;
      }

      this.server = server;
      this.client = client;
      void this.probeApprovedTabs(generation, client);
    } catch (error) {
      await client?.close().catch(() => undefined);
      await server?.close().catch(() => undefined);
      if (generation === this.generation) {
        this.setState({ status: "error", message: errorMessage(error), studioTabDetected: null });
      }
    }
  }

  private async probeApprovedTabs(generation: number, client: Client): Promise<void> {
    try {
      // The periodic connection probe only lists the tabs the user approved.
      const result = await client.callTool({
        name: "browser_tabs",
        arguments: { action: "list" },
      });
      if (result.isError) throw new Error(toolErrorMessage(result));
      if (generation !== this.generation || client !== this.client) return;

      const studioTabDetected = hasTikTokStudioTabInList(toolText(result));
      this.setState({
        status: "connected",
        studioTabDetected,
        message: studioTabDetected
          ? "La URL de una pestaña autorizada coincide con TikTok Studio."
          : "La extensión responde, pero TikTok Studio no aparece entre las pestañas autorizadas. Abre y autoriza esa pestaña.",
      });
      this.heartbeat = setTimeout(() => {
        void this.probeApprovedTabs(generation, client);
      }, 8000);
    } catch (error) {
      if (generation !== this.generation || client !== this.client) return;
      await this.releaseResources();
      this.setState({
        status: "error",
        message: errorMessage(error),
        studioTabDetected: null,
      });
    }
  }

  async inspectTikTokStudio(): Promise<PublisherStudioInspection> {
    const client = this.client;
    if (!client || this.state.status !== "connected") {
      throw new Error("Conecta primero la extensión Playwright.");
    }
    if (this.state.studioTabDetected !== true) {
      throw new Error("TikTok Studio no está detectado entre las pestañas autorizadas.");
    }

    const tabsResult = await client.callTool({
      name: "browser_tabs",
      arguments: { action: "list" },
    });
    if (tabsResult.isError) throw new Error(toolErrorMessage(tabsResult));
    if (!hasTikTokStudioTabInList(toolText(tabsResult))) {
      throw new Error("TikTok Studio ya no está entre las pestañas autorizadas; no se inspeccionó ninguna página.");
    }

    const snapshotResult = await client.callTool({
      name: "browser_snapshot",
      arguments: { depth: 4 },
    });
    if (snapshotResult.isError) throw new Error(toolErrorMessage(snapshotResult));
    const snapshot = toolText(snapshotResult);
    if (!snapshot) throw new Error("Playwright no devolvió una lectura accesible de la página.");

    return summarizePublisherStudioSnapshot(snapshot);
  }

  private async releaseResources(): Promise<void> {
    if (this.heartbeat) clearTimeout(this.heartbeat);
    this.heartbeat = null;

    const client = this.client;
    const server = this.server;
    this.client = null;
    this.server = null;
    await Promise.allSettled([
      client?.close(),
      server?.close(),
    ]);
  }

  async disconnect(): Promise<void> {
    this.generation += 1;
    this.connectionPromise = null;
    await this.releaseResources();
    this.setState({ ...INITIAL_STATE });
  }

  async dispose(): Promise<void> {
    this.generation += 1;
    this.connectionPromise = null;
    await this.releaseResources();
  }
}
