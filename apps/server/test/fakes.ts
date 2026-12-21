/** In-memory fakes for D1, DO SQLite, R2, Queue, Workers AI, and Hibernatable WebSockets using Node's built-in `node:sqlite`. */

import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type {
  AiRunOptions,
  D1DatabaseLike,
  D1Statement,
  DoStateLike,
  DoStorageLike,
  Env,
  HibernatableWebSocketLike,
  JsonRecord,
  QueueBinding,
  R2BucketLike,
  R2ObjectBodyLike,
  R2PutOptions,
  SectorDoNamespace,
  WakeQueuePayload,
  WorkersAiBinding,
} from "../src/cf-types.ts";

function toSqlParams(values: unknown[]): SQLInputValue[] {
  return values.map((v) => {
    if (v === null || typeof v === "string" || typeof v === "number" || typeof v === "bigint") {
      return v;
    }
    if (v instanceof Uint8Array) {
      return v;
    }
    return v === undefined ? null : String(v);
  });
}

export class FakeD1Database implements D1DatabaseLike {
  readonly db = new DatabaseSync(":memory:");

  execSchema(sql: string): void {
    this.db.exec(sql);
  }

  prepare(sql: string): D1Statement {
    return this.makeStatement(sql, []);
  }

  async batch(statements: D1Statement[]): Promise<unknown[]> {
    const out: unknown[] = [];
    for (const stmt of statements) {
      out.push(await stmt.run());
    }
    return out;
  }

  private makeStatement(sql: string, bindings: unknown[]): D1Statement {
    const db = this.db;
    return {
      bind: (...values) => this.makeStatement(sql, values),
      first: async (): Promise<JsonRecord | null> => {
        const row = db.prepare(sql).get(...toSqlParams(bindings));
        return row ? { ...row } : null;
      },
      all: async (): Promise<{ results: JsonRecord[] }> => {
        const rows = db.prepare(sql).all(...toSqlParams(bindings));
        return { results: rows.map((r) => ({ ...r })) };
      },
      run: async () => {
        const info = db.prepare(sql).run(...toSqlParams(bindings));
        return { success: true, meta: { changes: Number(info.changes) } };
      },
    };
  }
}

export class FakeR2Bucket implements R2BucketLike {
  readonly objects = new Map<string, { value: string; options?: R2PutOptions }>();

  async get(key: string): Promise<R2ObjectBodyLike | null> {
    const found = this.objects.get(key);
    if (!found) {
      return null;
    }
    return {
      key,
      httpMetadata: found.options?.httpMetadata,
      text: async () => found.value,
    };
  }

  async put(key: string, value: string, options?: R2PutOptions): Promise<void> {
    this.objects.set(key, { value, options });
  }
}

export class FakeHibernatableWebSocket implements HibernatableWebSocketLike {
  readonly sent: string[] = [];
  closed = false;
  private serialized = "";

  send(data: string): void {
    this.sent.push(data);
  }

  close(): void {
    this.closed = true;
  }

  serializeAttachment(attachment: unknown): void {
    this.serialized = JSON.stringify(attachment);
  }

  deserializeAttachment(): unknown {
    return this.serialized ? JSON.parse(this.serialized) : null;
  }
}

export class FakeDoState implements DoStateLike {
  readonly db = new DatabaseSync(":memory:");
  readonly sockets: { ws: HibernatableWebSocketLike; tags: string[] }[] = [];
  alarmMs: number | null = null;
  transactionCount = 0;

  readonly storage: DoStorageLike = {
    sql: {
      exec: (query: string, ...bindings: unknown[]) => {
        const trimmed = query.trim().toUpperCase();
        const isQuery = trimmed.startsWith("SELECT") || trimmed.includes("RETURNING");
        if (isQuery) {
          const rows = this.db.prepare(query).all(...toSqlParams(bindings));
          return { toArray: () => rows.map((r) => ({ ...r })) };
        }
        this.db.prepare(query).run(...toSqlParams(bindings));
        return { toArray: () => [] };
      },
    },
    transactionSync: <T>(fn: () => T): T => {
      this.transactionCount += 1;
      this.db.exec("BEGIN");
      try {
        const result = fn();
        this.db.exec("COMMIT");
        return result;
      } catch (err) {
        this.db.exec("ROLLBACK");
        throw err;
      }
    },
    getAlarm: async () => this.alarmMs,
    setAlarm: async (scheduledTime: number) => {
      this.alarmMs = scheduledTime;
    },
    deleteAlarm: async () => {
      this.alarmMs = null;
    },
  };

  async blockConcurrencyWhile<T>(fn: () => Promise<T>): Promise<T> {
    return fn();
  }

  acceptWebSocket(ws: HibernatableWebSocketLike, tags: string[] = []): void {
    this.sockets.push({ ws, tags });
  }

  getWebSockets(tag?: string): HibernatableWebSocketLike[] {
    if (!tag) {
      return this.sockets.map((s) => s.ws);
    }
    return this.sockets.filter((s) => s.tags.includes(tag)).map((s) => s.ws);
  }
}

function makeFakeAi(aiCalls: { model: string; input: JsonRecord; options?: AiRunOptions }[]): WorkersAiBinding {
  return {
    async run(model, input, options) {
      aiCalls.push({ model, input, options });
      return {
        reasoning_content: "Battery nominal.",
        tool_calls: [{ id: "tc_1", name: "survey", arguments: { radius: 1 } }],
        usage: { prompt_tokens: 120, completion_tokens: 30 },
      };
    },
  };
}

export function createFakeEnv(overrides?: Partial<Env>): {
  env: Env;
  d1: FakeD1Database;
  r2: FakeR2Bucket;
  sentQueue: WakeQueuePayload[];
  aiCalls: { model: string; input: JsonRecord; options?: AiRunOptions }[];
} {
  const d1 = new FakeD1Database();
  const r2 = new FakeR2Bucket();
  const sentQueue: WakeQueuePayload[] = [];
  const aiCalls: { model: string; input: JsonRecord; options?: AiRunOptions }[] = [];
  const queue: QueueBinding<WakeQueuePayload> = { async send(message) { sentQueue.push(message); } };
  const doNs: SectorDoNamespace = {
    getByName: () => ({ fetch: async () => new Response(JSON.stringify({ ok: true }), { status: 200 }) }),
  };
  const env: Env = {
    DB: d1,
    WORLD_BUCKET: r2,
    WAKE_QUEUE: queue,
    AI: makeFakeAi(aiCalls),
    SECTOR_DO: doNs,
    CF_VERSION_METADATA: { id: "v-test-001" },
    PUBLIC_ORIGIN: "https://revirra.org",
    ALLOWED_ORIGINS: "https://revirra.org,http://localhost:5173",
    AI_GATEWAY_ID: "revirra-test",
    DEFAULT_SECTOR_ID: "s01-sf-bay",
    ...overrides,
  };
  return { env, d1, r2, sentQueue, aiCalls };
}
