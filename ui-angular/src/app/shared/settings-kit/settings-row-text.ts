import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  ViewEncapsulation,
} from "@angular/core";
import checkmark from "@carbon/icons/es/checkmark--filled/16.js";
import locked from "@carbon/icons/es/locked/16.js";
import { registerSettingsSidebarEnglish } from "@ui/i18n/locales/en-settings-sidebar.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { IconDirective } from "../carbon/icon.directive";
import { Spinner } from "../ui/spinner";
import { SettingsRowInputs } from "./row-inputs";

registerEnglishCatalog(registerSettingsSidebarEnglish);

/**
 * The text side of every row. It also brings the styles of the rows, which are global: pages place
 * and restyle rows by their class names.
 */
@Component({
  selector: "app-settings-row-text",
  imports: [IconDirective, Spinner, TranslatePipe],
  template: `
    <span class="settings-row__title" [attr.id]="titleId()"
      >{{ row.label() }}<ng-content select="[data-row-label]" />
      @if (row.modified(); as modified) {
        <span class="settings-row__modified" [title]="modified"
          ><span class="sr-only">{{ modified }}</span></span
        >
      }
      @if (row.status(); as status) {
        <span class="settings-row__status" [attr.data-status]="status">
          @if (status === "saving") {
            <app-spinner [size]="14" />
          } @else {
            <svg [appIcon]="checkmark"></svg>
          }
        </span>
      }
    </span>
    <span class="settings-row__notes">
      <span class="settings-row__desc"
        >{{ row.description() }}<ng-content select="[data-row-description]"
      /></span>
      @if (row.error() !== undefined) {
        <span class="settings-row__error" role="alert">{{ row.error() }}</span>
      }
    </span>
    @if (reason(); as reason) {
      <span class="settings-row__locked"><svg [appIcon]="locked"></svg>{{ reason }}</span>
    }
    @if (row.status() !== undefined) {
      <span class="sr-only" role="status">{{ statusText() && (statusText()! | t) }}</span>
    }
  `,
  styleUrl: "./styles/row.css",
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "settings-row__text",
    "[class.settings-row__text--failed]": "row.error()",
    "[class.settings-row__text--tracked]": "row.status() !== undefined",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsRowText {
  protected readonly row = inject(SettingsRowInputs);
  protected readonly checkmark = checkmark;
  protected readonly locked = locked;
  protected readonly titleId = computed(() => {
    const setting = this.row.setting();
    return setting ? `${setting}-title` : null;
  });
  protected readonly reason = computed(() => {
    const readOnly = this.row.readOnly();
    return typeof readOnly === "string" ? readOnly : "";
  });
  protected readonly statusText = computed(() => {
    const status = this.row.status();
    if (!status) return "";
    return status === "saving" ? "configView.autoSaveSaving" : "configView.autoSaveSaved";
  });
}
