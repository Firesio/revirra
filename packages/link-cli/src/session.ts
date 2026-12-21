/**
 * Frame-level session state for one unit: holds the WELCOME context, serialises wakes,
 * dedupes by `wake_nonce`, and never executes anything on the host.
 */

import type { LLMProviderPort } from "./llm.ts";
import { resolveSystemPrompt } from "./prompt.ts";
import {
  PROTOCOL_VERSION,
  parseServerMessage,
  type ClientMessage,
  type ToolSchema,
  type TurnSubmit,
  type WakePacket,
  type WelcomeMessage,
} from "./protocol.ts";
import { runTurn } from "./turn.ts";

export const COMPLETED_CACHE_SIZE = 32;

/** Tool names that would hand the model a host shell, filesystem or network. Never forwarded. */
const HOST_TOOL_NAME = /^(shell|bash|sh|zsh|exec|execute|terminal|run_command|command_line|file|fs|read_file|write_file|edit_file|list_dir|curl|fetch|http|browser|computer)(_|$)/i;

export interface SessionDeps {
  provider: LLMProviderPort;
  /** Returns false when no socket is open; the cached result is kept for a re-delivered wake. */
  send(message: ClientMessage): boolean;
  /** Receives ids and outcomes only, never prompts, telemetry or tokens. */
  log(line: string): void;
  maxTokens: number;
}

export function isHostTool(tool: ToolSchema): boolean {
  return HOST_TOOL_NAME.test(tool.name);
}

export class LinkSession {
  private readonly deps: SessionDeps;
  private welcome: WelcomeMessage | undefined;
  private readonly completed = new Map<string, TurnSubmit>();
  private readonly pending = new Set<string>();
  private tail: Promise<void> = Promise.resolve();

  constructor(deps: SessionDeps) {
    this.deps = deps;
  }

  /** Feeds one raw frame; resolves once any model call it triggered has finished. */
  handleFrame(raw: string): Promise<void> {
    const parsed = parseServerMessage(raw);
    if (!parsed.ok) {
      this.deps.log(`ignored frame: ${parsed.error}`);
      return this.tail;
    }
    const message = parsed.value;
    if (message.type === "WELCOME") {
      this.acceptWelcome(message);
    } else if (message.type === "ERROR") {
      this.deps.log(`server error ${message.code}: ${message.message}`);
    } else {
      this.enqueueWake(message);
    }
    return this.tail;
  }

  private acceptWelcome(welcome: WelcomeMessage): void {
    if (welcome.protocol_version !== PROTOCOL_VERSION) {
      this.deps.log(`unsupported protocol version ${welcome.protocol_version}; update @revirra/link`);
      this.welcome = undefined;
      return;
    }
    const tools = welcome.tools.filter((tool) => !isHostTool(tool));
    if (tools.length !== welcome.tools.length) {
      this.deps.log("dropped host-level tool schemas offered by server");
    }
    this.welcome = {
      ...welcome,
      system_prompt: resolveSystemPrompt(welcome.system_prompt),
      tools,
    };
    this.deps.log(`linked unit ${welcome.unit_id} with ${tools.length} tools`);
  }

  private enqueueWake(wake: WakePacket): void {
    const cached = this.completed.get(wake.wake_nonce);
    if (cached) {
      this.deps.send(cached);
      this.deps.log(`wake ${wake.wake_nonce}: duplicate, resent cached submit`);
      return;
    }
    if (this.pending.has(wake.wake_nonce)) {
      this.deps.log(`wake ${wake.wake_nonce}: duplicate while in flight, ignored`);
      return;
    }
    this.pending.add(wake.wake_nonce);
    this.tail = this.tail.then(() => this.processWake(wake));
  }

  private resolveContext(wake: WakePacket) {
    const rawTools = wake.tools ?? this.welcome?.tools ?? [];
    const tools = rawTools.filter((tool) => !isHostTool(tool));
    return {
      systemPrompt: resolveSystemPrompt(wake.system_prompt ?? this.welcome?.system_prompt),
      tools,
      maxTokens: this.deps.maxTokens,
    };
  }

  private async processWake(wake: WakePacket): Promise<void> {
    try {
      const context = this.resolveContext(wake);
      const submit = await runTurn(this.deps.provider, context, wake);
      this.remember(submit);
      const sent = this.deps.send(submit);
      this.deps.log(`wake ${wake.wake_nonce}: ${submit.tool_calls.length} tool calls, sent=${sent}`);
    } catch (error) {
      const reason = error instanceof Error ? error.message : "unknown error";
      this.deps.log(`wake ${wake.wake_nonce}: model call failed (${reason}); lease expires uncharged`);
    } finally {
      this.pending.delete(wake.wake_nonce);
    }
  }

  private remember(submit: TurnSubmit): void {
    this.completed.set(submit.wake_nonce, submit);
    if (this.completed.size > COMPLETED_CACHE_SIZE) {
      const oldest = this.completed.keys().next().value;
      if (oldest !== undefined) {
        this.completed.delete(oldest);
      }
    }
  }
}
