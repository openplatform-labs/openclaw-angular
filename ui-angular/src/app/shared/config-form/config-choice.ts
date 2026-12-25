import { ChangeDetectionStrategy, Component, computed, input, linkedSignal } from "@angular/core";
import { configValuesEqual } from "@ui/components/config-form.constraints.ts";
import {
  configEnumOptionLabel,
  type ConfigNodeRenderParams,
  resolveConfigFieldPresentation,
} from "@ui/components/config-form.node.shared.ts";
import { hintForPath } from "@ui/components/config-form.shared.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { SettingsSegmented } from "../settings-kit/settings-segmented";
import { SettingsSelect, type SettingsSelectOption } from "../settings-kit/settings-select";
import { ConfigFieldRow } from "./config-field-row";
import { configRowCopy, schemaDefaultValueText } from "./field-copy";

const UNSET = "__unset__";
const NULL = "__null__";

/** One of a few short values, all visible. Choosing the default again writes it down. */
@Component({
  selector: "app-config-segmented",
  imports: [ConfigFieldRow, SettingsSegmented],
  template: `
    <app-config-field-row [field]="field()" [defaultValue]="defaultText()">
      <app-settings-segmented
        [label]="field().label"
        [describedBy]="params().descriptionId"
        [required]="field().required"
        [options]="choices()"
        [disabled]="params().disabled"
        [accept]="choose"
        [(value)]="selection"
        (reselect)="chooseDefault($event)"
      />
    </app-config-field-row>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfigSegmented {
  readonly params = input.required<ConfigNodeRenderParams>();
  readonly options = input.required<readonly unknown[]>();

  protected readonly field = computed(() => resolveConfigFieldPresentation(this.params()));
  protected readonly defaultText = computed(() => schemaDefaultValueText(this.params().schema));
  protected readonly choices = computed(() =>
    this.options().map((option, index) => ({
      value: String(index),
      label: configEnumOptionLabel(option, this.options()),
    })),
  );
  protected readonly selection = linkedSignal(() => {
    const { schema, value } = this.params();
    const shown = value !== undefined ? value : schema.default;
    const index = this.options().findIndex((option) => configValuesEqual(option, shown));
    return index < 0 ? "" : String(index);
  });

  protected readonly choose = (index: string): boolean => {
    const option = this.options()[Number(index)];
    const { onPatch, path } = this.params();
    return option !== undefined && onPatch(path, option) !== false;
  };

  protected chooseDefault(index: string): void {
    const { disabled, schema, value } = this.params();
    if (value === undefined && schema.default !== undefined && !disabled) this.choose(index);
  }
}

/** One of several values, with entries for the default, for `null` and for no value. */
@Component({
  selector: "app-config-select",
  imports: [ConfigFieldRow, SettingsSelect],
  template: `
    <app-config-field-row [field]="field()" [defaultValue]="defaultText()">
      <app-settings-select
        [label]="name()"
        [required]="field().required"
        [options]="choices()"
        [disabled]="params().disabled"
        [accept]="choose"
        [(value)]="selection"
      />
    </app-config-field-row>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfigSelect {
  readonly params = input.required<ConfigNodeRenderParams>();
  readonly options = input.required<readonly unknown[]>();

  protected readonly field = computed(() => resolveConfigFieldPresentation(this.params()));
  protected readonly defaultText = computed(() => schemaDefaultValueText(this.params().schema));
  /** The list is inside the element, where no id of the page can describe it. */
  protected readonly name = computed(() => {
    const { help, label, required, showLabel } = this.field();
    return [
      label,
      required && t("configForm.required"),
      showLabel && configRowCopy({ label, help, width: "beside" }).summary,
    ]
      .filter(Boolean)
      .join(". ");
  });
  private readonly canSelectNull = computed(() => {
    const { schema } = this.params();
    return Boolean(schema.nullable && schema.enumIncludesNull);
  });
  private readonly selected = computed(() => {
    const { schema, value } = this.params();
    if (value === undefined && schema.default !== undefined) return UNSET;
    if (value === null && this.canSelectNull()) return NULL;
    const index = this.options().findIndex((option) => configValuesEqual(option, value));
    return index < 0 ? UNSET : String(index);
  });
  /** Follows the owner also when it answers a choice with the value it had before. */
  protected readonly selection = linkedSignal<ConfigNodeRenderParams, string>({
    source: this.params,
    computation: () => this.selected(),
  });
  protected readonly choices = computed((): SettingsSelectOption[] => {
    const { hints, isRequired, path, schema } = this.params();
    const options = this.options();
    return [
      {
        value: UNSET,
        disabled: isRequired === true && schema.default === undefined,
        label:
          schema.default !== undefined
            ? t(isRequired ? "configForm.defaultOption" : "configForm.useDefaultValue", {
                value: configEnumOptionLabel(schema.default, options),
              })
            : (hintForPath(path, hints)?.placeholder ?? t("configForm.select")),
      },
      ...(this.canSelectNull() ? [{ value: NULL, label: t("configForm.nullValue") }] : []),
      ...options.map((option, index) => ({
        value: String(index),
        label: configEnumOptionLabel(option, options),
      })),
    ];
  });

  protected readonly choose = (choice: string): boolean => {
    const { isRequired, onPatch, onRemove, path, schema } = this.params();
    if (choice !== UNSET) {
      return onPatch(path, choice === NULL ? null : this.options()[Number(choice)]) !== false;
    }
    if (isRequired) {
      return schema.default !== undefined && onPatch(path, schema.default) !== false;
    }
    return (onRemove ? onRemove(path) : onPatch(path, undefined)) !== false;
  };
}
