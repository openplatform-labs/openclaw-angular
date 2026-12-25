import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import type { IconData } from "@ui/components/icon-data-types.ts";
import { flag } from "../../../shared/carbon/carbon-element";
import { IconDirective, type CarbonIcon } from "../../../shared/carbon/icon.directive";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { iconFor } from "../../../shared/ui/icons";

/**
 * One thing that a package contains. It is a button when it `opens` something, and shows
 * `[data-capability-details]` below itself when it `discloses` them.
 *
 *     <app-plugin-capability-row [icon]="wrench" [name]="tool.name" [description]="…" opens (open)="…">
 *       <app-switch data-capability-trailing … />
 *     </app-plugin-capability-row>
 *
 * Pictures go into `[data-capability-icon]`, markup for the name into `[data-capability-name]`.
 */
@Component({
  selector: "app-plugin-capability-row",
  imports: [IconDirective, NgTemplateOutlet],
  template: `
    @if (discloses()) {
      <details class="plugin-capability__disclosure">
        <summary class="settings-row settings-row--nav">
          <ng-container [ngTemplateOutlet]="content" />
        </summary>
        <div class="plugin-capability__details">
          <ng-content select="[data-capability-details]" />
        </div>
      </details>
    } @else if (opens()) {
      <button type="button" class="settings-row settings-row--nav" (click)="open.emit()">
        <ng-container [ngTemplateOutlet]="content" />
      </button>
    } @else {
      <div class="settings-row"><ng-container [ngTemplateOutlet]="content" /></div>
    }
    <ng-template #content>
      <span class="plugin-capability__icon" aria-hidden="true">
        @if (icon(); as icon) {
          <svg [appIcon]="icon"></svg>
        }
        <ng-content select="[data-capability-icon]" />
      </span>
      <span class="settings-row__text">
        <span class="settings-row__title"
          >{{ name() }}<ng-content select="[data-capability-name]"
        /></span>
        @if (description()) {
          <span class="settings-row__desc">{{ description() }}</span>
        }
      </span>
      <span class="settings-row__control"
        ><ng-content select="[data-capability-trailing]" />
        @if (opens() || discloses()) {
          <span class="settings-row__chevron"><svg [appIcon]="chevron"></svg></span>
        }
      </span>
    </ng-template>
  `,
  styleUrls: ["../../../shared/settings-kit/styles/row.css", "./styles/capabilities.css"],
  encapsulation: ViewEncapsulation.None,
  host: { class: "plugin-capability", "data-settings-info": "" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginCapabilityRow {
  readonly icon = input<CarbonIcon | IconData | null>();
  readonly name = input("");
  readonly description = input<string>();
  readonly opens = input(false, { transform: flag });
  readonly discloses = input(false, { transform: flag });
  readonly open = output();

  protected readonly chevron = iconFor("chevronRight");
}

/** A heading with the rows of one kind of content. Leave it out when there are no rows. */
@Component({
  selector: "app-plugin-capability-section",
  imports: [SettingsSection],
  template: `
    <app-settings-section [heading]="heading()" [description]="description()">
      <ng-content />
    </app-settings-section>
  `,
  styleUrl: "./styles/capabilities.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "plugin-capabilities" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginCapabilitySection {
  readonly heading = input.required<string>();
  readonly description = input<string>();
}
