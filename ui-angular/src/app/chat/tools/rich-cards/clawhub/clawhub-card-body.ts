import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  untracked,
} from "@angular/core";
import type { ClawHubRecommendation } from "@openclaw-src/shared/clawhub-recommendations.js";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { PluginOfficialBadge } from "../../../../pages/plugins/parts/plugin-card-parts";
import { IconDirective } from "../../../../shared/carbon/icon.directive";
import { WizardLogin } from "../../../../shared/step-dialog/wizard-login";
import { Button } from "../../../../shared/ui/button";
import { iconFor } from "../../../../shared/ui/icons";
import { Spinner } from "../../../../shared/ui/spinner";
import { createClawHubCard } from "./clawhub-card-model";
import { ChatClawHubCardRow } from "./clawhub-card-row";

/** The card once its code is there. */
@Component({
  selector: "app-chat-clawhub-card-body",
  imports: [
    Button,
    ChatClawHubCardRow,
    IconDirective,
    PluginOfficialBadge,
    Spinner,
    TranslatePipe,
    WizardLogin,
  ],
  templateUrl: "./clawhub-card-body.html",
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatClawHubCardBody {
  readonly recommendation = input<ClawHubRecommendation>();
  readonly agentId = input<string>();
  readonly sessionKey = input<string>();
  readonly openListing = input.required<(install?: boolean) => void>();

  protected readonly plug = iconFor("plug");
  protected readonly check = iconFor("check");
  protected readonly info = iconFor("info");
  protected readonly inputs = computed(() => ({
    recommendation: this.recommendation(),
    agentId: this.agentId(),
    sessionKey: this.sessionKey(),
  }));
  protected readonly model = createClawHubCard({
    inputs: this.inputs,
    openListing: (install) => this.openListing()(install),
  });
  protected readonly publisher = computed(() => {
    const author = this.model.card()?.author;
    return author && `@${author.replace(/^@+/, "")}`;
  });

  constructor() {
    effect(() => {
      const { recommendation } = this.inputs();
      untracked(() => {
        if (recommendation?.kind === "plugin") {
          this.model.share();
        }
        this.model.load();
      });
    });
  }
}
