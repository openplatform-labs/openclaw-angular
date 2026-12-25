import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { registerSkillWorkshopEnglish } from "@ui/i18n/locales/en-skill-workshop.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { PLUGINS_HUB_DOCS_URLS } from "@ui/pages/plugins/plugins-hub.ts";
import type { SkillWorkshopMode } from "@ui/pages/skill-workshop/mode.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Popover, PopoverBody, PopoverTrigger } from "../../../shared/floating/popover";
import { LearnMoreLink } from "../../../shared/settings-kit/links";
import { SettingsSegmentedButtons } from "../../../shared/settings-kit/settings-segmented-buttons";
import { IconButton } from "../../../shared/ui/icon-button";
import { iconFor } from "../../../shared/ui/icons";
import { Spinner } from "../../../shared/ui/spinner";
import { SkillWorkshopStore } from "../state/skill-workshop.store";

registerEnglishCatalog(registerSkillWorkshopEnglish);

const MODES: readonly SkillWorkshopMode[] = ["off", "propose", "auto"];

/** Says whether the agent learns from its work, and changes it or starts a session to learn. */
@Component({
  selector: "app-workshop-learning-control",
  imports: [
    IconButton,
    IconDirective,
    LearnMoreLink,
    Popover,
    PopoverBody,
    PopoverTrigger,
    SettingsSegmentedButtons,
    Spinner,
    TranslatePipe,
  ],
  template: `
    @if (store.mode(); as mode) {
      <span class="sw-learning__state" [attr.title]="'skillWorkshop.mode.' + mode + 'Title' | t">
        <span class="sw-learning__dot" aria-hidden="true" [class.off]="mode === 'off'"></span>
        {{ "skillWorkshop.mode." + mode + "State" | t }}
      </span>
    }
    <button
      appIconButton
      class="sw-learning__gear"
      [size]="36"
      [icon]="icons.settings"
      [label]="'skillWorkshop.mode.aria' | t"
      [appPopoverTrigger]="menu"
    ></button>
    <app-popover
      #menu
      placement="bottom-end"
      panelClass="sw-learning-menu"
      [label]="'skillWorkshop.mode.aria' | t"
    >
      <ng-template appPopoverBody>
        <div class="menu">
          @if (store.mode(); as mode) {
            <div class="mode">
              <span class="label">{{ "skillWorkshop.mode.label" | t }}</span>
              <app-settings-segmented-buttons
                [label]="'skillWorkshop.mode.aria' | t"
                [options]="modes()"
                [value]="mode"
                [disabled]="!store.access().canSetMode"
                [saving]="store.modeBusy()"
                (valueChange)="store.setMode($event)"
              />
              <p class="hint" aria-live="polite">
                {{ "skillWorkshop.mode." + mode + "Title" | t }}
              </p>
            </div>
          }
          <button
            type="button"
            class="learn"
            [disabled]="!store.learningAccess().allowed"
            [attr.aria-disabled]="store.learningBusy() ? 'true' : null"
            [attr.aria-busy]="store.learningBusy() ? 'true' : null"
            [attr.aria-labelledby]="menu.panelId + '-learn'"
            [attr.aria-describedby]="menu.panelId + '-learn-hint'"
            (click)="store.learn()"
          >
            <span class="text">
              <strong [id]="menu.panelId + '-learn'">{{
                (store.learningBusy()
                  ? "skillWorkshop.learning.starting"
                  : "skillWorkshop.learning.short"
                ) | t
              }}</strong>
              <span [id]="menu.panelId + '-learn-hint'">{{ learningHint() }}</span>
            </span>
            @if (store.learningBusy()) {
              <app-spinner [size]="16" />
            } @else {
              <svg [appIcon]="icons.wand"></svg>
            }
          </button>
          <div class="docs"><app-learn-more-link [url]="docsUrl" /></div>
        </div>
      </ng-template>
    </app-popover>
  `,
  host: { class: "sw-learning" },
  styleUrl: "../styles/learning-control.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkshopLearningControl {
  protected readonly store = inject(SkillWorkshopStore);
  protected readonly icons = { settings: iconFor("settings"), wand: iconFor("wandSparkles") };
  protected readonly docsUrl = PLUGINS_HUB_DOCS_URLS["skill-workshop"];
  protected readonly modes = computed(() =>
    MODES.map((value) => ({ value, label: t(`skillWorkshop.mode.${value}`) })),
  );
  /** What the button does, or why it cannot. */
  protected readonly learningHint = computed(() => {
    const access = this.store.learningAccess();
    return access.allowed ? t("skillWorkshop.learning.description") : access.reason;
  });
}
