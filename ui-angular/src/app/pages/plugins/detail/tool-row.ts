import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { Button } from "../../../shared/ui/button";
import { iconFor } from "../../../shared/ui/icons";
import { Switch } from "../../../shared/ui/switch";
import type { PluginToolRow } from "../state/installed-plugins";
import { PluginCapabilityRow } from "./capability-section";

registerEnglishCatalog(registerPluginManagementEnglish);

/** A tool of the plugin. Where the visitor may block it, a switch and a button for its details. */
@Component({
  selector: "app-plugin-tool-row",
  imports: [Button, PluginCapabilityRow, Switch, TranslatePipe],
  template: `
    <app-plugin-capability-row
      [icon]="wrench"
      [name]="row().name"
      [description]="row().tool.description"
      [opens]="!row().access && hasDetails()"
      (open)="open.emit()"
    >
      @if (row().access; as access) {
        <span class="plugin-tool-row__actions" data-capability-trailing>
          @if (hasDetails()) {
            <button
              appButton
              type="button"
              kind="tertiary"
              [attr.aria-label]="'pluginsPage.toolDetailsFor' | t: { name: row().name }"
              (click)="open.emit()"
            >
              {{ "pluginsPage.toolDetails" | t }}
            </button>
          }
          @if (access.blockedByRule) {
            <span class="plugin-tool-row__blocked">{{ "pluginsPage.toolBlockedByRule" | t }}</span>
          } @else {
            <app-switch
              size="md"
              [label]="'pluginsPage.allowTool' | t: { name: row().name }"
              [checked]="access.allowed === true"
              [pending]="access.allowed === undefined && !failed()"
              [saving]="saving()"
              [disabled]="!canChange()"
              [accept]="request"
            />
          }
        </span>
      }
    </app-plugin-capability-row>
  `,
  styles: `
    :host {
      display: block;
    }

    .plugin-tool-row__actions {
      display: inline-flex;
      flex-wrap: wrap;
      gap: 6px 12px;
      align-items: center;
      justify-content: flex-end;
    }

    .plugin-tool-row__blocked {
      color: var(--muted);
      font-size: var(--control-ui-text-sm);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginToolRowView {
  readonly row = input.required<PluginToolRow>();
  readonly canChange = input(false, { transform: flag });
  readonly saving = input(false, { transform: flag });
  /** The rules could not be read, so their switches stop waiting for them. */
  readonly failed = input(false, { transform: flag });
  readonly open = output();
  readonly allow = output<boolean>();

  protected readonly wrench = iconFor("wrench");
  protected readonly hasDetails = computed(() => {
    const { description, parameters } = this.row().tool;
    return Boolean(description?.trim() || parameters?.length);
  });
  /** The switch moves when the rule is saved. */
  protected readonly request = (allowed: boolean): boolean => {
    this.allow.emit(allowed);
    return false;
  };
}
