import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Tooltip, type TooltipOptions } from "../../../shared/floating/tooltip.directive";
import { iconFor } from "../../../shared/ui/icons";
import { HostedReason } from "../pickers/environment-card";
import { createHostedReasonScroll } from "../places/picker-navigation";
import type { PalettePlaceGroup } from "./palette-session-view";

/** A project on a machine. One that cannot be used stays in reach and says why. */
@Component({
  selector: "app-palette-place-choice",
  imports: [HostedReason, IconDirective, Tooltip],
  template: `
    @let target = machine();
    <div
      [appTooltip]="
        target.singleChoice ? (target.disabledReason ? hosted : null) : target.disabledReason
      "
      [appTooltipOptions]="reasonOptions"
      (keydown)="guide($event)"
    >
      <button
        type="button"
        class="palette-session-settings__row"
        data-settings-control
        [attr.data-machine]="target.id"
        [attr.data-project]="choice().id"
        [attr.aria-pressed]="selected()"
        [attr.aria-description]="target.disabledReason"
        [attr.aria-disabled]="target.disabledReason ? 'true' : null"
        [disabled]="locked()"
        (click)="chosen.emit()"
      >
        <span class="palette-session-settings__icon" aria-hidden="true">
          <svg [appIcon]="icon()"></svg>
        </span>
        <span class="palette-session-settings__label">{{ choice().label }}</span>
        <span class="palette-session-settings__check" aria-hidden="true">
          @if (selected()) {
            <svg [appIcon]="check"></svg>
          }
        </span>
      </button>
    </div>
    <ng-template #hosted>
      <span class="new-session-page__hosted-reason" [appHostedReason]="guidance">{{
        target.disabledReason
      }}</span>
    </ng-template>
  `,
  styleUrl: "../pickers/styles/environment-card.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PalettePlaceChoice {
  readonly machine = input.required<PalettePlaceGroup["machine"]>();
  readonly choice = input.required<PalettePlaceGroup["choices"][number]>();
  readonly selected = input(false);
  readonly locked = input(false);
  readonly chosen = output();

  protected readonly check = iconFor("check");
  protected readonly guidance = createHostedReasonScroll();
  protected readonly reasonOptions: TooltipOptions = {
    class: "palette-session-settings__reason",
    placement: "right-start",
    openOnClick: true,
    // The row has the reason as its description.
    describe: false,
  };
  protected readonly icon = computed(() =>
    iconFor(
      this.machine().disabledReason ? "alertTriangle" : this.choice().id ? "gitBranch" : "folder",
    ),
  );

  protected guide(event: KeyboardEvent): void {
    if (this.machine().singleChoice) {
      this.guidance.keydown(event);
    }
  }
}
