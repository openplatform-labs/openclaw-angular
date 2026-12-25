import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  ViewEncapsulation,
} from "@angular/core";
import type { ClawHubRecommendation } from "@openclaw-src/shared/clawhub-recommendations.js";
import { pathForClawHubSkill, pathForPluginCatalogEntry } from "@ui/app-route-paths.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import { lazyComponent } from "../../../../shared/content-views/lazy-component";
import { PluginOfficialBadge } from "../../../../pages/plugins/parts/plugin-card-parts";
import { Spinner } from "../../../../shared/ui/spinner";
import { ChatImportBoundary } from "../../cards/chat-import-boundary";
import { ChatClawHubCardRow } from "./clawhub-card-row";

const body = lazyComponent(() => import("./clawhub-card-body").then((m) => m.ChatClawHubCardBody));

/**
 * A plugin or a skill that the assistant recommends, with its installation:
 * `<openclaw-chat-clawhub-card class="chat-clawhub-install" [recommendation]="card" />`.
 */
@Component({
  selector: "openclaw-chat-clawhub-card.chat-clawhub-install",
  imports: [
    ChatClawHubCardRow,
    ChatImportBoundary,
    PluginOfficialBadge,
    Spinner,
    TranslatePipe,
  ],
  template: `
    <app-chat-import-boundary [source]="body" [inputs]="inputs()" [fallback]="waiting" />
    <ng-template #waiting>
      @if (recommendation(); as card) {
        <app-chat-clawhub-card-row busy [cardId]="card.id">
          <button class="chat-clawhub-card__listing" type="button" (click)="openListing()">
            <span class="chat-clawhub-card__icon skeleton" aria-hidden="true"></span>
            <span class="chat-clawhub-card__identity">
              <span class="chat-clawhub-card__name">
                <span class="text-ellipsis" [attr.title]="card.name">{{ card.name }}</span>
                @if (card.official) {
                  <app-plugin-official-badge />
                }
              </span>
              <span class="chat-clawhub-card__status" aria-live="polite">
                <span class="chat-clawhub-card__status-skeleton">
                  <app-spinner [size]="12" />
                  <span class="text-ellipsis">{{ "common.loading" | t }}</span>
                </span>
              </span>
            </span>
          </button>
        </app-chat-clawhub-card-row>
      }
    </ng-template>
  `,
  styleUrl: "../styles/clawhub-card.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatClawHubCard {
  readonly recommendation = input<ClawHubRecommendation>();
  readonly agentId = input<string>();
  readonly sessionKey = input<string>();

  private readonly context = inject(APPLICATION_CONTEXT);
  protected readonly body = body;
  protected readonly inputs = computed(() => ({
    recommendation: this.recommendation(),
    agentId: this.agentId(),
    sessionKey: this.sessionKey(),
    openListing: this.openListing,
  }));

  /** Goes to the page of the plugin or skill, with `install` straight to its installation. */
  protected readonly openListing = (install = false): void => {
    const card = this.recommendation();
    if (!card) {
      return;
    }
    const { context } = this;
    if (card.kind === "plugin") {
      context.navigate("plugins", {
        pathname: pathForPluginCatalogEntry(card.id, context.basePath),
        search: install ? "?action=install" : "",
      });
      return;
    }
    const agent = this.agentId();
    context.navigate("skills", {
      pathname: pathForClawHubSkill(card.id, context.basePath),
      search: agent ? `?${new URLSearchParams({ agent })}` : "",
    });
  };
}
