import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { DocsLink } from "../../../../shared/settings-kit/links";
import { SettingsGroup } from "../../../../shared/settings-kit/settings-section";
import { SettingsEmpty } from "../../../../shared/settings-kit/settings-status";
import { InlineAlert } from "../../../../shared/ui/inline-alert";
import { CloudEnvironmentsState } from "../../state/cloud-environments-state.service";
import { RepositoryList } from "./repository-list";
import { RepositorySheet } from "./repository-sheet";

/** The repositories with cloud environments and the details of the selected one. */
@Component({
  selector: "app-cloud-repositories",
  imports: [
    DocsLink,
    InlineAlert,
    NgTemplateOutlet,
    RepositoryList,
    RepositorySheet,
    SettingsEmpty,
    SettingsGroup,
    TranslatePipe,
  ],
  template: `
    <ng-template #messages>
      <div class="messages">
        @if (state.error(); as error) {
          <app-inline-alert tone="warning" role="alert">{{ error }}</app-inline-alert>
        }
        @if (state.notice(); as notice) {
          <app-inline-alert tone="info" role="status">{{ notice }}</app-inline-alert>
        }
      </div>
    </ng-template>
    @if (state.adminRequired()) {
      <app-settings-group>
        <app-settings-empty [message]="'cloudWorkersPage.environments.adminRequired' | t" />
      </app-settings-group>
    } @else if (state.visible()) {
      @if (!state.current()) {
        <ng-container [ngTemplateOutlet]="messages" />
      }
      <div class="messages">
        @for (environment of state.unreadable(); track environment.id) {
          <app-inline-alert tone="warning" role="alert">{{
            environment.label ?? environment.id
          }}</app-inline-alert>
        }
      </div>
      @if (state.repositories().length > 0) {
        <div class="cloud-environments">
          <app-cloud-repository-list />
          @if (state.current(); as sheet) {
            <!-- Below the buttons that caused it, so that they stay in their place. -->
            <app-cloud-repository-sheet [sheet]="sheet">
              <ng-container [ngTemplateOutlet]="messages" />
            </app-cloud-repository-sheet>
          } @else if (state.missing(); as repository) {
            <app-settings-group>
              <app-settings-empty
                live
                [message]="
                  'cloudWorkersPage.environments.repositoryUnavailable' | t: { repository }
                "
              />
            </app-settings-group>
          }
        </div>
      } @else if (state.empty()) {
        <app-settings-group>
          <app-settings-empty
            >{{ "cloudWorkersPage.environments.empty" | t }}
            <app-docs-link url="https://docs.openclaw.ai/gateway/cloud-workers">{{
              "cloudWorkersPage.environments.docs" | t
            }}</app-docs-link></app-settings-empty
          >
        </app-settings-group>
      }
    }
  `,
  styles: `
    :host {
      display: contents;
    }

    .messages {
      display: grid;
      gap: var(--space-2);

      &:empty {
        display: none;
      }
    }

    .cloud-environments {
      display: grid;
      grid-template-columns: minmax(200px, 1fr) minmax(0, 2fr);
      gap: 24px;
      align-items: start;
    }

    @media (max-width: 900px) {
      .cloud-environments {
        grid-template-columns: minmax(0, 1fr);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RepositoriesView {
  protected readonly state = inject(CloudEnvironmentsState);
}
