import { ChangeDetectionStrategy, Component, computed } from "@angular/core";
import { asNullableRecord } from "@openclaw/normalization-core/record-coerce";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { APPEARANCE_SETTINGS_TARGET_IDS } from "@ui/pages/config/route-data.ts";
import { pluginConfigSchema, pluginEntryValue } from "@ui/pages/plugins/settings-model.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { ProviderIcon } from "../../../shared/model/provider-icon";
import { RetryAction } from "../../../shared/settings-kit/links";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsGroup, SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsSkeleton } from "../../../shared/settings-kit/settings-status";
import { SettingsToggleRow } from "../../../shared/settings-kit/settings-toggle-row";
import { Button } from "../../../shared/ui/button";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { createConfigReadState } from "../shell/config-readiness";
import { asConfigSchema } from "../shell/config-schema";
import { createReadView } from "../shell/read-view";
import {
  sessionSourcePresentations,
  type SessionSourcePresentation,
} from "../shell/session-source-presentation";
import { injectConfigProps } from "./config-props";
import { ConfigReadNotice } from "./config-read-notice";

registerEnglishCatalog(registerSettingsEnglish);

/** The coding apps whose sessions the sidebar shows, one switch for each installed plugin. */
@Component({
  selector: "app-session-sources",
  imports: [
    Button,
    ConfigReadNotice,
    InlineAlert,
    ProviderIcon,
    RetryAction,
    SettingsGroup,
    SettingsRow,
    SettingsSection,
    SettingsSkeleton,
    SettingsToggleRow,
    TranslatePipe,
  ],
  template: `
    <app-settings-section
      [id]="id"
      [heading]="'configView.sessionSources.title' | t"
      [description]="view().kind === 'sources' ? ('configView.sessionSources.hint' | t) : null"
    >
      @if (props().pluginsHref && props().configReadAccess !== "denied") {
        <a
          data-section-action
          appButton
          kind="tertiary"
          data-app-route
          [href]="props().pluginsHref"
          >{{ "configView.sessionSources.managePlugins" | t }}</a
        >
      }
      @if (schemaFailure(); as failure) {
        <app-inline-alert data-section-notice tone="danger">
          {{ failure.message }}
          @if (failure.retry; as retry) {
            <app-retry-action data-alert-action (retry)="retry()" />
          }
        </app-inline-alert>
      }
      @let current = view();
      <ng-container ngProjectAs="[data-section-footer]">
        @switch (current.kind) {
          @case ("read") {
            <app-config-read-notice [state]="read()" />
          }
          @case ("loading") {
            <app-settings-skeleton [rows]="2" />
          }
          @case ("message") {
            <p class="settings-section__desc">{{ current.message }}</p>
          }
          @case ("sources") {
            <app-settings-group>
              @for (source of current.sources; track source.pluginId) {
                @if (source.available) {
                  <app-settings-toggle-row
                    [setting]="source.setting"
                    [label]="source.labelKey | t"
                    [description]="source.description"
                    [checked]="source.checked"
                    [pending]="source.pending"
                    [disabled]="source.disabled"
                    (checkedChange)="store(source, $event)"
                  >
                    <app-provider-icon
                      data-row-icon
                      class="session-source__icon"
                      [provider]="source.icon"
                      [size]="20"
                    />
                  </app-settings-toggle-row>
                } @else {
                  <app-settings-row
                    info
                    [label]="source.labelKey | t"
                    [description]="source.description"
                  />
                }
              }
            </app-settings-group>
            <p class="settings-section__desc settings-section__scope">
              {{ "configView.sessionSources.scope" | t }}
            </p>
          }
        }
      </ng-container>
    </app-settings-section>
  `,
  host: {
    "[style.display]": "'block'",
    "(focusin)": "props().onAppearanceDataNeeded()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionSources {
  protected readonly props = injectConfigProps();
  protected readonly id = APPEARANCE_SETTINGS_TARGET_IDS.sessionSources;
  protected readonly read = createConfigReadState(
    this.props,
    () =>
      this.props().configReadAccess !== "denied" &&
      (this.props().configLoaded || this.props().loading),
  );
  private readonly schemaRead = createReadView(
    () => this.props().schemaRead,
    (read) => read,
  );

  protected readonly view = computed(() => this.resolve());
  protected readonly schemaFailure = computed(() => {
    const { configLoaded, onRetrySchema, schema } = this.props();
    const { kind } = this.view();
    if ((kind !== "sources" && kind !== "message") || !configLoaded || schema) {
      return null;
    }
    const { error, value } = this.schemaRead();
    if (value?.ok === false) {
      return {
        message: formatUiError(new Error(value.error)),
        retry: value.denied ? null : onRetrySchema,
      };
    }
    return error === undefined ? null : { message: formatUiError(error), retry: onRetrySchema };
  });

  protected store(source: SessionSourcePresentation, enabled: boolean): void {
    this.props().onFormPatch(
      ["plugins", "entries", source.pluginId, "config", source.key, "enabled"],
      enabled,
    );
  }

  private resolve() {
    const props = this.props();
    if (!props.appearanceDataRequested && props.configReadAccess !== "denied") {
      return { kind: "none" } as const;
    }
    if (this.read().kind !== "ready") {
      return { kind: "read" } as const;
    }
    const { error, pending, value: installed } = props.sessionSourcePlugins;
    if (pending) {
      return { kind: "loading" } as const;
    }
    if (error !== undefined || !installed) {
      return { kind: "message", message: t("configView.sessionSources.unavailable") } as const;
    }
    const sources = sessionSourcePresentations.filter(({ pluginId }) => installed.has(pluginId));
    return sources.length > 0
      ? ({ kind: "sources", sources: sources.map((source) => this.describe(source)) } as const)
      : ({ kind: "message", message: t("configView.sessionSources.empty") } as const);
  }

  private describe(source: SessionSourcePresentation) {
    const props = this.props();
    const enabledSchema = pluginConfigSchema(asConfigSchema(props.schema), source.pluginId)
      ?.properties?.[source.key]?.properties?.["enabled"];
    const config = asNullableRecord(pluginEntryValue(props.formValue, source.pluginId).config);
    const preference = asNullableRecord(config?.[source.key])?.["enabled"];
    const chosen = typeof preference === "boolean";
    return {
      ...source,
      setting: `appearance.sessionSources.${source.pluginId}` as const,
      /** Without a schema and a stored value there is nothing to switch. */
      available:
        !props.configLoaded || props.schemaLoading || chosen || enabledSchema !== undefined,
      description: enabledSchema
        ? t("configView.sessionSources.sourceHint", { plugin: source.plugin })
        : t(props.schemaLoading ? "common.loading" : "configView.sessionSources.unavailable"),
      pending: !props.configLoaded || (!chosen && !enabledSchema),
      checked: chosen ? preference : enabledSchema?.default === true,
      disabled:
        !enabledSchema ||
        !props.connected ||
        !props.configLoaded ||
        !props.formValue ||
        !props.mutationAllowed ||
        props.loading ||
        props.schemaLoading ||
        props.saving ||
        props.applying ||
        props.updating ||
        props.rawDraftPending,
    };
  }
}
