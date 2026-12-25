import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { MenuHeading } from "../../../shared/floating/menu-heading";
import { connectDeviceIcon } from "./picker-icons";

/** A title in the environment picker, with a button that adds to its rows. */
@Component({
  selector: "app-environment-heading",
  imports: [IconDirective, MenuHeading, TranslatePipe],
  template: `
    <app-menu-heading class="new-session-page__environment-heading" [label]="label()">
      @if (offered()) {
        <button
          type="button"
          class="oc-menu-heading__action"
          [attr.data-action]="action()"
          [attr.aria-label]="name() | t"
          [disabled]="disabled()"
          (click)="act.emit()"
        >
          <svg [appIcon]="icon"></svg>
        </button>
      }
    </app-menu-heading>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EnvironmentHeading {
  readonly label = input.required<string>();
  readonly action = input.required<"connect-machine" | "manage-cloud-workers">();
  /** Shows the button. */
  readonly offered = input(false);
  readonly disabled = input(false);
  readonly act = output();
  protected readonly icon = connectDeviceIcon;
  protected readonly name = computed(() =>
    this.action() === "connect-machine"
      ? "newSession.connectMachine"
      : "newSession.manageCloudWorkers",
  );
}
