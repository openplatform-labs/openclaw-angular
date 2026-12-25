import { NgTemplateOutlet } from "@angular/common";
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DOCUMENT,
  inject,
  input,
  signal,
} from "@angular/core";
import { MODEL_SETTINGS_TARGET_IDS } from "@ui/pages/config/route-data.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsPage } from "../../../shared/settings-kit/settings-page";
import { SettingsSkeleton } from "../../../shared/settings-kit/settings-status";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { InstalledAgentsSection } from "../local/installed-agents-section";
import { ModelDownload } from "../local/model-download";
import { LoginDialogs } from "../login/login-dialogs";
import { DiscoveryDialog } from "../setup/discovery-dialog";
import { FirstRunSetup } from "../setup/first-run-setup";
import type { ModelProvidersView } from "../state/default-models";
import type { ModelProvidersPageState } from "../state/model-providers-page-state";
import { createProvidersLayout } from "../state/providers-view";
import { AccountRecovery } from "./account-recovery";
import { DefaultModelsSection } from "./default-models-section";
import { KeyDialog } from "./key-dialog";
import { ProviderAccess } from "./provider-access";
import { ProviderCatalog } from "./provider-catalog";
import { ProviderMessage } from "./provider-message";

/** The page below its title, for the settings or for the first run. */
@Component({
  selector: "app-providers-body",
  imports: [
    AccountRecovery,
    DefaultModelsSection,
    DiscoveryDialog,
    FirstRunSetup,
    InlineAlert,
    InstalledAgentsSection,
    KeyDialog,
    LoginDialogs,
    ModelDownload,
    NgTemplateOutlet,
    ProviderAccess,
    ProviderCatalog,
    ProviderMessage,
    SettingsPage,
    SettingsSkeleton,
    TranslatePipe,
  ],
  template: `
    <app-provider-message [message]="view().loginMessage" />
    <app-settings-page>
      <app-account-recovery [login]="page().login" />
      @if (view().firstRun) {
        <app-first-run-setup [page]="page()" [view]="view()" />
      }
      @if (layout.signedInNoModels()) {
        <app-inline-alert tone="warning" role="status" data-model-readiness="no-models">{{
          "modelProviders.readiness.signedInNoModels" | t
        }}</app-inline-alert>
      }
      @if (layout.defaults() === "above") {
        <ng-container [ngTemplateOutlet]="defaults" />
      }
      @if (layout.first() === undefined) {
        <app-settings-skeleton class="model-providers__loading" [rows]="2" />
      }
      @for (section of layout.sections(); track section) {
        @if (section === "catalog") {
          <app-provider-catalog
            [page]="page()"
            [view]="view()"
            [first]="layout.first() === true"
            [connected]="layout.connected()"
            [disabled]="layout.catalogDisabled()"
          />
        } @else {
          @if (view().loading && layout.first() === false) {
            <app-settings-skeleton [rows]="2" />
          }
          @if (layout.showProviders()) {
            <div class="target" [id]="targets.providers">
              <app-provider-access [page]="page()" [view]="view()" />
            </div>
          }
          @if (view().installedAgentsAvailable) {
            <app-installed-agents-section [agents]="page().installedAgents" />
          }
          @if (page().modelPull.state().available) {
            <app-model-download [pull]="page().modelPull" />
          }
          @if (layout.defaults() === "below") {
            <ng-container [ngTemplateOutlet]="defaults" />
          }
        }
      }
      @if (layout.first() !== undefined && view().providerUsageStalled) {
        <app-inline-alert tone="warning" role="status">{{
          "usage.providerUsage.stalled" | t
        }}</app-inline-alert>
      }
    </app-settings-page>

    <ng-template #defaults>
      <div class="target" [id]="targets.behavior">
        <app-default-models-section [view]="view()" />
      </div>
    </ng-template>

    @defer (when view().addProviderOpen) {
      <app-key-dialog [view]="view()" />
    } @error {
      <app-inline-alert tone="danger">{{ "lazyView.genericSubtitle" | t }}</app-inline-alert>
    }
    @defer (when signingIn()) {
      <app-login-dialogs [login]="page().login" [opener]="opener()" />
    } @error {
      <app-inline-alert tone="danger">{{ "lazyView.genericSubtitle" | t }}</app-inline-alert>
    }
    @if (page().discovery.opened(); as owner) {
      <app-discovery-dialog [page]="page()" [view]="view()" [owner]="owner" />
    }
  `,
  styles: `
    :host {
      display: contents;
    }

    app-provider-message {
      margin-block-end: var(--space-4);
    }

    .target {
      min-width: 0;
      scroll-margin-block-start: var(--space-4);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProvidersBody {
  readonly page = input.required<ModelProvidersPageState>();
  readonly view = input.required<ModelProvidersView>();

  protected readonly targets = MODEL_SETTINGS_TARGET_IDS;
  protected readonly layout = createProvidersLayout(this.view, {
    firstRunUnresolved: () => this.page().setup.state().unresolved,
  });
  protected readonly signingIn = computed(() => {
    const { login } = this.page();
    const { state, admissionPending } = login.wizardViewProps;
    return login.picker() !== null || state.phase !== "idle" || admissionPending === true;
  });
  /** Turned off while someone signs in, so it no longer has the focus when a dialog opens. */
  protected readonly opener = signal<HTMLElement | null>(null);

  constructor() {
    const document = inject(DOCUMENT);
    afterRenderEffect({
      earlyRead: () => {
        if (!this.signingIn()) return;
        const { activeElement, body } = document;
        this.opener.set(
          activeElement instanceof HTMLElement && activeElement !== body ? activeElement : null,
        );
      },
    });
  }
}
