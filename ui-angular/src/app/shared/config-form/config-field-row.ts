import {
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  input,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { configSettingId, configSettingTitleId } from "@ui/lib/config-setting-id.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { flag } from "../carbon/carbon-element";
import { ConfigFieldHelp } from "./config-field-help";
import { configRowCopy } from "./field-copy";

registerEnglishCatalog(registerSettingsEnglish);

/** What a row says about its field. resolveConfigFieldPresentation() returns one. */
export interface ConfigField {
  readonly label: string;
  /** The label without the words that the heading above says already. */
  readonly title?: string;
  /** Makes the row a target of the settings search and of links. */
  readonly path?: Array<string | number>;
  readonly help?: string;
  readonly helpId?: string;
  readonly helpContext?: readonly string[];
  readonly showLabel: boolean;
  readonly required?: boolean;
  readonly usingDefault?: boolean;
  /** Controls of one width, below each other. */
  readonly placement?: "column";
}

/**
 * A row of the generated form. The control goes between the tags:
 *
 *     <app-config-field-row [field]="field()" [errorId]="errorId">
 *       <input class="settings-input" … />
 *     </app-config-field-row>
 *
 * With `errorId` the row keeps a line free for `errorElement`, which takes the place of the summary.
 */
@Component({
  selector: "app-config-field-row",
  imports: [ConfigFieldHelp, TranslatePipe],
  template: `
    @if (field().showLabel || unsupported()) {
      <div class="settings-row__text">
        @if (field().showLabel) {
          <span class="settings-row__title" [attr.id]="titleId()"
            ><span
              >{{ field().title ?? field().label }}
              @if (field().required) {
                <span class="settings-row__desc" aria-hidden="true">
                  · {{ "configForm.required" | t }}</span
                >
              }
            </span>
            @if (copy().hasHelp && field().path) {
              <app-config-field-help
                [label]="field().label"
                [help]="field().help"
                [context]="field().helpContext"
                [defaultValue]="defaultValue()"
              />
            }
          </span>
          @if (copy().summary || errorId()) {
            <span class="settings-row__notes" [class.cfg-notes--bare]="!copy().summary">
              @if (copy().summary) {
                <span class="settings-row__desc config-field__summary" [attr.id]="field().helpId">{{
                  copy().summary
                }}</span>
              }
              @if (errorId()) {
                <span #error class="cfg-field__error" role="alert" hidden [id]="errorId()"></span>
              }
            </span>
          }
        }
        @if (unsupported()) {
          <span class="settings-row__desc">
            @if (rawParts(); as parts) {
              {{ parts[0]
              }}<button
                type="button"
                class="config-field__raw-link"
                [textContent]="'configView.raw' | t"
                (click)="openRaw()"
              ></button
              >{{ parts[1] }}
            } @else {
              {{ onOpenRaw() ? unsupported() : ("configForm.editInAdvancedRaw" | t) }}
            }
          </span>
        }
      </div>
    }
    <div class="settings-row__control" [class.cfg-default-control]="field().usingDefault">
      @if (!field().showLabel && field().required) {
        <span class="settings-row__desc" aria-hidden="true">{{ "configForm.required" | t }}</span>
      }
      <ng-content />
      @if (!field().showLabel && errorId()) {
        <span #error class="cfg-field__error" role="alert" hidden [id]="errorId()"></span>
      }
    </div>
  `,
  styleUrls: ["../settings-kit/styles/row.css", "./styles/field.css", "./styles/row.css"],
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "settings-row",
    "[attr.id]": "settingId()",
    "[attr.data-settings-info]": 'settingId() ? null : ""',
    "[class.settings-row--stacked]": "stacked() || !(field().showLabel || unsupported())",
    "[class.settings-row--field]": 'field().placement === "column"',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfigFieldRow {
  readonly field = input.required<ConfigField>();
  readonly defaultValue = input<string>();
  /** The control stands below the text and takes the whole width. */
  readonly stacked = input(false, { transform: flag });
  /** Why there is no control for this setting. */
  readonly unsupported = input<string>();
  readonly onOpenRaw = input<() => void>();
  readonly errorId = input<string>();

  readonly errorElement = viewChild<ElementRef<HTMLElement>>("error");

  protected readonly copy = computed(() => {
    const { label, help, helpContext, showLabel } = this.field();
    return showLabel
      ? configRowCopy({
          label,
          help,
          context: helpContext,
          defaultValue: this.defaultValue(),
          width: this.stacked() ? "full" : "beside",
        })
      : { summary: "", hasHelp: false };
  });
  protected readonly settingId = computed(() => {
    const { path, showLabel } = this.field();
    return showLabel && path ? configSettingId(path) : undefined;
  });
  protected readonly titleId = computed(() => {
    const { path } = this.field();
    return this.settingId() && path ? configSettingTitleId(path) : undefined;
  });
  /** The text around the word that opens the raw editor. */
  protected readonly rawParts = computed(() => {
    const parts = this.onOpenRaw() ? this.unsupported()?.split(t("configView.raw")) : undefined;
    return parts?.length === 2 ? parts : null;
  });

  protected openRaw(): void {
    this.onOpenRaw()?.();
  }
}
