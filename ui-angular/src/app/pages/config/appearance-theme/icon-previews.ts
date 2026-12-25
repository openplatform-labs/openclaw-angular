import {
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import close from "@carbon/icons/es/close/16.js";
import information from "@carbon/icons/es/information/16.js";
import { inferControlUiPublicAssetPath } from "@ui/app/public-assets.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { controlUiIconPreviewsProjection } from "@ui/lib/reactive/control-ui-icon-previews.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Tooltip } from "../../../shared/floating/tooltip.directive";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { IconButton } from "../../../shared/ui/icon-button";

registerEnglishCatalog(registerSettingsEnglish);

const SHAKE = {
  transform: [
    "none",
    "translateX(-4px)",
    "translateX(4px)",
    "translateX(-2px)",
    "translateX(2px)",
    "none",
  ],
};

/** How the icon looks in a browser tab and on the home screens of phones. */
@Component({
  selector: "app-icon-previews",
  imports: [IconButton, IconDirective, SettingsRow, Tooltip, TranslatePipe],
  template: `
    <app-settings-row info stacked="narrow" [label]="'configView.appearance.tabIcon.previews' | t">
      <dl class="settings-tab-icon__preview-list">
        <div class="settings-tab-icon__preview-item">
          <dt class="settings-row__desc">
            {{ "configView.appearance.tabIcon.browserTabPreview" | t }}
          </dt>
          <dd #tab class="settings-tab-icon__browser-tab">
            @let faviconLabel = "configView.appearance.tabIcon.faviconPreview" | t;
            <img [src]="favicon()" [alt]="faviconLabel" [appTooltip]="faviconLabel" />
            <span class="settings-tab-icon__browser-title">OpenClaw</span>
            <button
              appIconButton
              class="settings-tab-icon__browser-close"
              [label]="'configView.appearance.tabIcon.closePreviewTab' | t"
              [icon]="close"
              [tooltip]="false"
              (click)="refuse()"
            ></button>
          </dd>
        </div>
        <div class="settings-tab-icon__preview-item">
          <dt class="settings-row__desc settings-tab-icon__home-screen-title">
            <span>{{ "configView.appearance.tabIcon.homeScreenPreview" | t }}</span>
            <button
              type="button"
              class="settings-section__help-button"
              [attr.aria-label]="homeScreenHelp()"
              [appTooltip]="'configView.appearance.tabIcon.homeScreenHint' | t"
              [appTooltipOptions]="helpOptions"
            >
              <svg [appIcon]="information"></svg>
            </button>
          </dt>
          <dd class="settings-tab-icon__home-screen-masks">
            @for (mask of masks; track mask.name) {
              @let label = mask.label | t;
              <img
                [class]="'settings-tab-icon__' + mask.name"
                [src]="homeScreen()"
                [alt]="label"
                [appTooltip]="label"
              />
            }
          </dd>
        </div>
      </dl>
    </app-settings-row>
  `,
  styleUrls: ["../../../shared/settings-kit/styles/section-help.css", "./styles/icon-previews.css"],
  encapsulation: ViewEncapsulation.None,
  host: { class: "settings-tab-icon__previews" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class IconPreviews {
  protected readonly close = close;
  protected readonly information = information;
  protected readonly helpOptions = { describe: true, openOnClick: true };
  protected readonly masks = [
    { name: "home-screen", label: "configView.appearance.tabIcon.applePreview" },
    { name: "android-round", label: "configView.appearance.tabIcon.androidRoundPreview" },
    { name: "android-rounded", label: "configView.appearance.tabIcon.androidRoundedPreview" },
  ];
  protected readonly favicon = computed(
    () =>
      controlUiIconPreviewsProjection().favicon ?? inferControlUiPublicAssetPath("favicon-32.png"),
  );
  protected readonly homeScreen = computed(
    () =>
      controlUiIconPreviewsProjection().appleTouch ??
      inferControlUiPublicAssetPath("apple-touch-icon.png"),
  );
  protected readonly homeScreenHelp = computed(() =>
    t("common.helpFor", { section: t("configView.appearance.tabIcon.homeScreenPreview") }),
  );

  private readonly tab = viewChild.required<ElementRef<HTMLElement>>("tab");
  private shake: Animation | undefined;

  /** The tab of the picture cannot be closed. */
  protected refuse(): void {
    this.shake?.cancel();
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      this.shake = this.tab().nativeElement.animate(SHAKE, 300);
    }
  }
}
