import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { asNullableRecord } from "@openclaw/normalization-core/record-coerce";
import { analyzeConfigSchema } from "@ui/components/config-form.analyze.ts";
import type { ConfigNodeRenderParams } from "@ui/components/config-form.node.shared.ts";
import { type JsonSchema, schemaType } from "@ui/components/config-form.shared.ts";
import { formatChannelExtraValue, resolveChannelConfigValue } from "@ui/lib/channels/index.ts";
import { humanize, localizedHintForPath } from "@ui/lib/config-form-utils.ts";
import { settingsDraftFor } from "@ui/lib/config/settings-drafts.ts";
import { storedSecretSource } from "@ui/lib/config/stored-secret-source.ts";
import { applyChannelConfigEdits } from "@ui/pages/channels/channel-config-draft.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { ConfigTierGroups } from "../../../shared/config-form/config-tier-groups";
import { SettingsEmpty, SettingsSkeleton } from "../../../shared/settings-kit/settings-status";
import type { ChannelsProps } from "../state/channel-props";

/** Shown as text when the schema of the channel does not know them. */
const EXTRA_FIELDS = ["groupPolicy", "streamMode", "dmPolicy"] as const;

/** Lets the save button in the footer of the dialog submit the form in its body. */
export const channelConfigFormId = (channelId: string) => `channel-config-${channelId}`;

export function isSavingChannelConfig(channelId: string, view: ChannelsProps): boolean {
  return Boolean(
    view.savingChannel === channelId || view.mutationBusy?.config || view.config.configSaving,
  );
}

function resolveSchemaNode(schema: JsonSchema | null, path: string[]): JsonSchema | null {
  let current = schema;
  for (const key of path) {
    if (!current || schemaType(current) !== "object") return null;
    const additional = current.additionalProperties;
    current =
      current.properties?.[key] ||
      (additional && typeof additional === "object" ? additional : null);
  }
  return current;
}

export function channelConfigFieldLabel(view: ChannelsProps, path: Array<string | number>): string {
  const keys = path.filter((segment) => typeof segment === "string");
  return (
    localizedHintForPath(path, view.config.configUiHints)?.label ??
    resolveSchemaNode(asNullableRecord(view.config.configSchema), keys)?.title ??
    humanize(keys.at(-1) ?? "")
  );
}

/** The settings of a channel, drawn from the schema of the gateway. */
@Component({
  selector: "app-channel-config",
  imports: [ConfigTierGroups, SettingsEmpty, SettingsSkeleton, TranslatePipe],
  template: `
    @if (!view().canAdmin) {
      <app-settings-empty live [message]="'configView.readRestricted' | t" />
    } @else if (view().config.configSchemaLoading) {
      <app-settings-skeleton [label]="'channels.config.loadingSchema' | t" [rows]="2" />
    } @else {
      <form
        #form
        class="channels-detail__form"
        novalidate
        [id]="formId()"
        (submit)="save($event, form)"
      >
        @if (params(); as params) {
          <app-config-tier-groups
            [params]="params"
            [revealAdvanced]="view().showAdvancedSettings"
            (revealAdvancedChange)="view().onShowAdvancedSettings($event)"
          />
          @for (field of extraFields(); track field.name) {
            <div class="settings-row__desc">{{ field.name }}: {{ field.value }}</div>
          }
        } @else {
          <div class="settings-row__desc">
            {{
              (analysis().schema
                ? "channels.config.channelSchemaUnavailable"
                : "channels.config.schemaUnavailable"
              ) | t
            }}
          </div>
        }
      </form>
    }
  `,
  host: { "[style.display]": "'contents'" },
  styles: `
    form {
      display: grid;
      gap: var(--space-2);
      min-width: 0;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChannelConfig {
  readonly channelId = input.required<string>();
  readonly view = input.required<ChannelsProps>();

  protected readonly formId = computed(() => channelConfigFormId(this.channelId()));

  // The view is a new object after every change on the page. What the form is made of is taken from
  // it piece by piece, so that a list that refreshes beside it does not reset what is being typed.
  private readonly schema = computed(() => this.view().config.configSchema);
  private readonly hints = computed(() => this.view().config.configUiHints);
  private readonly saved = computed(() => this.view().config.configForm);
  private readonly snapshot = computed(() => this.view().config.configSnapshot);
  private readonly edits = computed(() =>
    settingsDraftFor(this.view().configEdits, this.channelId()),
  );
  private readonly disabled = computed(() => isSavingChannelConfig(this.channelId(), this.view()));

  protected readonly analysis = computed(() => analyzeConfigSchema(this.schema()));
  private readonly unsupported = computed(() => new Set(this.analysis().unsupportedPaths));
  private readonly path = computed(() => ["channels", this.channelId()]);
  private readonly node = computed(() => resolveSchemaNode(this.analysis().schema, this.path()));
  private readonly value = computed(() =>
    applyChannelConfigEdits(
      resolveChannelConfigValue(this.saved() ?? {}, this.channelId()),
      this.channelId(),
      this.edits() ?? [],
    ),
  );

  protected readonly params = computed((): ConfigNodeRenderParams | null => {
    const schema = this.node();
    const snapshot = this.snapshot();
    return (
      schema && {
        schema,
        value: this.value(),
        path: this.path(),
        hints: this.hints(),
        unsupported: this.unsupported(),
        disabled: this.disabled(),
        showLabel: false,
        maskSensitive: true,
        replaceStoredSecrets: { source: (path) => storedSecretSource(snapshot, path) },
        onPatch: (path, next) => this.view().onConfigPatch(this.channelId(), path, next),
      }
    );
  });
  protected readonly extraFields = computed(() => {
    const value = this.value();
    const known = this.node()?.properties;
    return EXTRA_FIELDS.filter((name) => name in value && !known?.[name]).map((name) => ({
      name,
      value: formatChannelExtraValue(value[name]),
    }));
  });

  protected save(event: Event, form: HTMLFormElement): void {
    event.preventDefault();
    if (form.reportValidity()) this.view().onConfigSave(this.channelId());
  }
}
