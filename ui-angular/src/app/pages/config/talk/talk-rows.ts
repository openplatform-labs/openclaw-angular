import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { asOptionalRecord } from "@openclaw/normalization-core/record-coerce";
import { configSettingId } from "@ui/lib/config-setting-id.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSelectRow } from "../../../shared/settings-kit/settings-select-row";
import { TalkField, type TalkNumberRange } from "./talk-field";
import { TALK_SETTINGS } from "./talk-settings";

/** A value of the configuration as text. Lists and groups have none. */
export const configText = (value: unknown): string =>
  typeof value === "string" || typeof value === "number" || typeof value === "boolean"
    ? String(value)
    : "";

export const configValue = (config: unknown, path: readonly string[]): unknown =>
  path.reduce<unknown>((node, key) => asOptionalRecord(node)?.[key], config);

/** One setting that is typed. Without text it goes back to the default. */
@Component({
  selector: "app-talk-input-row",
  imports: [SettingsRow, TalkField, TranslatePipe],
  template: `
    <app-settings-row
      [class.talk-number]="number()"
      [setting]="setting()"
      [label]="label()"
      [error]="field.rejected() ?? undefined"
    >
      <app-talk-field
        #field
        [label]="label()"
        [value]="text()"
        [number]="number()"
        [multiline]="multiline()"
        [placeholder]="'talkPage.revamp.defaultValue' | t"
        [disabled]="talk.busy()"
        (commit)="save($event)"
      />
    </app-settings-row>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TalkInputRow {
  readonly path = input.required<string[]>();
  readonly label = input.required<string>();
  readonly number = input<TalkNumberRange>();
  readonly multiline = input(false, { transform: flag });

  protected readonly talk = inject(TALK_SETTINGS);
  protected readonly setting = computed(() => configSettingId(this.path()));
  protected readonly text = computed(() =>
    configText(configValue(this.talk.config(), this.path())),
  );

  protected save(typed: string): void {
    const text = typed.trim();
    this.talk.write(this.path(), this.number() && text ? Number(text) : text);
  }
}

/** One setting with a few known values. An unknown one that is stored stays in the list. */
@Component({
  selector: "app-talk-choice-row",
  imports: [SettingsSelectRow],
  template: `
    <app-settings-select-row
      [setting]="setting()"
      [label]="label()"
      [options]="options()"
      [value]="value()"
      [disabled]="talk.busy()"
      (valueChange)="save($event)"
    />
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TalkChoiceRow {
  readonly path = input.required<string[]>();
  readonly label = input.required<string>();
  /** Leave it out for a switch with a default of its own: On, Off or neither. */
  readonly choices = input<readonly string[]>();

  protected readonly talk = inject(TALK_SETTINGS);
  protected readonly setting = computed(() => configSettingId(this.path()));
  protected readonly value = computed(() =>
    configText(configValue(this.talk.config(), this.path())),
  );
  protected readonly options = computed(() => {
    const value = this.value();
    const known = this.choices()?.map((choice) => ({ value: choice, label: choice })) ?? [
      { value: "true", label: t("talkPage.revamp.on") },
      { value: "false", label: t("talkPage.revamp.off") },
    ];
    return [
      { value: "", label: t("talkPage.revamp.defaultValue") },
      ...known,
      ...(value && !known.some((option) => option.value === value)
        ? [{ value, label: value }]
        : []),
    ];
  });

  protected save(value: string): void {
    this.talk.write(this.path(), value && !this.choices() ? value === "true" : value);
  }
}
