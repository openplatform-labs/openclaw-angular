import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import launch from "@carbon/icons/es/launch/16.js";
import { buildExternalLinkRel } from "@ui/lib/external-link.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsLink } from "../../../shared/carbon/elements/link";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsGroup } from "../../../shared/settings-kit/settings-section";
import { SettingsSegmented } from "../../../shared/settings-kit/settings-segmented";
import { SettingsSelect } from "../../../shared/settings-kit/settings-select";
import { SettingsValue } from "../../../shared/settings-kit/settings-status";
import { SettingsToggleRow } from "../../../shared/settings-kit/settings-toggle-row";
import { UpdateButtons } from "./update-buttons";
import type { UpdatesSchedule } from "./updates-schedule";
import type { UpdateFacts } from "./updates-view";

/** What is installed, and how it is kept up to date. */
@Component({
  selector: "aside[appUpdatesFacts]",
  imports: [
    CdsLink,
    IconDirective,
    SettingsGroup,
    SettingsRow,
    SettingsSegmented,
    SettingsSelect,
    SettingsToggleRow,
    SettingsValue,
    TranslatePipe,
    UpdateButtons,
  ],
  templateUrl: "./updates-facts.html",
  host: { class: "updates-layout__facts" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UpdatesFacts {
  readonly facts = input.required<UpdateFacts>();
  readonly schedule = input.required<UpdatesSchedule>();

  protected readonly launch = launch;
  protected readonly rel = buildExternalLinkRel();
}
