import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { SubagentCompletion } from "@openclaw-src/shared/subagent-completion.js";
import { registerChatToolLabelsEnglish } from "@ui/i18n/locales/en-chat-tool-labels.ts";
import { getLocale, registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import {
  groupSubagentCompletions,
  subagentCompletionNames,
} from "@ui/pages/chat/chat-spawned-subagent.ts";
import { IconDirective } from "../../../../shared/carbon/icon.directive";
import { iconFor } from "../../../../shared/ui/icons";
import { SubagentName } from "../../cards/subagent-badge";
import { useToolCardStyles } from "../../cards/tool-card-styles";
import { ChatContinuationDelay } from "./handoff-sessions";

registerEnglishCatalog(registerChatToolLabelsEnglish);

/** Stands for the names while the sentence is split around them. */
const NAMES = "\uFFFC";
const SHOWN_NAMES = 2;

type SentencePart =
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "subagent"; readonly label: string; readonly sessionKey: string };

function sentenceParts(completions: readonly SubagentCompletion[]): readonly SentencePart[] {
  if (completions.some((entry) => !entry.label)) {
    return [{ kind: "text", text: subagentCompletionNames(completions) }];
  }
  const more = completions.length - SHOWN_NAMES;
  return new Intl.ListFormat(getLocale(), { type: "conjunction" })
    .formatToParts([
      ...completions.slice(0, SHOWN_NAMES).map((_, index) => String(index)),
      ...(more > 0 ? ["more"] : []),
    ])
    .map(({ type, value }): SentencePart => {
      if (type !== "element") {
        return { kind: "text", text: value };
      }
      const entry = completions[Number(value)];
      return entry
        ? { kind: "subagent", label: entry.label ?? "", sessionKey: entry.sessionKey }
        : {
            kind: "text",
            text: t("chat.toolCards.lifecycleMoreCount", { count: String(more) }),
          };
    });
}

/** Says which subagents finished, one row for each outcome. A name opens its session. */
@Component({
  selector: "app-chat-subagent-completion",
  imports: [ChatContinuationDelay, IconDirective, SubagentName],
  template: `
    @for (row of rows(); track row.key; let first = $first) {
      <div class="chat-tool-msg-collapse chat-tool-msg-collapse--completion">
        <div
          class="chat-tool-msg-summary chat-tool-row chat-tool-row--subagent"
          [attr.aria-label]="row.label"
        >
          @if (row.unnamed) {
            <span class="chat-tool-msg-summary__icon" aria-hidden="true"
              ><svg [appIcon]="bot"></svg
            ></span>
          }
          <span class="chat-tool-disclosure__content" style="gap: 0">
            <span class="chat-tool-row__verb" style="white-space: pre">{{ row.before }}</span>
            <span class="chat-tool-row__title chat-tool-row__subagent-name">
              @for (part of row.parts; track $index) {
                @if (part.kind === "text") {
                  <ng-container>{{ part.text }}</ng-container>
                } @else if (onOpenSession(); as open) {
                  <button
                    type="button"
                    class="chat-tool-row__subagent-link"
                    [attr.title]="part.label"
                    (click)="open(part.sessionKey)"
                  >
                    <app-subagent-name [name]="part.label" [sessionKey]="part.sessionKey" />
                  </button>
                } @else {
                  <span class="chat-tool-msg-summary__label" [attr.title]="part.label">
                    <app-subagent-name [name]="part.label" [sessionKey]="part.sessionKey" />
                  </span>
                }
              }
            </span>
            <span
              class="chat-tool-row__verb"
              [class.chat-tool-failure]="row.failed"
              style="white-space: pre"
              >{{ row.after }}</span
            >
          </span>
          <app-chat-continuation-delay [elapsed]="first ? elapsed() : undefined" />
        </div>
      </div>
    }
  `,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatSubagentCompletion {
  readonly completions = input.required<readonly SubagentCompletion[]>();
  readonly elapsed = input<number>();
  /** A function, because without it the names are not links. */
  readonly onOpenSession = input<(key: string) => void>();

  protected readonly bot = iconFor("bot");
  protected readonly rows = computed(() =>
    groupSubagentCompletions(this.completions()).map(({ key, failed, entries }) => {
      const sentence = `chat.toolCards.${key}`;
      const [before = "", after = ""] = t(sentence, { names: NAMES }).split(NAMES);
      return {
        key,
        failed,
        before,
        after,
        label: t(sentence, { names: subagentCompletionNames(entries) }),
        unnamed: entries.some((entry) => !entry.label),
        parts: sentenceParts(entries),
      };
    }),
  );

  constructor() {
    useToolCardStyles();
  }
}
