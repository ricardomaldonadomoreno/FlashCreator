import { spawn } from "node:child_process";
import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

function defaultDataDirectory(env = process.env, home = os.homedir()) {
  const root = env.LOCALAPPDATA || path.join(home, "AppData", "Local");
  return path.join(root, "FlashCreator", "agent");
}

function runPowerShell(script, input) {
  return new Promise((resolve, reject) => {
    const child = spawn("powershell.exe", ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", script], {
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"],
    });
    const stdout = [];
    const stderr = [];
    child.stdout.on("data", (chunk) => stdout.push(chunk));
    child.stderr.on("data", (chunk) => stderr.push(chunk));
    child.once("error", () => reject(new Error("No se pudo iniciar el almacén protegido de Windows.")));
    child.once("close", (code) => {
      if (code !== 0) {
        reject(new Error(stderr.join("").trim().slice(0, 300) || "Windows no pudo proteger la clave de IA."));
      } else {
        resolve(stdout.join("").trim());
      }
    });
    child.stdin.end(input, "utf8");
  });
}

const ENCRYPT_SCRIPT = [
  "$ErrorActionPreference = 'Stop'",
  "$plain = [Console]::In.ReadToEnd()",
  "if ([string]::IsNullOrWhiteSpace($plain)) { throw 'La clave está vacía.' }",
  "$secure = ConvertTo-SecureString -String $plain -AsPlainText -Force",
  "[Console]::Out.Write((ConvertFrom-SecureString -SecureString $secure))",
].join("; ");

const DECRYPT_SCRIPT = [
  "$ErrorActionPreference = 'Stop'",
  "$encrypted = [Console]::In.ReadToEnd()",
  "$secure = ConvertTo-SecureString -String $encrypted",
  "$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)",
  "try { [Console]::Out.Write([Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }",
].join("; ");

export class WindowsDpapiSecretStore {
  constructor({ directory = defaultDataDirectory(), platform = process.platform, powershell = runPowerShell } = {}) {
    this.directory = directory;
    this.platform = platform;
    this.powershell = powershell;
    this.secretPath = path.join(directory, "openrouter-key.dpapi");
  }

  async set(secret) {
    if (this.platform !== "win32") {
      const error = new Error("El almacén protegido de credenciales está habilitado primero para Windows.");
      error.code = "unsupported_platform";
      throw error;
    }
    const encrypted = await this.powershell(ENCRYPT_SCRIPT, secret);
    if (!encrypted || encrypted.length > 20_000) throw new Error("Windows devolvió un formato de clave protegida no válido.");
    await mkdir(this.directory, { recursive: true });
    const temporaryPath = `${this.secretPath}.${process.pid}.tmp`;
    await writeFile(temporaryPath, encrypted, { encoding: "utf8", mode: 0o600 });
    await rename(temporaryPath, this.secretPath);
  }

  async get() {
    if (this.platform !== "win32") {
      const error = new Error("El almacén protegido de credenciales está habilitado primero para Windows.");
      error.code = "unsupported_platform";
      throw error;
    }
    let encrypted;
    try {
      encrypted = await readFile(this.secretPath, "utf8");
    } catch (error) {
      if (error?.code === "ENOENT") return null;
      throw error;
    }
    return this.powershell(DECRYPT_SCRIPT, encrypted);
  }

  async delete() {
    try {
      await unlink(this.secretPath);
    } catch (error) {
      if (error?.code !== "ENOENT") throw error;
    }
  }
}

export class JsonSettingsStore {
  constructor({ directory = defaultDataDirectory() } = {}) {
    this.directory = directory;
    this.settingsPath = path.join(directory, "settings.json");
  }

  async read() {
    try {
      const value = JSON.parse(await readFile(this.settingsPath, "utf8"));
      if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("invalid settings");
      return {
        provider: value.provider === "openrouter" ? "openrouter" : null,
        model: typeof value.model === "string" ? value.model : "",
      };
    } catch (error) {
      if (error?.code === "ENOENT") return { provider: null, model: "" };
      const invalid = new Error("La configuración local del agente no se pudo leer.");
      invalid.code = "settings_invalid";
      throw invalid;
    }
  }

  async write(settings) {
    await mkdir(this.directory, { recursive: true });
    const contents = JSON.stringify({ provider: settings.provider, model: settings.model });
    const temporaryPath = `${this.settingsPath}.${process.pid}.tmp`;
    await writeFile(temporaryPath, contents, { encoding: "utf8", mode: 0o600 });
    await rename(temporaryPath, this.settingsPath);
  }
}

export function createMemorySecretStore(initial = null) {
  let secret = initial;
  return {
    async set(value) { secret = value; },
    async get() { return secret; },
    async delete() { secret = null; },
  };
}

export function getDefaultAgentDirectory(env, home) {
  return defaultDataDirectory(env, home);
}
