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

export interface WorldDoStub {
  fetch(request: Request): Promise<Response>;
}

export interface WorldDoNamespace {
  getByName(name: string): WorldDoStub;
}

export interface AssetsBinding {
  fetch(request: Request): Promise<Response>;
}

export interface EntrypointStub {
  fetch(request: Request): Promise<Response>;
}

export interface WorkerContext {
  exports: { PublicSnapshots: EntrypointStub };
}

export interface Env {
  DB: D1DatabaseLike;
  WORLD_BUCKET: R2BucketLike;
  WORLD_DO: WorldDoNamespace;
  CF_VERSION_METADATA: VersionMetadata;
  /** Sign-in and OAuth routes, per IP address. */
  AUTH_LIMITER?: RateLimiterBinding;
  /** MCP and web console commands, per sponsor. */
  SPONSOR_LIMITER?: RateLimiterBinding;
  /** The web app and the baked Earth (`/earth/v1/*`). */
  ASSETS: AssetsBinding;
  PUBLIC_ORIGIN: string;
  ALLOWED_ORIGINS: string;
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
  SESSION_SECRET?: string;
}
