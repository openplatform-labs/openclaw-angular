import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";

import { SYSTEMS_RANGES, type SystemsRangeId } from "@ui/pages/systems/systems-telemetry.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { I18nService } from "../../../core/i18n/i18n.service";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { HubPageHeader } from "../../../shared/settings-kit/hub-page-header";
import { RetryAction } from "../../../shared/settings-kit/links";
import { SettingsWorkspace } from "../../../shared/settings-kit/settings-page";
import { SettingsSegmentedButtons } from "../../../shared/settings-kit/settings-segmented-buttons";
import { Button } from "../../../shared/ui/button";
import { iconFor } from "../../../shared/ui/icons";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { SystemsStore } from "../state/systems.store";
import { SystemsFleetOverview, SystemsFleetSkeleton } from "./fleet-overview";
import { SystemsMachineView } from "./machine-view";

/** Header and contents of the page, for the overview, one machine, or one that is gone. */
@Component({
  selector: "openclaw-systems-page",
  imports: [
    Button,
    CdsButton,
    HubPageHeader,
    InlineAlert,
    RetryAction,
    SettingsSegmentedButtons,
    SettingsWorkspace,
    SystemsFleetOverview,
    SystemsFleetSkeleton,
    SystemsMachineView,
    TranslatePipe,
  ],
  templateUrl: "./systems-view.html",
  styleUrls: ["./styles/shared.css", "./styles/systems-view.css"],
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SystemsView {
  private readonly i18n = inject(I18nService);
  protected readonly store = inject(SystemsStore);
  protected readonly monitor = iconFor("monitor");

  protected readonly missing = computed(
    () => !this.store.overviewSelected() && this.store.selected() === undefined,
  );
  protected readonly showActions = computed(
    () => this.store.connected() && (this.store.inventory() === null || !this.missing()),
  );
  protected readonly showScreenAction = computed(
    () => !this.store.overviewSelected() && this.store.canViewScreen(),
  );
  protected readonly ranges = computed(() =>
    SYSTEMS_RANGES.map(({ id }): { value: SystemsRangeId; label: string } => ({
      value: id,
      label: this.i18n.t(`systems.ranges.${id}`),
    })),
  );
}
