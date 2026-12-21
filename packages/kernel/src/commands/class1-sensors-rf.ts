import type {
  AgentUnit,
  CatalogueData,
  Class1ToolInput,
  CommandExecutionResult,
  DomainEvent,
  KernelPorts,
  WorldState,
} from "../types/index";
import { handleListen, handleTransmit } from "./class1-rf";
import { handleInspect, handleSurvey } from "./class1-sensors";

export function executeClass1Command(
  state: WorldState,
  agent: AgentUnit,
  input: Class1ToolInput,
  catalogue: CatalogueData,
  nowMs: number,
  events: DomainEvent[],
  ports?: KernelPorts,
): CommandExecutionResult {
  switch (input.tool) {
    case "transmit":
      return handleTransmit(state, agent, input, catalogue, nowMs, events);
    case "listen":
      return handleListen(state, agent, input, catalogue);
    case "survey":
      return handleSurvey(state, agent, input, catalogue, events, ports);
    case "inspect":
      return handleInspect(state, agent, input, events);
  }
}
