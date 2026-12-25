import { ChangeDetectionStrategy, Component, inject, input } from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { NavigationService } from "../../../core/routing/navigation.service";
import {
  SettingsGroup,
  SettingsSectionHeader,
} from "../../../shared/settings-kit/settings-section";
import { SettingsEmpty } from "../../../shared/settings-kit/settings-status";
import { Button } from "../../../shared/ui/button";
import { RefreshButton } from "../../../shared/ui/refresh-button";
import { SearchField } from "../../../shared/ui/search-field";
import type { ModelProvidersView } from "../state/default-models";
import type { ModelProvidersPageState } from "../state/model-providers-page-state";
import { createProviderList } from "../state/providers-view";
import { ConnectedProvider } from "./connected-provider";
import { UnconnectedProvider } from "./unconnected-provider";

/** The providers that this gateway knows, with their accounts and keys. */
@Component({
  selector: "app-provider-access",
  imports: [
    Button,
    ConnectedProvider,
    RefreshButton,
    SearchField,
    SettingsEmpty,
    SettingsGroup,
    SettingsSectionHeader,
    TranslatePipe,
    UnconnectedProvider,
  ],
  template: `
    <app-settings-section-header
      [heading]="'modelProviders.accessTitle' | t"
      [description]="'modelProviders.accessDescription' | t: { agent: view().credentialAgentLabel }"
    >
      <a data-section-action appButton kind="ghost" data-app-route [href]="usagePath">{{
        "modelProviders.viewUsage" | t
      }}</a>
      <app-refresh-button
        data-section-action
        class="model-providers__refresh-button"
        [label]="'common.refresh' | t"
        [tooltip]="list.updated()"
        [busy]="view().refreshing"
        (refresh)="view().onRefresh()"
      />
    </app-settings-section-header>

    @if (list.searchable()) {
      <app-search-field
        class="model-providers__search"
        size="sm"
        [label]="'modelProviders.searchConnected' | t"
        [query]="list.search()"
        (queryChange)="list.setSearch($event)"
      />
    }

    <div class="model-providers__provider-list">
      @if (view().error; as error) {
        <app-settings-group>
          <div class="notice" role="alert">
            <div class="notice__text">
              <span>{{ "modelProviders.configUnavailable" | t }}</span>
              @if (error !== ("modelProviders.configUnavailable" | t)) {
                <span class="notice__detail">{{ error }}</span>
              }
            </div>
            <button
              appButton
              kind="tertiary"
              type="button"
              [attr.aria-label]="('common.retry' | t) + ': ' + ('modelProviders.accessTitle' | t)"
              [disabled]="view().refreshing"
              (click)="view().onRefresh()"
            >
              {{ "common.retry" | t }}
            </button>
          </div>
        </app-settings-group>
      }
      @if (view().providerUsageFailed) {
        <app-settings-group>
          <div class="notice" role="alert">{{ "usage.providerUsage.unavailable" | t }}</div>
        </app-settings-group>
      }
      @if (list.connected().length > 0) {
        <app-settings-group>
          <ul class="provider-list">
            @for (card of list.connected(); track card.id) {
              <li appConnectedProvider [card]="card" [page]="page()" [view]="view()"></li>
            }
          </ul>
        </app-settings-group>
      }
      @if (list.unconnected().length > 0) {
        <section class="provider-list__section">
          <h3>{{ "modelProviders.row.notConnected" | t }}</h3>
          <app-settings-group>
            <ul class="provider-list provider-list--quiet">
              @for (card of list.unconnected(); track card.id) {
                <li appUnconnectedProvider [card]="card" [page]="page()" [view]="view()"></li>
              }
            </ul>
          </app-settings-group>
        </section>
      }
      @if (list.noMatches()) {
        <app-settings-empty live [message]="'modelProviders.noMatches' | t" />
      }
    </div>
  `,
  host: { class: "settings-section" },
  styles: `
    .model-providers__search {
      margin-bottom: var(--space-3);
    }

    .model-providers__provider-list {
      display: grid;
      gap: calc(var(--space-3) * 1.5);
    }

    .provider-list {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      margin: 0;
      padding: 0;
      list-style: none;

      > li + li {
        border-top: 1px solid var(--cds-border-subtle);
      }
    }

    .provider-list__section {
      display: grid;
      gap: var(--space-2);
      margin-top: var(--space-2);
    }

    h3 {
      margin: 0;
      color: var(--text-strong);
      font-size: var(--control-ui-text-md);
      font-weight: 600;
    }

    .notice {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2) var(--space-3);
      align-items: center;
      justify-content: space-between;
      padding: var(--list-row-padding);
      color: var(--text-strong);
      font-size: var(--control-ui-text-md);
      overflow-wrap: anywhere;
    }

    .notice__text {
      display: grid;
      flex: 1 1 12rem;
      gap: 2px;
      min-width: 0;
    }

    .notice__detail {
      color: var(--muted);
      font-size: var(--control-ui-text-sm);
    }

    /* An account that is dragged is drawn above the card it belongs to. */
    :host ::ng-deep .settings-group:has(.model-providers__profile--dragging) {
      position: relative;
      z-index: 8;
      overflow: visible;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProviderAccess {
  readonly page = input.required<ModelProvidersPageState>();
  readonly view = input.required<ModelProvidersView>();

  protected readonly list = createProviderList(this.view);
  protected readonly usagePath = inject(NavigationService).href("usage");
}
