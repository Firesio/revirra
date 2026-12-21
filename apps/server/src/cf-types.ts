/** Minimal Cloudflare Workers runtime interfaces (zero external @cloudflare/workers-types dependency). */

export type JsonRecord = Record<string, unknown>;

export interface VersionMetadata {
  id: string;
  tag?: string;
  timestamp?: string;
}

export interface RateLimiterBinding {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface D1Statement {
  bind(...values: unknown[]): D1Statement;
  first(columnName?: string): Promise<JsonRecord | null>;
  all(): Promise<{ results: JsonRecord[] }>;
  run(): Promise<{ success: boolean; meta?: { changes?: number } }>;
}

export interface D1DatabaseLike {
  prepare(sql: string): D1Statement;
  batch(statements: D1Statement[]): Promise<unknown[]>;
}

export interface R2ObjectBodyLike {
  key: string;
  etag?: string;
  httpMetadata?: { contentType?: string; cacheControl?: string };
  text(): Promise<string>;
}

export interface R2PutOptions {
  httpMetadata?: { contentType?: string; cacheControl?: string };
}

export interface R2BucketLike {
  get(key: string): Promise<R2ObjectBodyLike | null>;
  put(key: string, value: string, options?: R2PutOptions): Promise<void>;
}

export interface QueueBinding<T = unknown> {
  send(message: T, options?: { delaySeconds?: number }): Promise<void>;
}

export interface QueueMessage<T = unknown> {
  id: string;
  body: T;
  attempts: number;
  ack(): void;
  retry(options?: { delaySeconds?: number }): void;
}

export interface QueueBatch<T = unknown> {
  queue: string;
  messages: readonly QueueMessage<T>[];
}

export interface AiRunOptions {
  gateway?: {
    id: string;
    collectLog: false;
    requestTimeoutMs?: number;
    retries?: { maxAttempts: number };
    metadata?: Record<string, string>;
  };
}

export interface WorkersAiBinding {
  run(model: string, input: JsonRecord, options?: AiRunOptions): Promise<unknown>;
}

export interface SqlCursorLike {
  toArray(): JsonRecord[];
}

export interface DoSqlStorageLike {
  exec(query: string, ...bindings: unknown[]): SqlCursorLike;
}

export interface DoStorageLike {
  sql: DoSqlStorageLike;
  transactionSync<T>(fn: () => T): T;
  getAlarm(): Promise<number | null>;
  setAlarm(scheduledTime: number): Promise<void>;
  deleteAlarm(): Promise<void>;
}

export interface HibernatableWebSocketLike {
  send(data: string): void;
  close(code?: number, reason?: string): void;
  serializeAttachment(attachment: unknown): void;
  deserializeAttachment(): unknown;
}

export interface DoStateLike {
  storage: DoStorageLike;
  blockConcurrencyWhile<T>(fn: () => Promise<T>): Promise<T>;
  acceptWebSocket(ws: HibernatableWebSocketLike, tags?: string[]): void;
  getWebSockets(tag?: string): HibernatableWebSocketLike[];
}

export interface SectorDoStub {
  fetch(request: Request): Promise<Response>;
}

export interface SectorDoNamespace {
  getByName(name: string): SectorDoStub;
}

export interface AssetsBinding {
  fetch(request: Request): Promise<Response>;
}

export interface Env {
  DB: D1DatabaseLike;
  WORLD_BUCKET: R2BucketLike;
  WAKE_QUEUE: QueueBinding<WakeQueuePayload>;
  AI: WorkersAiBinding;
  SECTOR_DO: SectorDoNamespace;
  CF_VERSION_METADATA: VersionMetadata;
  AUTH_LIMITER?: RateLimiterBinding;
  ASSETS?: AssetsBinding;
  PUBLIC_ORIGIN: string;
  ALLOWED_ORIGINS: string;
  AI_GATEWAY_ID: string;
  DEFAULT_SECTOR_ID: string;
  TURNSTILE_SECRET?: string;
}

export interface WakeQueuePayload {
  sector_id: string;
  unit_id: string;
  wake_nonce: string;
  model: string;
  system_prompt: string;
  telemetry: string;
  rf_inbox: string[];
  tools: { name: string; description: string; parameters: JsonRecord }[];
  max_tokens: number;
  estimated_tokens: number;
}
