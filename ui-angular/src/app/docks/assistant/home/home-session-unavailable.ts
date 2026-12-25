import { ChangeDetectionStrategy, Component, inject, input } from "@angular/core";
import { registerSessionNavigationEnglish } from "@ui/i18n/locales/en-session-navigation.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { newSessionSearch } from "@ui/pages/new-session/location.ts";
import { GuestWelcomeStatus } from "../../../chat/composer/shell/status/composer-status-view";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { Button } from "../../../shared/ui/button";
import { PanelErrorState } from "../../../shared/ui/lazy-view-error";

registerEnglishCatalog(registerSessionNavigationEnglish);

/** This account may not see Home. Port of ui/src/components/home-session-unavailable.tsx. */
@Component({
  selector: "app-home-session-unavailable",
  imports: [Button, GuestWelcomeStatus, PanelErrorState, TranslatePipe],
  template: `
    @if (context.guestWelcome; as owner) {
      <app-guest-welcome-status [owner]="owner" />
    }
    <app-panel-error-state
      role="status"
      [heading]="'chat.sessionRoute.homeUnavailableTitle' | t"
      [subtitle]="'chat.sessionRoute.homeUnavailableBody' | t"
    >
      <button appButton type="button" size="md" (click)="startConversation()">
        {{ "chat.sessionRoute.startConversation" | t }}
      </button>
    </app-panel-error-state>
  `,
  styles: `
    :host {
      display: flex;
      flex: 1 1 auto;
      flex-direction: column;
      min-height: 0;
      overflow-y: auto;
    }

    app-panel-error-state {
      width: min(440px, 100%);
      text-wrap: balance;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomeSessionUnavailable {
  readonly agentId = input.required<string>();
  protected readonly context = inject(APPLICATION_CONTEXT);

  protected startConversation(): void {
    const { agents, navigate } = this.context;
    const known = agents.state.agentsList?.agents.some((agent) => agent.id === this.agentId());
    navigate("new-session", { search: newSessionSearch(known ? this.agentId() : "") });
  }
}
