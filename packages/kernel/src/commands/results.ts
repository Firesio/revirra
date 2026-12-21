import type {
  CommandExecutionResult,
  FaultCode,
  ToolCallInput,
} from "../types/index";

export function fail(
  tool: ToolCallInput["tool"],
  code: FaultCode,
  message: string,
): CommandExecutionResult {
  return { tool, ok: false, fault: { code, message } };
}

export function succeed(
  tool: ToolCallInput["tool"],
  summary: string,
  taskId?: string,
): CommandExecutionResult {
  return taskId === undefined
    ? { tool, ok: true, summary }
    : { tool, ok: true, summary, taskId };
}
