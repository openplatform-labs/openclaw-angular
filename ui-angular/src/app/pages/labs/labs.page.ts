import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { registerLabsEnglish } from "@ui/i18n/locales/en-labs.ts";
import { registerRouteSubtitlesEnglish } from "@ui/i18n/locales/en-route-subtitles.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { LearnMoreLink, RetryAction } from "../../shared/settings-kit/links";
import {
  SettingsPage,
  SettingsPageHeader,
  SettingsWorkspace,
} from "../../shared/settings-kit/settings-page";
import { SettingsRow } from "../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../shared/settings-kit/settings-section";
import type { SettingsSelectOption } from "../../shared/settings-kit/settings-select";
import { SettingsSelectRow } from "../../shared/settings-kit/settings-select-row";
import { SettingsToggleRow } from "../../shared/settings-kit/settings-toggle-row";
import { ErrorDetails } from "../../shared/ui/error-details";
import { ROUTE_PAGE } from "../../shell/outlet/route-page";
import { LabsPageStore, type PredictionModel } from "./labs-page.store";

registerEnglishCatalog(registerLabsEnglish);
registerEnglishCatalog(registerRouteSubtitlesEnglish);

/** Switches for features that are not finished yet. */
@Component({
  selector: "openclaw-labs-page",
  imports: [
    ErrorDetails,
    LearnMoreLink,
    RetryAction,
    SettingsPage,
    SettingsPageHeader,
    SettingsRow,
    SettingsSection,
    SettingsSelectRow,
    SettingsToggleRow,
    SettingsWorkspace,
    TranslatePipe,
  ],
  providers: [LabsPageStore],
  templateUrl: "./labs.page.html",
  styles: ":host { display: contents; }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LabsPage {
  readonly routeId = input.required<string>();

  protected readonly store = inject(LabsPageStore);
  protected readonly docsUrl = "https://docs.openclaw.ai/concepts/experimental-features";
  protected readonly models = computed((): SettingsSelectOption<PredictionModel>[] => [
    { value: "utility", label: t("labsPage.composerPredictions.utility") },
    { value: "conversation", label: t("labsPage.composerPredictions.conversation") },
    { value: "default", label: t("labsPage.composerPredictions.default") },
  ]);

  /** The store owns every value, so that a change it refuses or takes back leaves no trace. */
  protected readonly keepValue = () => false;
  protected readonly chooseModel = (model: PredictionModel) => {
    this.store.setPredictionModel(model);
    return false;
  };

  constructor() {
    const route = inject(ROUTE_PAGE);
    route.connect({
      // The rows show by themselves what is loading and what failed.
      status: computed(() => {
        route.location();
        return { kind: "ready" };
      }),
      reload: () => this.store.refresh(),
    });
  }
}
