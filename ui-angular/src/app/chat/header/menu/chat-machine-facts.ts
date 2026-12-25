import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import type { IconName } from "@ui/components/icon-data.ts";
import { formatBytes } from "@ui/lib/agents/display.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";
import type { ChatMachinePresentation } from "./machine-presentation";

type Fact = { readonly label: string; readonly value: string | undefined; readonly icon: IconName };

/**
 * Provider, profile, state and free space of the computer that a session runs on. Draws nothing
 * without a fact. Source: ChatMachineFacts in chat-pane-placement.tsx.
 */
@Component({
  selector: "app-chat-machine-facts",
  imports: [IconDirective],
  template: `
    @if (facts().length) {
      <dl class="chat-pane__placement-facts">
        @for (fact of facts(); track fact.icon) {
          <div class="chat-pane__placement-fact">
            <dt>
              <span class="chat-pane__placement-fact-icon" aria-hidden="true">
                <svg [appIcon]="iconFor(fact.icon)"></svg>
              </span>
              {{ fact.label }}
            </dt>
            <dd>{{ fact.value }}</dd>
          </div>
        }
      </dl>
    }
  `,
  styleUrl: "./styles/placement-facts.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatMachineFacts {
  readonly view = input.required<ChatMachinePresentation>();
  /** Both groups without it. */
  readonly group = input<"configuration" | "state">();
  readonly includeId = input(false, { transform: booleanAttribute });

  protected readonly iconFor = iconFor;
  protected readonly facts = computed((): readonly Fact[] => {
    const view = this.view();
    const { environmentId } = view;
    const configuration: Fact[] = [
      {
        label: t("sessionsView.machineId"),
        value: this.includeId() && environmentId ? `…${environmentId.slice(-6)}` : undefined,
        icon: "hash",
      },
      { label: t("sessionsView.placementFactService"), value: view.providerId, icon: "server" },
      { label: t("sessionsView.placementFactProfile"), value: view.profileId, icon: "settings" },
      {
        label: t("sessionsView.placementFactInference"),
        value: view.inferenceWorker ? t("sessionsView.inferenceWorker") : undefined,
        icon: "cpu",
      },
    ];
    const state: Fact[] = [
      {
        label: t("sessionsView.placementFactState"),
        value:
          view.placementState === "local"
            ? undefined
            : `${view.placementState}${view.age ? ` · ${view.age}` : ""}`,
        icon: "activity",
      },
      {
        label: t("sessionsView.placementFactDisk"),
        value: view.diskSpace
          ? t("sessionsView.placementDiskFree", {
              free: formatBytes(view.diskSpace.availableBytes),
            })
          : undefined,
        icon: "archive",
      },
    ];
    const group = this.group();
    const facts =
      group === "configuration"
        ? configuration
        : group === "state"
          ? state
          : [...configuration, ...state];
    return facts.filter((fact) => fact.value);
  });
}
