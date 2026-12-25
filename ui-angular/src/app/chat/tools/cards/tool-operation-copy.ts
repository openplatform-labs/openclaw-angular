import { AUTOMATIONS_TOOL_NAME } from "@openclaw-src/agents/tools/automations-tool-name.js";
import {
  defaultAutomationLabel,
  resolveToolOperationLabel,
} from "@ui/pages/chat/components/chat-tool-operation-copy.ts";

/** What a tool call does, in words. The source loads this text later; here it comes along. */
export const toolOperationLabel = resolveToolOperationLabel;
export type ToolOperationLabel = typeof resolveToolOperationLabel;

/** The name of an automation call that has no title of its own yet. */
export function preparedAutomationLabel(
  name: string | undefined,
  title: string,
): string | undefined {
  const normalizedTitle = title.trim().toLowerCase();
  return name?.trim().toLowerCase() === AUTOMATIONS_TOOL_NAME &&
    (!normalizedTitle || normalizedTitle === AUTOMATIONS_TOOL_NAME)
    ? defaultAutomationLabel()
    : undefined;
}
