import { ChangeDetectionStrategy, Component, input, ViewEncapsulation } from "@angular/core";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";
import type { CatalogAction, CatalogStatus, ModelAuthState } from "./catalog-status";

/**
 * Why there are no models, or only old ones. Nothing for `null`.
 *
 * Port of ui/src/pages/chat/components/chat-model-catalog-state.tsx.
 */
@Component({
  selector: "app-chat-model-catalog-state",
  imports: [CdsButton, IconDirective],
  template: `
    @if (status(); as status) {
      <div
        class="chat-controls__model-catalog-state"
        [class.chat-controls__model-catalog-state--empty]="status.empty"
        [attr.data-chat-model-catalog-state]="status.status"
        role="status"
        aria-live="polite"
      >
        <span class="chat-controls__model-catalog-state-label">
          @if (status.status === "error") {
            <svg [appIcon]="warning"></svg>
          }
          <span>{{ status.label }}</span>
        </span>
        @if (status.retry; as retry) {
          <cds-button
            kind="tertiary"
            size="xs"
            [attr.data-chat-model-target-retry]="target()"
            [disabled]="retry.disabled"
            (click)="run(retry, $event)"
            >{{ retry.label }}</cds-button
          >
        }
        @if (status.setup; as setup) {
          <cds-button size="xs" data-chat-model-setup="true" (click)="run(setup, $event)">{{
            setup.label
          }}</cds-button>
        }
      </div>
    }
  `,
  styleUrl: "./styles/model-status.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatModelCatalogState {
  readonly status = input.required<CatalogStatus | null>();
  /** The group of targets that the status is about. */
  readonly target = input<string>();
  protected readonly warning = iconFor("alertTriangle");

  protected run(action: CatalogAction, event: Event): void {
    event.stopPropagation();
    action.run();
  }
}

/**
 * Asks for the sign-in that all models of a provider need.
 *
 * Port of ui/src/pages/chat/components/chat-model-auth-state.tsx.
 */
@Component({
  selector: "app-chat-model-auth-state",
  imports: [CdsButton],
  template: `
    <span>
      @for (part of state().text; track $index) {
        @if (part.code) {
          <code>{{ part.text }}</code>
        } @else {
          <ng-container>{{ part.text }}</ng-container>
        }
      }
    </span>
    @if (setup(); as setup) {
      <cds-button
        size="sm"
        data-chat-model-setup="true"
        (click)="$event.stopPropagation(); setup(state().provider)"
        >{{ state().setupLabel }}</cds-button
      >
    }
  `,
  styleUrl: "./styles/model-status.css",
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "chat-controls__model-auth-state",
    role: "status",
    "data-chat-model-auth-state": "",
    "[attr.data-auth-failed]": "state().failed ? '' : null",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatModelAuthState {
  readonly state = input.required<ModelAuthState>();
  readonly setup = input<(provider?: string) => void>();
}
