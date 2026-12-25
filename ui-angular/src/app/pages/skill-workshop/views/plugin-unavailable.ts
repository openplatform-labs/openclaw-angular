import { ChangeDetectionStrategy, Component, computed, DOCUMENT, inject } from "@angular/core";
import { pathForRoute } from "@ui/app-route-paths.ts";
import { registerSkillWorkshopEnglish } from "@ui/i18n/locales/en-skill-workshop.ts";
import { handleNavigationClick } from "@ui/lib/navigation-click.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { RetryAction } from "../../../shared/settings-kit/links";
import { SettingsGroup } from "../../../shared/settings-kit/settings-section";
import { SettingsSkeleton } from "../../../shared/settings-kit/settings-status";
import { Button } from "../../../shared/ui/button";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { SkillWorkshopStore } from "../state/skill-workshop.store";
import { WorkshopEmpty } from "./workshop-empty";

registerEnglishCatalog(registerSkillWorkshopEnglish);

/** Shown while the gateway has no Skill Workshop: why, and what helps. */
@Component({
  selector: "app-workshop-plugin-unavailable",
  imports: [
    Button,
    InlineAlert,
    RetryAction,
    SettingsGroup,
    SettingsSkeleton,
    TranslatePipe,
    WorkshopEmpty,
  ],
  template: `
    @let status = store.plugin()?.status;
    @if (status === "checking") {
      <app-settings-group><app-settings-skeleton /></app-settings-group>
    } @else if (status === "error") {
      <app-inline-alert tone="danger">
        {{ "skillWorkshop.plugin.checkFailed" | t }}
        <app-retry-action
          data-alert-action
          [label]="'skillWorkshop.retry' | t"
          (retry)="store.retryPlugin()"
        />
      </app-inline-alert>
    } @else {
      <app-workshop-empty
        class="sw-plugin-off"
        [heading]="status === 'off' ? ('skillWorkshop.plugin.offTitle' | t) : undefined"
        [message]="message()"
      >
        @if (status === "off" && store.access().canEnablePlugin && !store.pluginsDisabled()) {
          <button
            appButton
            type="button"
            [busy]="enabling()"
            [attr.aria-label]="enabling() ? ('skillWorkshop.plugin.enabling' | t) : null"
            (click)="store.enablePlugin()"
          >
            {{ "skillWorkshop.plugin.enable" | t }}
          </button>
        }
        @if (status === "failed") {
          <a appButton kind="tertiary" [href]="pluginsHref" (click)="openPlugins($event)">{{
            "skillWorkshop.plugin.openPlugins" | t
          }}</a>
        }
        @if (status === "reload") {
          <button appButton type="button" (click)="reload()">{{ "common.reload" | t }}</button>
        }
      </app-workshop-empty>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkshopPluginUnavailable {
  protected readonly store = inject(SkillWorkshopStore);
  private readonly window = inject(DOCUMENT).defaultView;

  protected readonly pluginsHref = pathForRoute("plugins", this.store.context.basePath);
  protected readonly enabling = computed(() => {
    const plugin = this.store.plugin();
    return plugin?.status === "off" && plugin.enabling;
  });
  protected readonly message = computed(() => {
    switch (this.store.plugin()?.status) {
      case "missing":
        return t("skillWorkshop.plugin.missing");
      case "failed":
        return t("skillWorkshop.plugin.failed");
      case "reload":
        return t("skillWorkshop.plugin.reload");
      default:
        return t(
          this.store.pluginsDisabled()
            ? "skillWorkshop.plugin.pluginsDisabled"
            : this.store.access().canEnablePlugin
              ? "skillWorkshop.plugin.offBody"
              : "skillWorkshop.plugin.needsAdmin",
        );
    }
  });

  protected openPlugins(event: MouseEvent): void {
    handleNavigationClick(event, () => this.store.context.navigate("plugins"));
  }

  protected reload(): void {
    this.window?.location.reload();
  }
}
