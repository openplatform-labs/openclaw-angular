import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  untracked,
} from "@angular/core";
import { showConfirmDialog } from "@ui/components/confirm-dialog.ts";
import { iconData } from "@ui/components/icon-data.ts";
import { observeScrollState } from "@ui/components/scroll-state-observer.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerChatSessionOptionalEnglish } from "@ui/i18n/locales/en-chat-session-optional.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { flag } from "../../../shared/carbon/carbon-element";
import { SubagentDesktopAvatar } from "../../tools/cards/subagent-badge";
import type { SubagentStopControl } from "./chat-subagents-presentation";
import { useSubagentsMobileStyles } from "./subagent-styles";

registerEnglishCatalog(registerChatSessionEnglish);
registerEnglishCatalog(registerChatSessionOptionalEnglish);

export type ChatSubagentMobileStop = {
  /** Names the run. An error belongs to one run. */
  target: string;
  label: string;
  accessibleLabel: string;
  disabled: boolean;
  pending: boolean;
  disabledReason?: string;
  confirmation: {
    title: string;
    message: string;
    confirmLabel: string;
    cancelLabel: string;
    signal?: AbortSignal;
  };
  onConfirm: () => void | Promise<void>;
};

/** Stops a subagent after a question, and says when that failed. */
@Component({
  selector: "app-subagent-mobile-stop",
  imports: [IconDirective],
  template: `
    <button
      class="chat-subagents-mobile__stop"
      type="button"
      [disabled]="action().disabled || pending()"
      [attr.aria-busy]="pending()"
      [attr.aria-label]="pending() ? stopping() : action().accessibleLabel"
      (click)="stop()"
    >
      <svg [appIcon]="icon"></svg>
      <span>{{ pending() ? stopping() : action().label }}</span>
    </button>
    @if (failure(); as failure) {
      <span class="chat-subagents-mobile__error" role="alert">{{ failure }}</span>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MobileStop {
  readonly action = input.required<ChatSubagentMobileStop>();
  readonly control = input<SubagentStopControl>();

  protected readonly icon = iconData.stop;
  private readonly outcome = signal<{ target: string; message: string } | undefined>(undefined);
  protected readonly failure = computed(() => {
    const outcome = this.outcome();
    return outcome?.target === this.action().target ? outcome.message : undefined;
  });
  protected readonly pending = computed(
    () => Boolean(this.control()?.stopping()) || this.action().pending,
  );
  protected readonly stopping = () => t("chat.subagentsPanel.stopping");

  constructor() {
    useSubagentsMobileStyles();
  }

  protected stop(): void {
    const action = this.action();
    if (action.disabled || this.pending()) {
      return;
    }
    // The run is fixed before the question: another one may work when the reader answers.
    const confirm = this.control()?.capture() ?? action.onConfirm;
    this.outcome.set(undefined);
    void (async () => {
      try {
        if (await showConfirmDialog({ ...action.confirmation, danger: true })) {
          await confirm();
        }
      } catch (error) {
        this.outcome.set({ target: action.target, message: formatUiError(error) });
      }
    })();
  }
}

/** A long title scrolls, and then the keyboard can reach it. */
@Component({
  selector: "strong[appSubagentReaderTitle]",
  template: "{{ title() }}",
  host: {
    "[class.chat-subagents-mobile__title]": "mobile()",
    "[class.subagents-desktop__child-name]": "!mobile()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SubagentReaderTitle {
  readonly title = input.required<string>({ alias: "appSubagentReaderTitle" });
  readonly mobile = input(false, { transform: flag });

  constructor() {
    useSubagentsMobileStyles();
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    effect((onCleanup) => {
      this.title();
      const observation = untracked(() =>
        observeScrollState(
          element,
          ({ scrollable }) => (element.tabIndex = scrollable ? 0 : -1),
          false,
          false,
        ),
      );
      onCleanup(() => observation.disconnect());
    });
  }
}

/** Above the conversation of a subagent on a phone. The content are more actions at the end. */
@Component({
  selector: "app-chat-subagent-mobile-header",
  imports: [IconDirective, MobileStop, SubagentDesktopAvatar, SubagentReaderTitle],
  template: `
    <button
      class="chat-subagents-mobile__back"
      type="button"
      [attr.aria-label]="backLabel()"
      (click)="back.emit()"
    >
      <svg [appIcon]="icon"></svg>
    </button>
    <app-subagent-desktop-avatar [sessionKey]="sessionKey()" />
    <strong mobile [appSubagentReaderTitle]="title()"></strong>
    @if (stop(); as stop) {
      @if (!stop.disabled) {
        <app-subagent-mobile-stop [action]="stop" />
      }
    }
    <ng-content />
  `,
  host: { class: "chat-subagents-mobile__header" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatSubagentMobileHeader {
  readonly title = input.required<string>();
  readonly sessionKey = input.required<string>();
  readonly backLabel = input.required<string>();
  readonly stop = input<ChatSubagentMobileStop>();
  readonly back = output();
  protected readonly icon = iconData.chevronLeft;

  constructor() {
    useSubagentsMobileStyles();
  }
}
