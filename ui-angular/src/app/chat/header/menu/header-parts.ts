import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import { canRetryGatewayStatus, type GatewayStatusProps } from "@ui/components/gateway-status.ts";
import type { PersonActivityRouting } from "@ui/components/person-activity-link.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { redactLoginFailureError } from "@ui/lib/connection-hints.ts";
import type { PresenceViewer } from "@ui/lib/presence-users.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { CHAT_HEADER_VIEWER_LIMIT } from "@ui/pages/chat/chat-header-viewers-snapshot.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Tooltip } from "../../../shared/floating/tooltip.directive";
import { ViewerFacepile } from "../../../shared/identity/viewer-facepile";
import { iconFor } from "../../../shared/ui/icons";
import { Spinner } from "../../../shared/ui/spinner";

registerEnglishCatalog(registerChatSessionEnglish);

/** Stops the subagent that the pane shows. Source: ui/src/pages/chat/chat-pane-header-view.tsx. */
@Component({
  selector: "app-pane-subagent-stop",
  imports: [IconDirective, TranslatePipe],
  template: `
    <button
      type="button"
      class="chat-subagent-detail__stop"
      [attr.aria-label]="'chat.runControls.stopGenerating' | t"
      (click)="abort.emit()"
    >
      <svg [appIcon]="icon"></svg>
      <span>{{ "chat.runControls.stop" | t }}</span>
    </button>
  `,
  styleUrl: "./styles/subagent-stop.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PaneSubagentStop {
  readonly abort = output();
  protected readonly icon = iconFor("stop");
}

/** Who looks at the session now. */
@Component({
  selector: "app-pane-header-presence",
  imports: [ViewerFacepile],
  template: `
    <openclaw-viewer-facepile
      class="chat-pane__presence chat-pane__presence--desktop"
      [staticUsers]="staticUsers()"
      [totalCount]="totalCount()"
      [maxVisible]="limit"
      [personActivity]="personActivity()"
    />
  `,
  styleUrl: "./styles/presence.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PaneHeaderPresence {
  readonly staticUsers = input.required<readonly PresenceViewer[]>();
  readonly totalCount = input<number>();
  readonly personActivity = input<PersonActivityRouting>();
  protected readonly limit = CHAT_HEADER_VIEWER_LIMIT;
}

/** How many subagents work for the session. */
@Component({
  selector: "app-running-subagents",
  imports: [IconDirective, TranslatePipe],
  template: `
    @if ((count() ?? 0) > 0) {
      <span class="chat-pane__subagents-running">
        <svg aria-hidden="true" [appIcon]="icon"></svg>
        {{ "chat.sessionHeader.subagentsRunning" | t: { count: String(count()) } }}
      </span>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RunningSubagents {
  readonly count = input<number>();
  protected readonly icon = iconFor("bot");
  protected readonly String = String;
}

/** Two rows of a list: the sign of the session details. */
@Component({
  selector: "app-details-glyph",
  template: `
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.6"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <circle cx="5" cy="7" r="3" />
      <circle cx="5" cy="17" r="3" />
      <path d="M13 7h8M13 17h8" />
    </svg>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DetailsGlyph {}

/** Below the header while the gateway cannot be reached. */
@Component({
  selector: "app-pane-connection",
  imports: [IconDirective, Spinner, Tooltip, TranslatePipe],
  template: `
    @if (kind(); as kind) {
      <div class="chat-pane__connection" [appTooltip]="error()">
        <span class="chat-pane__connection-state">
          <span class="chat-pane__connection-icon" aria-hidden="true">
            @if (icon(); as icon) {
              <svg [appIcon]="icon"></svg>
            } @else {
              <app-spinner />
            }
          </span>
          {{ "connection." + kind | t }}
        </span>
        @if (retry(); as retry) {
          <span class="chat-pane__connection-divider" aria-hidden="true"></span>
          <button type="button" class="chat-pane__connection-retry" (click)="retry()">
            {{ "common.retry" | t }}
          </button>
        }
      </div>
    }
  `,
  styleUrl: "./styles/connection.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PaneConnection {
  readonly status = input<GatewayStatusProps | null>();

  protected readonly kind = computed(() => {
    const kind = this.status()?.kind;
    return kind && kind !== "connected" ? kind : null;
  });
  protected readonly error = computed(() => {
    const error = this.status()?.lastError;
    return error ? redactLoginFailureError(error) : "";
  });
  protected readonly icon = computed(() => {
    switch (this.kind()) {
      case "offline":
      case "reload-required":
        return iconFor("alertTriangle");
      case "suspended":
      case "suspending":
        return iconFor("pause");
      default:
        return null;
    }
  });
  protected readonly retry = computed(() => {
    const status = this.status();
    return status && canRetryGatewayStatus(status.kind) ? status.onRetry : undefined;
  });
}
