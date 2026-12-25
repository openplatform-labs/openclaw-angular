import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { stripShellPreamble } from "@openclaw-src/agents/tool-display-exec-shell.js";
import { commandPreview } from "@ui/pages/chat/components/chat-tool-row-presentation.ts";

export function shellCommandPreview(command: string): string {
  return commandPreview(stripShellPreamble(command).command || command);
}

type CommandToken = { text: string; cls: "name" | "flag" | "str" | "num" | "op" | "plain" | "ws" };

const COMMAND_HIGHLIGHT_MAX_CHARS = 2_000;
const COMMAND_OP_CHARS = new Set(["|", ";", "&", "<", ">"]);

function tokenizeCommand(command: string): CommandToken[] {
  const tokens: CommandToken[] = [];
  let index = 0;
  let expectName = true;
  while (index < command.length) {
    const char = command.charAt(index);
    let end = index;
    let cls: CommandToken["cls"];
    if (/\s/.test(char)) {
      while (end < command.length && /\s/.test(command.charAt(end))) {
        end++;
      }
      cls = "ws";
    } else if (char === "'" || char === '"') {
      end += 1;
      while (end < command.length && command.charAt(end) !== char) {
        end += command.charAt(end) === "\\" ? 2 : 1;
      }
      end = Math.min(end + 1, command.length);
      cls = "str";
      expectName = false;
    } else if (COMMAND_OP_CHARS.has(char)) {
      while (end < command.length && COMMAND_OP_CHARS.has(command.charAt(end))) {
        end++;
      }
      cls = "op";
      expectName = true;
    } else {
      while (
        end < command.length &&
        !/\s/.test(command.charAt(end)) &&
        !COMMAND_OP_CHARS.has(command.charAt(end)) &&
        command.charAt(end) !== "'" &&
        command.charAt(end) !== '"'
      ) {
        end++;
      }
      const word = command.slice(index, end);
      cls = expectName
        ? "name"
        : word.startsWith("-")
          ? "flag"
          : /^\d+(?:[.,]\d+)?$/.test(word)
            ? "num"
            : "plain";
      expectName = false;
    }
    tokens.push({ text: command.slice(index, end), cls });
    index = end;
  }
  return tokens;
}

/** A shell command with classes on its parts. A very long one stays plain. */
@Component({
  selector: "app-highlighted-command",
  // One line: white space between the parts would show up in the command.
  template: `@for (token of tokens(); track $index) {
    <span [class]="classOf(token)">{{ token.text }}</span>
  }`,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HighlightedCommand {
  readonly command = input.required<string>();
  protected readonly tokens = computed((): readonly CommandToken[] => {
    const command = this.command();
    return command.length > COMMAND_HIGHLIGHT_MAX_CHARS
      ? [{ text: command, cls: "plain" }]
      : tokenizeCommand(command);
  });

  protected classOf({ cls }: CommandToken): string | null {
    return cls === "ws" || cls === "plain" ? null : `chat-cmd--${cls}`;
  }
}
