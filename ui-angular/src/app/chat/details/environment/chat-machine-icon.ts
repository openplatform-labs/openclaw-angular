import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import type { ChatMachinePresentation } from "../../header/menu/machine-presentation";

/** A server or a computer, with a dot for its connection while the session runs on it. */
@Component({
  selector: "span[appMachineIcon]",
  imports: [IconDirective],
  template: `
    <svg [appIcon]="icon()"></svg>
    @if (connection()) {
      <i aria-hidden="true"></i>
    }
  `,
  host: {
    class: "chat-environment-desktop__machine-icon",
    "[attr.data-connection]": "connection() ?? null",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MachineIcon {
  readonly machine = input.required<ChatMachinePresentation | null>({ alias: "appMachineIcon" });

  protected readonly icon = computed(() =>
    this.machine()?.machineIcon === "cloud" ? iconData.server : iconData.monitor,
  );
  protected readonly connection = computed(() => {
    const machine = this.machine();
    return machine?.placementState === "active"
      ? machine.deviceOffline
        ? "offline"
        : "available"
      : undefined;
  });
}
