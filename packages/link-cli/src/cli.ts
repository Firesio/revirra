import process from "node:process";
import { setTimeout as delay } from "node:timers/promises";
import { LinkFatalError, runLink } from "./client.ts";
import { USAGE, loadConfig, type Env } from "./config.ts";
import { OpenAiCompatProvider } from "./llm.ts";
import { nodeSocketFactory } from "./node-socket.ts";

export interface CliIo {
  env: Env;
  argv: readonly string[];
  stderr(text: string): void;
  signal: AbortSignal;
}

async function sleep(ms: number, signal: AbortSignal): Promise<void> {
  try {
    await delay(ms, undefined, { signal });
  } catch {
    // aborted: the caller's loop observes `signal.aborted` and exits
  }
}

/** Returns a process exit code. Logs go to stderr and never contain prompts or tokens. */
export async function main(io: CliIo): Promise<number> {
  if (io.argv.includes("--help") || io.argv.includes("-h")) {
    io.stderr(USAGE);
    return 0;
  }
  const config = loadConfig(io.env);
  if (!config.ok) {
    io.stderr(`${config.errors.join("\n")}\n\n${USAGE}`);
    return 2;
  }
  const { url, token, unitId, llm } = config.value;
  const provider = new OpenAiCompatProvider({
    baseUrl: llm.baseUrl,
    model: llm.model,
    requestTimeoutMs: llm.requestTimeoutMs,
    fetchImpl: (target, init) => fetch(target, init),
    ...(llm.apiKey ? { apiKey: llm.apiKey } : {}),
  });
  const deps = {
    socketFactory: nodeSocketFactory,
    provider,
    sleep,
    random: () => Math.random(),
    log: (line: string) => io.stderr(`[link] ${line}\n`),
    maxTokens: llm.maxTokens,
  };
  try {
    await runLink({ url, token, unitId }, deps, io.signal);
    return 0;
  } catch (error) {
    if (error instanceof LinkFatalError) {
      io.stderr(`[link] ${error.message}\n`);
      return 1;
    }
    throw error;
  }
}

export function processIo(): CliIo {
  const controller = new AbortController();
  process.once("SIGINT", () => controller.abort());
  process.once("SIGTERM", () => controller.abort());
  return {
    env: process.env,
    argv: process.argv.slice(2),
    stderr: (text) => void process.stderr.write(text),
    signal: controller.signal,
  };
}
