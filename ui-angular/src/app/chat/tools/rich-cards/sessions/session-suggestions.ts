import {
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  input,
  output,
  signal,
  viewChildren,
  ViewEncapsulation,
} from "@angular/core";
import type {
  SessionSharingRole,
  SessionSuggestion,
  SessionSuggestionResolution,
} from "@openclaw/gateway-protocol";
import { registerChatSessionSharingEnglish } from "@ui/i18n/locales/en-chat-session-sharing.ts";
import { findChatSubmissionMessage } from "@ui/lib/chat/history-message-identity.ts";
import { focusComposerInput } from "@ui/lib/composer-input.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { ParticipantAvatar } from "../../../../shared/identity/participant-avatar";
import type { FacepileUser } from "../../../../shared/identity/viewer-avatar";
import { IconButton } from "../../../../shared/ui/icon-button";
import { iconFor } from "../../../../shared/ui/icons";

registerEnglishCatalog(registerChatSessionSharingEnglish);

const SHOWN = 3;

/** Runs `beforeHide` with the message field before the row disappears. */
type ResolveSuggestion = (
  suggestion: SessionSuggestion,
  resolution: SessionSuggestionResolution,
  beforeHide?: (composer: HTMLTextAreaElement | null) => void,
) => void;

type SuggestionAction = {
  readonly resolution: SessionSuggestionResolution;
  readonly label: string;
  readonly icon: ReturnType<typeof iconFor>;
};
const ACTIONS: readonly SuggestionAction[] = [
  { resolution: "send", label: "chat.sessionSuggestions.sendNow", icon: iconFor("arrowUp") },
  { resolution: "queue", label: "chat.sessionSuggestions.queue", icon: iconFor("check") },
  { resolution: "edit", label: "chat.sessionSuggestions.edit", icon: iconFor("edit") },
  { resolution: "dismiss", label: "chat.sessionSuggestions.dismiss", icon: iconFor("trash") },
];

/** Messages that other people want to send into this session. Its owner decides on each. */
@Component({
  selector: "app-chat-session-suggestions",
  imports: [IconButton, ParticipantAvatar, TranslatePipe],
  templateUrl: "./session-suggestions.html",
  styleUrl: "../styles/session-suggestions.css",
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatSessionSuggestions {
  readonly suggestions = input.required<readonly SessionSuggestion[]>();
  readonly role = input<SessionSharingRole>();
  readonly busyIds = input.required<Pick<ReadonlySet<string>, "has">>();
  readonly archived = input.required<boolean>();
  /** By id: whether the person saw it being decided, so that the result is worth showing. */
  readonly liveResolutions = input<ReadonlyMap<string, boolean>>();
  readonly messages = input<readonly unknown[]>();
  readonly canResolve = input.required<boolean>();
  /**
   * A function, because the owner gets another one: it calls that before the row disappears, and
   * then the focus goes to the next row or to the message field.
   */
  readonly onResolve = input<ResolveSuggestion>();
  /** Source: onClose. The id of a dismissed suggestion that its author has read about. */
  readonly close = output<string>();

  protected readonly limit = SHOWN;
  protected readonly actions = ACTIONS;
  protected readonly closeIcon = iconFor("x");
  protected readonly expanded = signal(false);
  private readonly summaries = viewChildren<ElementRef<HTMLElement>>("summary");

  protected readonly moderates = computed(() => {
    const role = this.role();
    return role === "owner" || role === "admin";
  });
  protected readonly decides = computed(() => this.canResolve() && this.moderates());
  protected readonly visible = computed(() =>
    this.suggestions().filter(
      (suggestion) =>
        this.moderates() ||
        suggestion.state === "pending" ||
        (this.liveResolutions()?.get(suggestion.id) === true &&
          (suggestion.state !== "accepted" ||
            // The message itself is in the conversation, so the row says nothing new.
            !findChatSubmissionMessage(
              this.messages(),
              `session-suggestion:${suggestion.id}`,
              true,
            ))),
    ),
  );
  protected readonly rendered = computed(() =>
    this.expanded() ? this.visible() : this.visible().slice(0, SHOWN),
  );
  protected readonly hiddenCount = computed(() => String(this.visible().length - SHOWN));

  protected author({ author }: SessionSuggestion): string {
    return author.label ?? author.id;
  }

  protected sender(suggestion: SessionSuggestion): FacepileUser {
    const { author } = suggestion;
    return {
      id: author.id,
      name: this.author(suggestion),
      identity: author.identity ?? { type: "profile", id: author.id },
      avatarUrl: author.avatarUrl,
      watchedSessions: [],
    };
  }

  protected stateLabel(suggestion: SessionSuggestion): string {
    const role = this.role();
    return (role === "viewer" || role === "member") && suggestion.state === "pending"
      ? t("chat.sessionSuggestions.awaitingApproval")
      : t(`chat.sessionSuggestions.state.${suggestion.state}`);
  }

  protected resolve(
    suggestion: SessionSuggestion,
    resolution: SessionSuggestionResolution,
    row: HTMLElement,
  ): void {
    if (resolution !== "dismiss" || !row.contains(row.ownerDocument.activeElement)) {
      this.onResolve()?.(suggestion, resolution);
      return;
    }
    this.onResolve()?.(suggestion, resolution, (composer) => {
      const rows = this.rendered();
      const index = rows.findIndex((other) => other.id === suggestion.id);
      const neighbour = rows[index + 1] ?? rows[index - 1];
      const summary =
        neighbour &&
        this.summaries().find(
          ({ nativeElement }) => nativeElement.dataset["suggestionSummary"] === neighbour.id,
        );
      if (summary) {
        summary.nativeElement.focus({ preventScroll: true });
      } else {
        focusComposerInput(composer, { preventScroll: true });
      }
    });
  }
}
