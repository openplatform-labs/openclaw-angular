import { parseSlashCommand, type SlashCommandDef } from "@ui/lib/chat/commands.ts";
import { resolveThinkingCommandArgOptionsForSession } from "@ui/lib/chat/thinking.ts";
import type { ChatComposerProps } from "@ui/pages/chat/components/chat-composer-types.ts";

export type SlashArgumentProps = Pick<
  ChatComposerProps,
  "modelSwitching" | "modelCatalog" | "selectedSession" | "sessions"
>;

/** The values that a command offers. Port of the function of that name in chat-composer-menus.ts. */
export function resolveSlashArgumentOptions(
  command: SlashCommandDef,
  props: SlashArgumentProps,
): string[] {
  if (command.key === "usage") {
    return ["", ...(command.argOptions ?? [])];
  }
  if (command.key !== "think") {
    return command.argOptions ?? [];
  }
  return props.modelSwitching
    ? []
    : resolveThinkingCommandArgOptionsForSession(
        props.selectedSession,
        props.sessions?.defaults,
        props.modelCatalog,
      );
}

/** What to write after a command that takes free text, such as "<title>" behind "/rename ". */
export function slashArgumentHint(draft: string, props: SlashArgumentProps): string | undefined {
  const command = parseSlashCommand(draft)?.command;
  return command?.args &&
    !command.argOptions?.length &&
    draft === `/${command.name} ` &&
    resolveSlashArgumentOptions(command, props).length === 0
    ? command.args
    : undefined;
}
