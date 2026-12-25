import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  input,
  type TemplateRef,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import type { AgentsListResult } from "@ui/api/types.ts";
import { registerChatWelcomeEnglish } from "@ui/i18n/locales/en-chat-welcome.ts";
import { formatRelativeTimestamp } from "@ui/lib/format.ts";
import { i18nRevision, registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { UiSessionDefaultsHost } from "@ui/lib/sessions/session-key.ts";
import {
  resolveAssistantDisplayAvatar,
  resolveWelcomeSuggestionKeys,
  type WelcomeRecentSession,
  type WelcomeSuggestionAuth,
} from "@ui/pages/chat/components/chat-welcome.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { OpenclawMascot } from "../../../shared/brand/openclaw-mascot";
import { AgentIdentityAvatar } from "../../../shared/identity/agent-identity-avatar";
import { SessionBackgroundTarget } from "../../../shared/session-view/background/session-background-layout";
import { Button } from "../../../shared/ui/button";

registerEnglishCatalog(registerChatWelcomeEnglish);

/** `ChatWelcomeProps` of ui/src without its elements, which are inputs of ChatWelcome. */
export type ChatWelcomeOptions = {
  currentAgentId?: string;
  agents?: AgentsListResult["agents"];
  assistantName: string;
  assistantAvatar: string | null;
  assistantAvatarUrl?: string | null;
  assistantAvatarSource?: string | null;
  sessionHost?: UiSessionDefaultsHost | null;
  operatorAuth?: WelcomeSuggestionAuth;
  modelSetupRequired?: boolean;
  onModelSetup?: () => void;
  onDraftChange: (next: string) => void;
  onSend: () => void;
  onOpenSession?: (sessionKey: string) => void;
  /** Leaves out the suggestions and the recent sessions. */
  hideSecondaryContent?: boolean;
  /** Keeps their place, but nobody can see or reach them. */
  fadeSecondaryContent?: boolean;
} & Pick<AgentsListResult["agents"][number], "description" | "recommendedPrompts">;

/**
 * The start of an empty chat: the agent, the message editor, and suggestions or recent sessions.
 * Without a model it asks to set one up.
 *
 *     <app-chat-welcome [options]="options()" [preparedRecents]="recents()" [composer]="editor" />
 */
@Component({
  selector: "app-chat-welcome",
  imports: [
    AgentIdentityAvatar,
    Button,
    NgTemplateOutlet,
    OpenclawMascot,
    SessionBackgroundTarget,
    TranslatePipe,
  ],
  templateUrl: "./chat-welcome.html",
  styleUrl: "./styles/welcome.css",
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatWelcome {
  readonly options = input.required<ChatWelcomeOptions>();
  readonly preparedRecents = input<readonly WelcomeRecentSession[]>();
  /** Take the place of the picture and of the name, for example to choose another agent. */
  readonly assistantAvatarControl = input<TemplateRef<unknown>>();
  readonly assistantNameControl = input<TemplateRef<unknown>>();
  readonly hint = input<string | TemplateRef<unknown>>();
  /** The message editor, between the agent and the suggestions. */
  readonly composer = input<TemplateRef<unknown>>();

  /** The element around `assistantNameControl`. */
  readonly assistantNameElement = viewChild<ElementRef<HTMLDivElement>>("nameElement");

  protected readonly agentName = computed(
    () => this.options().assistantName || t("chat.messages.agentName"),
  );
  protected readonly avatar = computed(() => resolveAssistantDisplayAvatar(this.options()));
  protected readonly hintText = computed(() => {
    const hint = this.hint();
    return typeof hint === "string" ? hint : undefined;
  });
  protected readonly hintTemplate = computed(() => {
    const hint = this.hint();
    return typeof hint === "string" ? undefined : hint;
  });
  protected readonly suggestions = computed((): readonly string[] => {
    const { recommendedPrompts, operatorAuth } = this.options();
    return recommendedPrompts?.length
      ? recommendedPrompts
      : resolveWelcomeSuggestionKeys(operatorAuth).map((key) => t(key));
  });
  protected readonly recents = computed(() => {
    i18nRevision();
    return this.preparedRecents()?.map((row) => ({
      ...row,
      time: formatRelativeTimestamp(row.updatedAt, { fallback: "" }),
    }));
  });

  protected send(prompt: string): void {
    const { onDraftChange, onSend } = this.options();
    onDraftChange(prompt);
    onSend();
  }
}
