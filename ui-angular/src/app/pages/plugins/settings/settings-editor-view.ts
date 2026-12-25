import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { resolveStructuredDraftInitialValue } from "@ui/components/config-form-structured-draft.ts";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { RetryAction } from "../../../shared/settings-kit/links";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsGroup } from "../../../shared/settings-kit/settings-section";
import { SettingsSkeleton } from "../../../shared/settings-kit/settings-status";
import { Button } from "../../../shared/ui/button";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { SearchField } from "../../../shared/ui/search-field";
import { PluginDetailBreadcrumb } from "../detail/breadcrumb";
import { PluginsPageService } from "../state/plugins-page.service";
import type { PluginsPageModel } from "../state/plugins-page-state";
import type { PluginsView } from "../state/plugins-view";
import type { AskAboutSetting, ResolveCredential } from "./setting-row";
import { PluginSettingsDraft } from "./settings-draft";
import { PluginSettingFields, PluginSettingsGroups } from "./settings-groups";

registerEnglishCatalog(registerPluginManagementEnglish);

/** The settings of one plugin: from its schema, what it may do in the host, and its accounts. */
@Component({
  selector: "openclaw-plugin-settings-editor",
  imports: [
    Button,
    InlineAlert,
    PluginDetailBreadcrumb,
    PluginSettingFields,
    PluginSettingsDraft,
    PluginSettingsGroups,
    RetryAction,
    SearchField,
    SettingsGroup,
    SettingsRow,
    SettingsSkeleton,
    TranslatePipe,
  ],
  template: `
    <section class="plugin-editor">
      <header class="plugin-editor__header">
        <app-plugin-detail-breadcrumb
          [name]="'pluginsPage.detailSettings' | t"
          [backHref]="detail.backHref()"
          [backLabel]="pluginName()"
          (back)="view().back()"
        />
      </header>
      @if (view().connectProvider(); as connect) {
        <section class="plugin-editor__section">
          <h2>{{ "pluginsPage.auth.accounts" | t }}</h2>
          <div class="plugin-editor__group">
            <app-settings-row info [label]="'routeTitles.modelProviders' | t">
              <button appButton type="button" kind="secondary" (click)="connect()">
                {{ "pluginsPage.auth.connect" | t }}
              </button>
            </app-settings-row>
          </div>
        </section>
      }
      <app-search-field
        class="plugin-editor__search"
        [label]="'pluginsPage.editor.search' | t"
        [query]="editor().query()"
        (queryChange)="editor().setQuery($event)"
      />
      @if (view().settingsError(); as error) {
        <app-inline-alert
          tone="danger"
          role="alert"
          [heading]="'pluginsPage.settingsUnavailableTitle' | t"
        >
          {{ error }}
          <app-retry-action data-alert-action (retry)="view().retryConfig('read')" />
        </app-inline-alert>
      }
      @if (editor().loading()) {
        <app-settings-group><app-settings-skeleton [rows]="2" /></app-settings-group>
      }
      @if (editor().params(); as params) {
        @if (draft(); as initialValue) {
          <app-plugin-settings-draft
            [params]="params"
            [identity]="identity()"
            [sourceIdentity]="params.value"
            [initialValue]="initialValue"
            [query]="editor().query()"
            [permissions]="editor().permissions()"
            [permissionsKnown]="editor().permissionsKnown()"
            [ask]="ask()"
            [resolveCredential]="credentials()"
          />
        } @else {
          <openclaw-plugin-settings-groups
            [params]="params"
            [query]="editor().query()"
            [permissions]="editor().permissions()"
            [permissionsKnown]="editor().permissionsKnown()"
            [ask]="ask()"
            [resolveCredential]="credentials()"
          />
        }
      } @else if (editor().permissions(); as permissions) {
        <section class="plugin-editor__section">
          <h2>{{ "pluginsPage.editor.permissions" | t }}</h2>
          <div class="plugin-editor__group">
            <app-plugin-setting-fields
              [fields]="permissions.fields"
              [loading]="permissions.loading"
              [ask]="ask()"
              [resolveCredential]="credentials()"
            />
          </div>
        </section>
      }
    </section>
  `,
  styleUrl: "./styles/settings-editor.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginSettingsEditor {
  readonly page = input.required<PluginsPageModel>();
  readonly view = input.required<PluginsView>();

  protected readonly detail = inject(PluginsPageService).detail;
  protected readonly editor = computed(() => this.view().settings);
  private readonly state = computed(() => this.page().read(), { equal: () => false });
  protected readonly pluginName = computed(() => {
    const { detail, result } = this.state();
    const id = detail?.pluginId ?? "";
    return result?.plugins.find((plugin) => plugin.id === id)?.name ?? id;
  });
  protected readonly identity = computed(() => JSON.stringify(this.editor().params()?.path));
  protected readonly draft = computed(() => {
    const params = this.editor().params();
    return params ? resolveStructuredDraftInitialValue(params) : undefined;
  });
  protected readonly ask = computed((): AskAboutSetting | undefined => {
    const ask = this.detail.ask();
    return ask && ((field) => void ask(field));
  });
  /** A new function after every change of the page, because what it returns depends on the state. */
  protected readonly credentials = computed((): ResolveCredential => {
    this.state();
    const { resolveCredential } = this.page().settings;
    return (field) => resolveCredential(field);
  });
}
