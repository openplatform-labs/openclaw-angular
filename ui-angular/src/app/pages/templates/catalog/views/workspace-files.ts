import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import { registerTemplatesEnglish } from "@ui/i18n/locales/en-templates.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../../shared/carbon/icon.directive";
import { Tooltip } from "../../../../shared/floating/tooltip.directive";
import { IconButton } from "../../../../shared/ui/icon-button";
import { iconFor } from "../../../../shared/ui/icons";
import { PluginCapabilitySection } from "../../../plugins/detail/capability-section";
import type { templateWorkspaceFiles } from "../template-workspace-files";

registerEnglishCatalog(registerTemplatesEnglish);

/** The files with a role in the workspace of an agent, and the way to all others. */
@Component({
  selector: "app-template-workspace-files",
  imports: [IconButton, IconDirective, PluginCapabilitySection, Tooltip, TranslatePipe],
  template: `
    @if (files().documents.length > 0 || files().viewAll) {
      <app-plugin-capability-section [heading]="'templatesCatalog.workspaceFiles' | t">
        @for (file of files().documents; track file.name) {
          <div class="settings-row templates-workspace-file">
            <span class="plugin-capability__icon" aria-hidden="true">
              <svg [appIcon]="icon(file.icon)"></svg>
            </span>
            <div class="settings-row__text">
              <div class="templates-workspace-file__title">
                <button
                  type="button"
                  class="templates-workspace-file__open"
                  (click)="open.emit(file.name)"
                >
                  <span class="settings-row__title">{{ file.name }}</span>
                </button>
                <button
                  appIconButton
                  class="templates-workspace-file__info"
                  [icon]="info"
                  [size]="28"
                  [label]="file.aboutLabel"
                  [tooltip]="false"
                  [appTooltip]="file.purpose"
                  [appTooltipOptions]="{ openOnClick: true }"
                ></button>
              </div>
              @if (file.excerpt) {
                <span class="settings-row__desc">{{ file.excerpt }}</span>
              }
            </div>
            <span class="settings-row__control" aria-hidden="true">
              <span class="settings-row__chevron"><svg [appIcon]="chevron"></svg></span>
            </span>
          </div>
        }
        @if (files().viewAll) {
          <div class="settings-row templates-workspace-file templates-workspace-file--all">
            <span class="plugin-capability__icon" aria-hidden="true">
              <svg [appIcon]="folder"></svg>
            </span>
            <div class="settings-row__text">
              <button
                type="button"
                class="templates-workspace-file__open"
                (click)="open.emit(undefined)"
              >
                <span class="settings-row__title">{{ "templatesCatalog.viewAll" | t }}</span>
              </button>
            </div>
            <span class="settings-row__control" aria-hidden="true">
              <span class="settings-row__chevron"><svg [appIcon]="chevron"></svg></span>
            </span>
          </div>
        }
      </app-plugin-capability-section>
    }
  `,
  styleUrls: [
    "../../../../shared/settings-kit/styles/row.css",
    "../../../plugins/detail/styles/capabilities.css",
    "./workspace-files.css",
  ],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TemplateWorkspaceFilesView {
  readonly files = input.required<ReturnType<typeof templateWorkspaceFiles>>();
  /** The name of a file, or undefined for the list of all files. */
  readonly open = output<string | undefined>();

  protected readonly icon = iconFor;
  protected readonly info = iconFor("info");
  protected readonly folder = iconFor("folder");
  protected readonly chevron = iconFor("chevronRight");
}
