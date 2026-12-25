import { ChangeDetectionStrategy, Component, inject, input } from "@angular/core";
import { handleNavigationClick } from "@ui/lib/navigation-click.ts";
import { pathForAgentPanel } from "@ui/app-route-paths.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { NavigationService } from "../../../core/routing/navigation.service";
import { ModelSettingsRows } from "../../../shared/model/model-settings-rows";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { Button } from "../../../shared/ui/button";
import { createDefaultModels, type ModelProvidersView } from "../state/default-models";
import { ProviderMessage } from "./provider-message";

/** The models that every agent uses unless it has its own. */
@Component({
  selector: "app-default-models-section",
  imports: [Button, ModelSettingsRows, ProviderMessage, SettingsSection, TranslatePipe],
  template: `
    <app-settings-section
      [heading]="'modelProviders.defaults.title' | t"
      [description]="'modelProviders.defaults.subtitle' | t"
    >
      @if (defaults.catalogError(); as error) {
        <div data-section-notice class="model-providers__catalog-progress" role="alert">
          <span>{{ error }}</span>
          <button
            appButton
            kind="tertiary"
            type="button"
            [attr.aria-label]="('common.retry' | t) + ': ' + ('modelProviders.defaults.title' | t)"
            (click)="defaults.retryCatalog()"
          >
            {{ "modelProviders.defaults.retryDiscover" | t }}
          </button>
        </div>
      }
      <app-model-settings-rows scope="model-providers" [settings]="defaults.settings()">
        <ng-container ngProjectAs="[data-primary-description]">{{
          view().agentModel
        }}</ng-container>
        @if (defaults.utilityOverrides().length > 0) {
          <span data-utility-description>
            {{ "modelProviders.defaults.utilityOverridesTitle" | t }}
            @for (entry of defaults.utilityOverrides(); track entry.agentId) {
              <span class="override" [attr.data-agent-id]="entry.agentId"
                ><a [href]="agentPath(entry.agentId)" (click)="open($event, entry.agentId)">{{
                  entry.label
                }}</a
                >: {{ entry.text }}</span
              >
            }
            <span class="override">{{ "modelProviders.defaults.utilityOverridesOthers" | t }}</span>
          </span>
        }
        @if (defaults.message(); as message) {
          <app-provider-message data-settings-message [message]="message" />
        }
      </app-model-settings-rows>
    </app-settings-section>
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }

    .model-providers__catalog-progress {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
      align-items: center;
      color: var(--muted);
      font-size: var(--control-ui-text-xs);
    }

    .override {
      display: block;
      overflow-wrap: anywhere;
    }

    a {
      color: var(--link);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DefaultModelsSection {
  readonly view = input.required<ModelProvidersView>();

  private readonly navigation = inject(NavigationService);
  protected readonly defaults = createDefaultModels(this.view);

  protected agentPath(agentId: string): string {
    return pathForAgentPanel(agentId, null, this.navigation.basePath);
  }

  protected open(event: MouseEvent, agentId: string): void {
    handleNavigationClick(event, () => this.view().onOpenAgent(agentId));
  }
}
