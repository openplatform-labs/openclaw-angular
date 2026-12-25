import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Tooltip } from "../../../shared/floating/tooltip.directive";
import { iconFor } from "../../../shared/ui/icons";
import { Spinner } from "../../../shared/ui/spinner";
import type { RegisterPluginIcon } from "./art-tile";
import { PROMPT_ART } from "./prompt-art";
import { PluginPromptMention } from "./prompt-mention";

registerEnglishCatalog(registerPluginManagementEnglish);

/** Examples that open a chat with the plugin. Draws nothing without any. */
@Component({
  selector: "app-plugin-recommended-prompts",
  imports: [IconDirective, PluginPromptMention, Spinner, Tooltip, TranslatePipe],
  template: `
    @if (prompts()?.length) {
      <section
        class="plugin-recommended-prompts"
        [attr.aria-label]="'pluginsPage.recommendedPrompts.label' | t"
      >
        <div class="art" aria-hidden="true">
          @for (layer of art; track layer.channel) {
            <span [attr.data-channel]="layer.channel" [style.mask-image]="layer.mask"></span>
          }
        </div>
        <div class="list" [attr.aria-busy]="busy()">
          @for (prompt of prompts(); track $index) {
            <button
              type="button"
              class="plugin-recommended-prompts__prompt"
              [attr.aria-disabled]="available() ? null : 'true'"
              [appTooltip]="disabledReason()"
              [appTooltipOptions]="{ openOnClick: true }"
              (click)="choose(prompt)"
            >
              <span class="text"
                ><app-plugin-prompt-mention
                  [pluginId]="pluginId()"
                  [name]="name()"
                  [iconUrl]="iconUrl()"
                  [registerIcon]="registerIcon()"
                  (iconError)="iconError.emit()"
                />{{ " " }}<span>{{ prompt }}</span></span
              >
              <span class="action" aria-hidden="true">
                @if (busy()) {
                  <app-spinner />
                } @else {
                  <svg [appIcon]="arrow"></svg>
                }
              </span>
            </button>
          }
        </div>
      </section>
    }
  `,
  styleUrl: "./styles/prompts.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginRecommendedPrompts {
  readonly pluginId = input.required<string>();
  readonly name = input.required<string>();
  readonly prompts = input<readonly string[]>();
  readonly iconUrl = input<string | null>();
  readonly registerIcon = input<RegisterPluginIcon>();
  readonly busy = input(false, { transform: flag });
  /** Why no example can be opened. */
  readonly disabledReason = input<string | null>();
  readonly choosePrompt = output<string>();
  readonly iconError = output();

  protected readonly art = PROMPT_ART;
  protected readonly arrow = iconFor("arrowRight");
  protected readonly available = computed(() => !this.busy() && !this.disabledReason());

  protected choose(prompt: string): void {
    if (this.available()) {
      this.choosePrompt.emit(prompt);
    }
  }
}
