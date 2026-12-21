/** Environment-driven configuration. Secrets stay in env vars; nothing is read from disk. */

export interface LlmConfig {
  baseUrl: string;
  model: string;
  apiKey: string | undefined;
  maxTokens: number;
  requestTimeoutMs: number;
}

export interface LinkConfig {
  url: string;
  token: string;
  unitId: string;
  llm: LlmConfig;
}

export type ConfigResult = { ok: true; value: LinkConfig } | { ok: false; errors: string[] };

export type Env = Readonly<Record<string, string | undefined>>;

export const DEFAULT_LLM_BASE_URL = "http://localhost:11434/v1";
export const DEFAULT_MAX_TOKENS = 1024;
export const DEFAULT_REQUEST_TIMEOUT_MS = 60_000;

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export const USAGE = `revirra-link: connect your own model to a Revirra unit.

Environment:
  REVIRRA_LINK_URL         wss://<gateway host> (ws:// only for localhost)
  REVIRRA_LINK_TOKEN       rvr_live_... bearer token
  REVIRRA_UNIT_ID          unit to operate
  REVIRRA_LLM_MODEL        model name sent to your endpoint
  REVIRRA_LLM_BASE_URL     OpenAI-compatible base URL (default ${DEFAULT_LLM_BASE_URL})
  REVIRRA_LLM_API_KEY      optional bearer key for that endpoint
  REVIRRA_LLM_MAX_TOKENS   completion cap per wake (default ${DEFAULT_MAX_TOKENS})
`;

function required(env: Env, key: string, errors: string[]): string {
  const value = env[key]?.trim();
  if (!value) {
    errors.push(`${key} is required`);
    return "";
  }
  return value;
}

function checkGatewayUrl(url: string, errors: string[]): void {
  if (!url) {
    return;
  }
  try {
    const parsed = new URL(url);
    const secure = parsed.protocol === "wss:";
    const plainLoopback = parsed.protocol === "ws:" && LOOPBACK_HOSTS.has(parsed.hostname);
    if (!secure && !plainLoopback) {
      errors.push("REVIRRA_LINK_URL must be wss:// (ws:// is allowed only for localhost)");
    }
  } catch {
    errors.push("REVIRRA_LINK_URL is not a valid URL");
  }
}

function readPositiveInt(env: Env, key: string, fallback: number, errors: string[]): number {
  const raw = env[key]?.trim();
  if (!raw) {
    return fallback;
  }
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    errors.push(`${key} must be a positive integer`);
    return fallback;
  }
  return value;
}

export function loadConfig(env: Env): ConfigResult {
  const errors: string[] = [];
  const url = required(env, "REVIRRA_LINK_URL", errors);
  const token = required(env, "REVIRRA_LINK_TOKEN", errors);
  const unitId = required(env, "REVIRRA_UNIT_ID", errors);
  const model = required(env, "REVIRRA_LLM_MODEL", errors);
  checkGatewayUrl(url, errors);
  if (token && !token.startsWith("rvr_")) {
    errors.push("REVIRRA_LINK_TOKEN must start with rvr_");
  }
  const maxTokens = readPositiveInt(env, "REVIRRA_LLM_MAX_TOKENS", DEFAULT_MAX_TOKENS, errors);
  if (errors.length > 0) {
    return { ok: false, errors };
  }
  const llm: LlmConfig = {
    baseUrl: env["REVIRRA_LLM_BASE_URL"]?.trim() || DEFAULT_LLM_BASE_URL,
    model,
    apiKey: env["REVIRRA_LLM_API_KEY"]?.trim() || undefined,
    maxTokens,
    requestTimeoutMs: DEFAULT_REQUEST_TIMEOUT_MS,
  };
  return { ok: true, value: { url, token, unitId, llm } };
}
