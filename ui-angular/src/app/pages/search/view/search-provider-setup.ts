import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { asNullableRecord } from "@openclaw/normalization-core/record-coerce";
import type { JsonSchema } from "@ui/lib/config-form-utils.ts";
import { configSettingId } from "@ui/lib/config-setting-id.ts";
import type { ConfigFieldFailureReporter } from "@ui/lib/config/config-gateway-operations.ts";
import { pluginConfigSchema } from "@ui/pages/plugins/settings-model.ts";
import { readConfigValue } from "@ui/pages/search/search-config.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { NavigationService } from "../../../core/routing/navigation.service";
import { ConfigNode } from "../../../shared/config-form/config-node";
import { LearnMoreLink } from "../../../shared/settings-kit/links";
import { SettingsNavRow } from "../../../shared/settings-kit/settings-nav-row";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { PluginCredentialField } from "../../plugins/credentials/credential-field";
import type { PluginCredentialEditorProps } from "../../plugins/state/settings-types";
import { searchConfigFields, searchFieldParams } from "../state/search-config-fields";
import { type ConfigPath, SearchPageStore, type SearchProvider } from "../state/search-page.store";

/** The credential field says what went wrong. An answer that is only late is no failure for it. */
function credentialFeedback(report: ConfigFieldFailureReporter): ConfigFieldFailureReporter {
  return (reason) => {
    if (reason !== "unconfirmed") report(reason);
    return false;
  };
}

/** The key and the settings of one search provider. */
@Component({
  selector: "app-search-provider-setup",
  imports: [
    ConfigNode,
    LearnMoreLink,
    PluginCredentialField,
    SettingsNavRow,
    SettingsRow,
    TranslatePipe,
  ],
  template: `
    @let shown = provider();
    @if (shown.credentialSource !== "missing" || !shown.credential) {
      <app-settings-row
        info
        [label]="'searchPage.configuration' | t"
        [description]="'searchPage.credentialSources.' + shown.credentialSource | t"
      />
    }
    @if (credential(); as credential) {
      <app-settings-row
        stacked="narrow"
        class="search-credential"
        [setting]="credential.setting"
        [label]="credential.props.descriptor.label"
      >
        <openclaw-plugin-credential-editor [credential]="credential.props" />
      </app-settings-row>
    }
    @for (field of fields(); track field.key) {
      <app-config-node [params]="field.params" />
    }
    <a
      appSettingsNavRow
      info
      [href]="pluginHref()"
      [label]="'searchPage.pluginSettings' | t"
      [description]="'searchPage.pluginSettingsHint' | t"
      (navigate)="store.openPlugin(shown.pluginId)"
    ></a>
    @if (shown.docsUrl; as url) {
      <app-settings-row info [label]="'searchPage.docs' | t">
        <app-learn-more-link [url]="url" />
      </app-settings-row>
    }
  `,
  styleUrl: "../search.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "search-setup" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SearchProviderSetup {
  protected readonly store = inject(SearchPageStore);
  readonly provider = input.required<SearchProvider>();

  private readonly navigation = inject(NavigationService);
  /** What is typed here belongs to this connection, also when the field is left after it is gone. */
  private readonly scope = this.store.scope();

  protected readonly pluginHref = computed(() =>
    this.navigation.href("plugin-settings", this.store.pluginLocation(this.provider().pluginId)),
  );
  private readonly schema = computed(() => {
    const { configPath, pluginId } = this.provider();
    if (!configPath.length) return null;
    return configPath
      .slice(4)
      .reduce<JsonSchema | null>(
        (node, key) => node?.properties?.[key] ?? null,
        pluginConfigSchema(this.store.schema().root, pluginId),
      );
  });
  protected readonly fields = computed(() => {
    const { configPath, credential } = this.provider();
    const credentialKey = credential && JSON.stringify(credential.path);
    return searchConfigFields(this.store, {
      schema: this.schema(),
      path: configPath,
      value: asNullableRecord(readConfigValue(this.store.config(), configPath)),
      commit: (path, value) => this.commit(path, value),
    })
      .map((field) => ({ key: JSON.stringify(field.path), params: searchFieldParams(field) }))
      .filter(({ key }) => key !== credentialKey);
  });
  protected readonly credential = computed(() => {
    const { credential: descriptor, pluginId } = this.provider();
    if (!descriptor) return null;
    const { path } = descriptor;
    const { store } = this;
    const state = store.runtimeState();
    const props: PluginCredentialEditorProps = {
      field: {
        path,
        value: readConfigValue(store.config(), path),
        disabled: !store.canEdit() || store.busy(),
      },
      descriptor,
      context: {
        pluginId,
        baseHash: state.configSnapshot?.hash ?? null,
        configState: state,
        gateway: this.gateway,
        canInspect: store.canEdit(),
        getPresentationLifetime: store.presentationLifetime,
        onCommit: (target, value, report) => this.commit(target, value, credentialFeedback(report)),
        onDiscard: (report) => store.discard(path, credentialFeedback(report)),
      },
    };
    return { setting: configSettingId(path), props };
  });
  private readonly gateway = ((page) => ({
    capture: page.capture,
    isCurrent: page.isCurrent,
    get epoch() {
      return page.epoch();
    },
    get connected() {
      return page.connected();
    },
    get client() {
      return page.client();
    },
  }))(this.store.gateway);

  /** Leaving a field also happens because another provider opens. That saves nothing. */
  private commit(
    path: ConfigPath,
    value: unknown,
    reportFailure?: ConfigFieldFailureReporter,
  ): Promise<boolean> {
    return this.provider().id === this.store.openProvider()
      ? this.store.patch(this.scope, path, value, reportFailure)
      : Promise.resolve(false);
  }
}
