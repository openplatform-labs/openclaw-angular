import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { resolveOnboardingMode } from "@ui/app/onboarding-mode.ts";
import { ROUTE_PAGE } from "../../shell/outlet/route-page";
import { CustodianPageContent } from "./page/custodian-page-content";

/** `?onboarding=1` sets the gateway up, `?intent=new-agent` starts with creating an agent. */
@Component({
  selector: "app-custodian-page",
  imports: [CustodianPageContent],
  template: `
    <openclaw-custodian-page [onboarding]="onboarding()" [newAgentIntent]="newAgentIntent()" />
  `,
  // Not an inline style: the outlet resets that whenever it presents the page again.
  styles: ":host { display: contents; }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustodianPage {
  readonly routeId = input.required<string>();

  private readonly route = inject(ROUTE_PAGE);
  private readonly search = computed(() => this.route.location().search);
  protected readonly onboarding = computed(() => resolveOnboardingMode(this.search()));
  protected readonly newAgentIntent = computed(
    () => new URLSearchParams(this.search()).get("intent") === "new-agent",
  );

  constructor() {
    this.route.connect({
      status: computed(() => {
        this.route.location();
        return { kind: "ready" };
      }),
    });
  }
}
