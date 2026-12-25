import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { COMMAND_PALETTE_OPEN_EVENT } from "@ui/components/command-palette-contract.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { ChatPaneMobileHeader } from "../../../chat/header/menu/chat-pane-mobile-header";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";
import { ShellFrame } from "../../../shell/frame/shell-frame";
import type { MobileHeaderNoticeContent } from "../../../shell/sidebar/frame/mobile-header-notice";
import type { VisibilityControl } from "../submission/visibility-control";
import { NewSessionVisibilityToggles } from "./visibility-toggles";

/** On a phone the page draws the bar of the shell itself. */
@Component({
  selector: "app-draft-mobile-header",
  imports: [ChatPaneMobileHeader, IconDirective, NewSessionVisibilityToggles, TranslatePipe],
  template: `
    <app-chat-pane-mobile-header
      compactActions
      [title]="'newSession.title' | t"
      [navDrawerOpen]="chrome()?.navDrawerOpen ?? false"
      [notice]="notice()"
      [draftControls]="controls"
    />
    <ng-template #controls>
      @if (visibility(); as visibility) {
        <app-new-session-visibility-toggles inHeader [control]="visibility" />
      }
      <button
        type="button"
        class="mobile-header__control mobile-header__search"
        [attr.aria-label]="'chat.openCommandPalette' | t"
        (click)="openPalette()"
      >
        <svg [appIcon]="search"></svg>
      </button>
    </ng-template>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DraftMobileHeader {
  /** Undefined for a program in a terminal, which has neither draft nor incognito. */
  readonly visibility = input<VisibilityControl>();

  protected readonly search = iconFor("search");
  private readonly frame = inject(ShellFrame, { optional: true });
  protected readonly chrome = computed(() => this.frame?.pageChrome());
  protected readonly notice = computed((): MobileHeaderNoticeContent | undefined => {
    const status = this.chrome()?.gatewayStatus;
    return status?.kind && status.kind !== "connected"
      ? { kind: "gateway", status: status.kind, onRetry: status.onRetry }
      : undefined;
  });

  protected openPalette(): void {
    window.dispatchEvent(new Event(COMMAND_PALETTE_OPEN_EVENT));
  }
}
