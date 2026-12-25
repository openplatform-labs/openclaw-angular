import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  linkedSignal,
  signal,
} from "@angular/core";
import { CHAT_MESSAGE_MAX_CHARS } from "@openclaw/gateway-protocol/schema/chat-history-constants";
import { registerChatToolContentEnglish } from "@ui/i18n/locales/en-chat-tool-content.ts";
import type { ToolCard } from "@ui/lib/chat/chat-types.ts";
import { extractToolCardsCached } from "@ui/lib/chat/tool-cards.ts";
import { isLegacyToolOutputUnavailable } from "@ui/lib/chat/tool-output-text.ts";
import { formatToolOutput, toolOutputSourceLabel } from "@ui/lib/chat/tool-output.ts";
import { downloadHref } from "@ui/lib/download.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import type {
  SidebarFullMessageLoader,
  ToolOutputSidebarContent,
} from "@ui/pages/chat/components/chat-sidebar-content-types.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Button } from "../../../shared/ui/button";
import { CopyButton } from "../../../shared/ui/copy-button";
import { useToolCardStyles } from "./tool-card-styles";
import { RawOutputToggle } from "./tool-content";

registerEnglishCatalog(registerChatToolContentEnglish);

type OutputLoadState = "idle" | "loading" | "loaded" | "unavailable" | "error";
type OutputResult = { readonly state: OutputLoadState; readonly card: ToolCard | null };
type OutputTarget = {
  readonly content: ToolOutputSidebarContent | null | undefined;
  readonly loader: SidebarFullMessageLoader | null | undefined;
  readonly epoch: number | undefined;
};

const MAX_LOADED_CHARS = 2_000_000;

const sameTarget = (previous: OutputTarget, next: OutputTarget) =>
  previous.content === next.content &&
  previous.loader === next.loader &&
  previous.epoch === next.epoch;

/** The whole output, from the history when the transcript has only a part of it. */
async function loadOutput({ content, loader }: OutputTarget): Promise<OutputResult> {
  if (!content) {
    return { state: "idle", card: null };
  }
  const { card, sessionKey, agentId } = content;
  if (isLegacyToolOutputUnavailable(card)) {
    return { state: "unavailable", card: null };
  }
  const messageId = card.resultMessageId;
  if (!sessionKey || !messageId || !card.callId || !loader) {
    return { state: card.outputTruncated ? "unavailable" : "idle", card: null };
  }
  const result = await loader({
    sessionKey,
    agentId,
    messageId,
    maxChars: card.outputTruncated ? CHAT_MESSAGE_MAX_CHARS : MAX_LOADED_CHARS,
  });
  const matches =
    result?.ok && result.message
      ? extractToolCardsCached(result.message).filter(
          (item) => item.callId === card.callId && item.completed,
        )
      : [];
  const [loaded] = matches;
  if (!loaded || matches.length > 1) {
    return { state: "unavailable", card: null };
  }
  return {
    card: { ...card, ...loaded },
    state:
      loaded.outputTruncated || isLegacyToolOutputUnavailable(loaded) ? "unavailable" : "loaded",
  };
}

/** The output of a tool call in the side panel, complete and ready to copy or save. */
@Component({
  selector: "openclaw-chat-tool-output",
  imports: [Button, CopyButton, RawOutputToggle, TranslatePipe],
  template: `
    @if (card(); as card) {
      <section class="chat-tool-output" [attr.aria-busy]="result().state === 'loading'">
        <div class="sidebar-header">
          <div class="sidebar-title">{{ title() }}</div>
        </div>
        @switch (result().state) {
          @case ("loading") {
            <p role="status">{{ "common.loading" | t }}</p>
          }
          @case ("unavailable") {
            <p role="status">{{ "chat.toolCards.fullOutputUnavailable" | t }}</p>
          }
          @case ("error") {
            <p role="alert">
              {{ "chat.toolCards.outputLoadFailed" | t }}
              <button appButton kind="tertiary" type="button" (click)="retry()">
                {{ "common.retry" | t }}
              </button>
            </p>
          }
        }
        @if (card.inputText !== undefined) {
          <details>
            <summary>{{ "chat.toolCards.toolInput" | t }}</summary>
            <pre>{{ card.inputText }}</pre>
          </details>
        }
        @if (result().state !== "loading" && text()) {
          <div class="chat-tool-output__actions">
            <app-copy-button [text]="text()" [label]="'chat.toolCards.copyOutput' | t" />
            <button appButton kind="tertiary" type="button" (click)="download()">
              {{ "chat.toolCards.downloadOutput" | t }}
            </button>
          </div>
        }
        @if (downloadFailed()) {
          <p role="alert">{{ "chat.toolCards.outputDownloadFailed" | t }}</p>
        }
        <pre class="chat-tool-output__text"><code>{{ displayText() }}</code></pre>
        @if (card.catalogTruncated) {
          <p role="status">{{ "chat.catalogOutputTruncated" | t }}</p>
        }
        @if (displayText() !== text()) {
          <openclaw-chat-tool-raw [text]="text()" />
        }
      </section>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatToolOutput {
  readonly content = input<ToolOutputSidebarContent | null>();
  readonly loadFullMessage = input<SidebarFullMessageLoader | null>();
  /** Another number loads the output again: the connection is a new one. */
  readonly connectionEpoch = input<number>();

  private readonly attempt = signal(0);
  private readonly target = computed<OutputTarget>(
    () => ({
      content: this.content(),
      loader: this.loadFullMessage(),
      epoch: this.connectionEpoch(),
    }),
    { equal: sameTarget },
  );
  protected readonly result = linkedSignal<unknown, OutputResult>({
    source: () => [this.target(), this.attempt()],
    computation: () => ({ state: "loading", card: null }),
  });
  protected readonly downloadFailed = linkedSignal<unknown, boolean>({
    source: this.target,
    computation: () => false,
  });
  protected readonly card = computed(() => this.result().card ?? this.content()?.card);
  protected readonly title = computed(() => {
    const card = this.card();
    return card ? toolOutputSourceLabel(card) : "";
  });
  protected readonly text = computed(() => this.card()?.outputText ?? "");
  protected readonly displayText = computed(() => {
    const card = this.card();
    return card ? (formatToolOutput(card) ?? "") : "";
  });

  constructor() {
    useToolCardStyles();
    effect((onCleanup) => {
      const target = this.target();
      this.attempt();
      let current = true;
      onCleanup(() => (current = false));
      const publish = (result: OutputResult) => {
        if (current) {
          this.result.set(result);
        }
      };
      loadOutput(target).then(publish, () => publish({ state: "error", card: null }));
    });
  }

  protected retry(): void {
    this.attempt.update((attempt) => attempt + 1);
  }

  protected download(): void {
    this.downloadFailed.set(false);
    let url: string | undefined;
    try {
      url = URL.createObjectURL(new Blob([this.text()], { type: "text/plain;charset=utf-8" }));
      downloadHref(url, "tool-output.txt");
    } catch {
      this.downloadFailed.set(true);
    } finally {
      if (url) {
        URL.revokeObjectURL(url);
      }
    }
  }
}
