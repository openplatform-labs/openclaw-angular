import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { GuestWelcomeHandle } from "@ui/app/guest-welcome-handle.ts";
import { registerChatSessionSharingEnglish } from "@ui/i18n/locales/en-chat-session-sharing.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { subscribableSignal } from "../../../../core/adapters/owner-signal";
import type { ComposerStatus } from "../../../../pages/chat/view";
import { Button } from "../../../../shared/ui/button";
import { ComposerStatusBand } from "./composer-status-band";

registerEnglishCatalog(registerChatSessionSharingEnglish);

/**
 * A `ComposerStatus` of `createChatNotices`, such as `guestWelcome`:
 *
 *     @if (notices().guestWelcome; as status) {
 *       <app-composer-status [status]="status" look="chat-guest-welcome-status" />
 *     }
 */
@Component({
  selector: "app-composer-status",
  imports: [Button, ComposerStatusBand],
  template: `
    @let shown = status();
    <app-composer-status-band
      [tone]="shown.tone"
      [text]="shown.text"
      [tooltip]="shown.tooltip"
      [busy]="shown.busy"
      [wrap]="!!shown.action"
      [look]="look()"
    >
      @if (shown.action; as action) {
        <button
          appButton
          type="button"
          [kind]="action.primary ? 'primary' : 'tertiary'"
          [attr.title]="action.title"
          (click)="action.run()"
        >
          {{ action.label }}
        </button>
      }
    </app-composer-status-band>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComposerStatusView {
  readonly status = input.required<ComposerStatus>();
  readonly look = input("");
}

/**
 * How the welcome session of a guest is set up. It draws nothing while there is nothing to say.
 *
 *     <app-guest-welcome-status [owner]="context.guestWelcome" />
 *
 * A pane gets the same as `ComposerStatus` from its view model. Port of
 * ui/src/pages/chat/components/chat-guest-welcome{,-status}.tsx.
 */
@Component({
  selector: "app-guest-welcome-status",
  imports: [ComposerStatusView],
  template: `
    @if (status(); as status) {
      <app-composer-status [status]="status" look="chat-guest-welcome-status" />
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GuestWelcomeStatus {
  readonly owner = input.required<GuestWelcomeHandle>();

  private readonly current = subscribableSignal(
    () => this.owner(),
    (owner) => ({ owner, presentation: owner.presentation }),
  );
  protected readonly status = computed((): ComposerStatus | undefined => {
    const { owner, presentation } = this.current() ?? {};
    if (!owner || !presentation || presentation.kind === "hidden") {
      return undefined;
    }
    if (presentation.kind === "pending") {
      return {
        tone: "info",
        role: "status",
        busy: true,
        text: t("chat.sessionSharing.guestWelcomePending"),
        tooltip: undefined,
        action: undefined,
      };
    }
    const failed = t("chat.sessionSharing.guestWelcomeFailed");
    return {
      tone: "danger",
      role: "alert",
      busy: false,
      text: presentation.message ? `${failed} ${presentation.message}` : failed,
      tooltip: presentation.message ?? undefined,
      action: { label: t("chat.sessionSharing.guestWelcomeRetry"), run: () => owner.retry() },
    };
  });
}
