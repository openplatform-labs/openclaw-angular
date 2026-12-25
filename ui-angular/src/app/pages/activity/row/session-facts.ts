import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import { sessionMachineParts } from "@ui/components/session-machine.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";
import { sessionFacts, type SessionFact } from "../../sessions/list/session-row-model";

/**
 * The facts of a row without its branch, which the branch and pull requests show themselves. A
 * session on a cloud worker also names its environment and machine.
 */
export function activitySessionFacts(row: GatewaySessionRow): SessionFact[] {
  const others = sessionFacts(row).filter((fact) => fact.key !== "branch");
  const { placement } = row;
  if (
    !placement ||
    placement.state === "local" ||
    placement.state === "requested" ||
    placement.state === "reclaimed"
  ) {
    return others;
  }
  const environment: SessionFact = {
    key: "environment",
    text:
      [placement.providerId, placement.profileId].filter(Boolean).join(" · ") ||
      t("sessionsView.cloudWorkerPlacement", { state: placement.state }),
    icon: "globe",
  };
  const machine = sessionMachineParts(placement.machine).filter(Boolean).join(" · ");
  const host = others.some((fact) => fact.key === "host");
  return [
    ...others.filter((fact) => fact.key === "group"),
    environment,
    ...(machine && !host ? [{ key: "machine", text: machine, icon: "server" as const }] : []),
    ...others.filter((fact) => fact.key !== "group"),
  ];
}

@Component({
  selector: "app-activity-session-facts",
  imports: [IconDirective],
  template: `
    @for (fact of facts(); track fact.key) {
      <span class="session-row__fact" [class.session-row__fact--mono]="fact.mono">
        @if (fact.icon; as icon) {
          <svg [appIcon]="iconFor(icon)"></svg>
        }
        {{ fact.text }}
      </span>
    }
    <ng-content />
  `,
  host: { class: "session-row__facts" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ActivitySessionFacts {
  readonly facts = input.required<readonly SessionFact[]>();
  protected readonly iconFor = iconFor;
}
