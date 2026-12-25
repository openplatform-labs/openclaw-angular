import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  viewChild,
  viewChildren,
} from "@angular/core";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import {
  SettingsSelect,
  type SettingsSelectOption,
} from "../../../shared/settings-kit/settings-select";
import { SettingsSelectRow } from "../../../shared/settings-kit/settings-select-row";
import { DeviceLanguages } from "./device-languages";

registerEnglishCatalog(registerSettingsEnglish);

/** What the app listens for. Draws nothing when the app has no languages to choose. */
@Component({
  selector: "app-voice-language-rows",
  imports: [CdsButton, SettingsRow, SettingsSelect, SettingsSelectRow, TranslatePipe],
  template: `
    @if (languages.selection(); as selection) {
      <app-settings-select-row
        setting="device.voice.locale.primary"
        [label]="'configPage.deviceTalk.primaryLanguage' | t"
        [options]="all()"
        [value]="selection.primary"
        (valueChange)="languages.setPrimary($event)"
      />
      <app-settings-row
        setting="device.voice.locale.additional"
        stacked
        [label]="'configPage.deviceTalk.additionalLanguages' | t"
      >
        <div class="languages">
          @if (added().length > 0) {
            <ul [attr.aria-label]="'configPage.deviceTalk.additionalLanguages' | t">
              @for (language of added(); track language.value) {
                <li>
                  <span>{{ language.label }}</span>
                  <cds-button
                    #removal
                    size="sm"
                    kind="ghost"
                    (click)="remove(language.value, $index)"
                    ><span aria-hidden="true">{{ "common.remove" | t }}</span
                    ><span class="sr-only">{{
                      "configPage.deviceTalk.removeLanguage" | t: { name: language.label }
                    }}</span></cds-button
                  >
                </li>
              }
            </ul>
          }
          <app-settings-select
            #adder
            [label]="'configPage.deviceTalk.addLanguage' | t"
            [options]="choices()"
            [value]="''"
            [accept]="add"
          />
        </div>
      </app-settings-row>
    }
  `,
  host: { "[style.display]": "'contents'" },
  styles: `
    .languages {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-2);
      justify-items: start;
      width: 100%;
    }

    ul {
      width: 100%;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    li {
      display: flex;
      gap: var(--space-3);
      align-items: center;
      justify-content: space-between;
      min-height: 40px;
      border-block-end: 1px solid var(--cds-border-subtle);
      font-size: var(--control-ui-text-sm);

      > span {
        min-width: 0;
        overflow-wrap: anywhere;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VoiceLanguageRows {
  protected readonly languages = inject(DeviceLanguages);
  private readonly injector = inject(Injector);
  private readonly adder = viewChild<SettingsSelect<string>>("adder");
  private readonly removals = viewChildren<string, ElementRef<HTMLElement>>("removal", {
    read: ElementRef,
  });

  protected readonly all = computed((): SettingsSelectOption[] =>
    (this.languages.selection()?.available ?? []).map(({ id, name }) => ({
      value: id,
      label: name,
    })),
  );
  protected readonly added = computed((): SettingsSelectOption[] =>
    (this.languages.selection()?.additional ?? []).map((id) => ({
      value: id,
      label: this.all().find(({ value }) => value === id)?.label ?? id,
    })),
  );
  protected readonly choices = computed((): SettingsSelectOption[] => {
    const selection = this.languages.selection();
    const taken = new Set([selection?.primary, ...(selection?.additional ?? [])]);
    return [
      { value: "", label: t("configPage.deviceTalk.addLanguage") },
      ...this.all().filter(({ value }) => !taken.has(value)),
    ];
  });

  /** The list only offers. What was chosen goes into the rows above it, and the list starts over. */
  protected readonly add = (id: string): boolean => {
    this.languages.add(id);
    return false;
  };

  /** The focus moves to the button that took the place, to the last one, or to the list. */
  protected remove(id: string, index: number): void {
    this.languages.remove(id);
    afterNextRender(
      () => {
        const buttons = this.removals();
        const next = buttons[Math.min(index, buttons.length - 1)];
        if (next) next.nativeElement.focus();
        else this.adder()?.focus();
      },
      { injector: this.injector },
    );
  }
}
