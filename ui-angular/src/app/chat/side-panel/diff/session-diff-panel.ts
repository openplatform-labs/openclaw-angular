import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
} from "@angular/core";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerChatSessionOptionalEnglish } from "@ui/i18n/locales/en-chat-session-optional.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { PanelLoadingSkeleton } from "../../../shared/panel/loading-skeleton";
import { Button } from "../../../shared/ui/button";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { createSessionDiff } from "./session-diff";
import { SessionDiffMenu } from "./session-diff-menu";
import { SessionDiffMobileRail, SessionDiffMobileReader } from "./session-diff-mobile-reader";
import type { SessionDiffInputs, SessionDiffProps } from "./session-diff-model";
import { SessionDiffReader } from "./session-diff-reader";
import { useSessionDiffStyles } from "./session-diff-styles";

registerEnglishCatalog(registerChatSessionOptionalEnglish);
registerEnglishCatalog(registerChatComposerEnglish);

/**
 * The review of a session: the changed files of its checkout, with their lines. `mobile` picks the
 * layout; without it the panel does not know its place and uses the plain one.
 *
 *     <openclaw-session-diff [mobile]="false" [loader]="load" [owner]="owner" [execNode]="null" />
 *
 * Port of ui/src/pages/chat/components/session-diff-panel.tsx.
 */
@Component({
  selector: "openclaw-session-diff",
  imports: [
    Button,
    InlineAlert,
    PanelLoadingSkeleton,
    SessionDiffMenu,
    SessionDiffMobileRail,
    SessionDiffMobileReader,
    SessionDiffReader,
    TranslatePipe,
  ],
  template: `
    <div
      class="session-diff"
      [class.session-diff--wrap]="diff.wrap()"
      [class.session-diff--desktop]="diff.desktop()"
      [class.session-diff--mobile]="diff.mobile()"
      [attr.aria-busy]="diff.isLoading()"
      [attr.data-instant]="diff.motionInstant() ? 'true' : null"
      (pointerdown)="diff.setMotionInstant(false)"
      (keydown)="diff.setMotionInstant(true)"
    >
      @if (diff.mobile()) {
        <app-session-diff-mobile-rail [diff]="diff" />
      }
      @if (diff.failure()) {
        <app-inline-alert tone="danger">
          {{ failure() }}
          <button
            appButton
            type="button"
            kind="tertiary"
            data-alert-action
            [attr.aria-label]="
              'chat.attachments.retryFor'
                | t: { action: ('common.retry' | t), name: ('chat.sessionDiff.title' | t) }
            "
            [disabled]="!loader()"
            (click)="retry()"
          >
            {{ "common.retry" | t }}
          </button>
        </app-inline-alert>
      } @else if (diff.isLoading() && diff.isAwaitingDestination()) {
        <app-panel-loading-skeleton variant="review" [label]="'chat.sessionDiff.loading' | t" />
      } @else if (diff.value(); as value) {
        @if (diff.mobile()) {
          <app-session-diff-mobile-reader [diff]="diff" [value]="value" />
        } @else {
          <app-session-diff-reader [diff]="diff" [value]="value" />
        }
      }
    </div>
    @for (menu of menus(); track menu) {
      <openclaw-session-diff-menu
        [menu]="menu"
        (action)="diff.run($event)"
        (close)="diff.closeMenu(menu)"
      />
    }
  `,
  host: {
    role: "region",
    tabindex: "-1",
    "[attr.aria-label]": "label()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionDiffPanel implements SessionDiffInputs {
  readonly mobile = input<SessionDiffProps["mobile"]>();
  /** False while the panel is not on screen. It then reads nothing. */
  readonly active = input<SessionDiffProps["active"]>();
  readonly scopeRequest = input<SessionDiffProps["scopeRequest"]>();
  readonly onResult = input<SessionDiffProps["onResult"]>();
  /** Gets the element that scrolls, on a phone. */
  readonly onScrollPortRef = input<SessionDiffProps["onScrollPortRef"]>();
  /** Whose changes these are. Those of another one are never shown for it. */
  readonly owner = input.required<SessionDiffProps["owner"]>();
  readonly execNode = input.required<SessionDiffProps["execNode"]>();
  /** Null while the gateway cannot give any changes. */
  readonly loader = input.required<SessionDiffProps["loader"]>();
  readonly loadFileText = input<SessionDiffProps["loadFileText"]>(null);
  readonly openFile = input<SessionDiffProps["openFile"]>(null);
  readonly revealFile = input<SessionDiffProps["revealFile"]>(null);
  readonly openFileView = input<SessionDiffProps["openFileView"]>();
  readonly canEditFile = input<SessionDiffProps["canEditFile"]>();
  readonly onOpenMobilePage = input<SessionDiffProps["onOpenMobilePage"]>();

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly label = computed(() => t("chat.sessionDiff.title"));
  protected readonly diff = createSessionDiff(this);
  protected readonly failure = computed(() => formatUiError(this.diff.failure()?.error));
  protected readonly menus = computed(() => {
    const menu = this.diff.menu();
    return menu ? [menu] : [];
  });

  constructor() {
    useSessionDiffStyles();
  }

  protected retry(): void {
    // The button goes away with the message.
    this.element.focus({ preventScroll: true });
    this.diff.reload();
  }
}
