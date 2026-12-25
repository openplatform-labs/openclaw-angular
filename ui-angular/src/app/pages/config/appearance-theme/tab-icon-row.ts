import { ChangeDetectionStrategy, Component, computed, ViewEncapsulation } from "@angular/core";
import {
  agentTabIconShape,
  type TabIconPreference,
} from "@openclaw/gateway-protocol/schema/tab-icon";
import { controlUiFaviconBaseSvg } from "@ui/app/control-ui-environment-presentation.runtime.ts";
import { inferControlUiPublicAssetPath } from "@ui/app/public-assets.ts";
import type { LobsterPetPalette } from "@ui/components/lobster-pet-contract.ts";
import { canonicalLobsterLook, lobsterLookStyle } from "@ui/components/lobster-pet-identity.ts";
import { lobsterPaletteName } from "@ui/components/lobster-pet-lore.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { controlUiIconPreviewsProjection } from "@ui/lib/reactive/control-ui-icon-previews.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { APPEARANCE_SETTINGS_TARGET_IDS } from "@ui/pages/config/route-data.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { LobsterDirective } from "../../../shared/brand/lobster.directive";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import {
  SettingsSegmented,
  type SettingsSegmentedOption,
} from "../../../shared/settings-kit/settings-segmented";
import { injectConfigProps } from "../appearance-preferences/config-props";
import { IconPreviews } from "./icon-previews";
import { TabIconAvatar } from "./tab-icon-avatar";

registerEnglishCatalog(registerSettingsEnglish);

type Shape = NonNullable<ReturnType<typeof agentTabIconShape>>;

function describePick(palette: LobsterPetPalette) {
  const look = canonicalLobsterLook(palette);
  return {
    id: palette.id,
    mode: `lobster:${palette.id}` satisfies TabIconPreference,
    label: lobsterPaletteName(palette.id),
    look,
    style: lobsterLookStyle(look),
  };
}

/** The icon of the browser tab: OpenClaw's own, the picture of the agent, or a collected lobster. */
@Component({
  selector: "app-tab-icon-row",
  imports: [
    IconPreviews,
    LobsterDirective,
    SettingsRow,
    SettingsSegmented,
    TabIconAvatar,
    TranslatePipe,
  ],
  template: `
    <app-settings-row
      setting="local.tabIcon"
      [label]="'configView.appearance.tabIcon.title' | t"
      [description]="description()"
      [stacked]="lobsters().length > 0 ? true : 'narrow'"
    >
      <div
        class="settings-tab-icon__picks"
        role="group"
        [attr.aria-label]="'configView.appearance.tabIcon.title' | t"
      >
        @let ownLabel = "configView.appearance.tabIcon.default" | t;
        <button
          type="button"
          class="settings-tab-icon__pick"
          data-tab-icon="default"
          [attr.aria-label]="ownLabel"
          [attr.aria-pressed]="!shape() && !lobster()"
          [attr.title]="ownLabel"
          (click)="props().setTabIconMode('default')"
        >
          <app-tab-icon-avatar [fallbackUrl]="ownIcon()" />
        </button>
        @let agentLabel = "configView.appearance.tabIcon.agent" | t;
        <button
          type="button"
          class="settings-tab-icon__pick"
          data-tab-icon="agent"
          [attr.aria-label]="agentLabel"
          [attr.aria-pressed]="shape() !== null"
          [attr.title]="agentLabel"
          (click)="shape() ? null : props().setTabIconMode('agent:circle')"
        >
          <app-tab-icon-avatar
            shape="circle"
            [imageUrl]="props().tabIconAgentAvatar ?? null"
            [fallbackUrl]="ownIcon()"
          />
        </button>
        @for (pick of lobsters(); track pick.id) {
          <button
            type="button"
            class="settings-tab-icon__pick"
            [attr.data-tab-icon]="pick.mode"
            [attr.aria-label]="pick.label"
            [attr.aria-pressed]="lobster()?.id === pick.id"
            [attr.title]="pick.label"
            (click)="props().setTabIconMode(pick.mode)"
          >
            <span
              aria-hidden="true"
              class="settings-tab-icon__lobster"
              [class]="'lobster-pet--palette-' + pick.id"
              [style]="pick.style"
              ><svg [appLobster]="pick.look" standalone></svg
            ></span>
          </button>
        }
      </div>
    </app-settings-row>
    @if (shape(); as shape) {
      <app-settings-row
        setting="appearance.tabIconShape"
        stacked="narrow"
        [label]="'configView.appearance.tabIcon.shape' | t"
      >
        <app-settings-segmented
          [options]="shapes()"
          [value]="shape"
          (valueChange)="setShape($event)"
        />
      </app-settings-row>
    }
    <app-icon-previews />
  `,
  styleUrl: "./styles/tab-icon.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[id]": "id", class: "settings-tab-icon" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TabIconRow {
  protected readonly props = injectConfigProps();
  protected readonly id = APPEARANCE_SETTINGS_TARGET_IDS.tabIcon;

  /** Follows the favicon, which a change of the theme draws again. */
  protected readonly ownIcon = computed(() => {
    controlUiIconPreviewsProjection();
    return controlUiFaviconBaseSvg() ?? inferControlUiPublicAssetPath("favicon.svg");
  });
  private readonly collecting = computed(() => this.props().lobsterdexEnabled !== false);
  protected readonly lobsters = computed(() =>
    this.collecting() ? (this.props().tabIconLobsters ?? []).map(describePick) : [],
  );
  protected readonly lobster = computed(() =>
    this.lobsters().find(({ mode }) => mode === this.props().tabIcon),
  );
  protected readonly shape = computed(() => agentTabIconShape(this.props().tabIcon));
  protected readonly shapes = computed((): SettingsSegmentedOption<Shape>[] => [
    { value: "square", label: t("configView.appearance.tabIcon.square") },
    { value: "rounded", label: t("configView.appearance.tabIcon.rounded") },
    { value: "circle", label: t("configView.appearance.tabIcon.circle") },
  ]);
  protected readonly description = computed(() => {
    const lobster = this.lobster();
    if (lobster) {
      return `${lobster.label} · ${t("configView.appearance.tabIcon.localCollection")}`;
    }
    if (this.shape()) {
      return t("configView.appearance.tabIcon.agent");
    }
    if (this.collecting() && this.props().tabIcon?.startsWith("lobster:")) {
      return t("configView.appearance.tabIcon.unavailable");
    }
    const name = t("configView.appearance.tabIcon.default");
    return this.collecting() && this.lobsters().length === 0
      ? `${name} · ${t("configView.appearance.tabIcon.empty")}`
      : name;
  });

  protected setShape(value: Shape): void {
    this.props().setTabIconMode(value === "square" ? "agent" : `agent:${value}`);
  }
}
