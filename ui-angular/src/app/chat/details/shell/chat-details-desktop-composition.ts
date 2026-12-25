import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { registerSessionProgressEnglish } from "@ui/i18n/locales/en-session-progress.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import type { ChatDetailsProps } from "@ui/pages/chat/components/chat-details-types.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import type { Menu } from "../../../shared/floating/menu";
import { ChatDetailsAutomations } from "./chat-details-automations";
import { ChatDetailsDesktopLoading } from "./chat-details-loading";
import type { DesktopDetailsObservers } from "./chat-details-observers";
import { ChatDetailsProgress } from "./chat-details-progress";
import { ChatDetailsSession } from "./chat-details-session";

registerEnglishCatalog(registerSessionProgressEnglish);

/** What the desktop details consist of, in their order. */
@Component({
  selector: "app-chat-details-desktop-composition",
  imports: [
    ChatDetailsAutomations,
    ChatDetailsDesktopLoading,
    ChatDetailsProgress,
    ChatDetailsSession,
    TranslatePipe,
  ],
  template: `
    @let details = props();
    @if (details?.sessionFactsReady === false && !details?.cachedDetails?.environment) {
      <app-chat-details-desktop-loading />
    }
    <openclaw-chat-details-session
      desktop
      [props]="details"
      [presented]="presented()"
      [observing]="observing()"
      [dismissed]="dismissed() === true"
      [scrollport]="scrollport()"
      [processes]="processes()"
      [environmentObserved]="observers() !== undefined"
    />
    @if (details?.progressCard) {
      <openclaw-chat-details-progress
        desktop
        [props]="details"
        [presented]="presented()"
        [menuRef]="progressMenuRef()"
        [onHideProgress]="onHideProgress()"
      />
    } @else if (details?.progressCardError === "access-denied") {
      <div class="chat-details__muted" role="status">
        {{ "sessionProgressCard.widgetAccessDenied" | t }}
      </div>
    }
    @if (!observers() || inventory()) {
      <app-chat-details-automations
        desktop
        [props]="details"
        [inventory]="inventory()"
        [presented]="presented()"
        [observing]="observing()"
      />
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatDetailsDesktopComposition {
  readonly props = input<ChatDetailsProps>();
  readonly presented = input.required<boolean>();
  readonly observing = input<boolean>();
  readonly dismissed = input<boolean>();
  readonly scrollport = input<HTMLElement>();
  /** What was read while the details were closed. Without it each part reads for itself. */
  readonly observers = input<() => DesktopDetailsObservers | undefined>();
  readonly progressMenuRef = input<(menu: Menu | undefined) => void>();
  readonly onHideProgress = input<() => void>();

  protected readonly inventory = computed(() => this.observers()?.()?.automations);
  protected readonly processes = computed(() => {
    const observers = this.observers();
    return observers && (() => observers()?.processes());
  });
}
