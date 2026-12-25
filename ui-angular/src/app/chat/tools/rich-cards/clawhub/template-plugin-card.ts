import {
  ChangeDetectionStrategy,
  Component,
  computed,
  CUSTOM_ELEMENTS_SCHEMA,
  inject,
  input,
  ViewEncapsulation,
} from "@angular/core";
import type { TemplatePluginInstallNotice } from "@openclaw-src/shared/template-install-notice.js";
import { pathForPluginCatalogEntry } from "@ui/app-route-paths.ts";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { pluginCatalogIdFromRouteSuffix } from "@ui/../../packages/plugin-package-contract/src/catalog-route.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import { PluginOfficialBadge } from "../../../../pages/plugins/parts/plugin-card-parts";
import { IconDirective } from "../../../../shared/carbon/icon.directive";
import { iconFor } from "../../../../shared/ui/icons";

registerEnglishCatalog(registerPluginManagementEnglish);

/** The plugins that a template installed, each once, with the last thing said about it. */
@Component({
  selector: "app-chat-template-plugin-cards",
  imports: [IconDirective, PluginOfficialBadge, TranslatePipe],
  template: `
    @for (notice of latest(); track notice.pluginId) {
      <openclaw-chat-clawhub-card [attr.data-template-plugin-id]="notice.pluginId">
        <div class="chat-clawhub-card clawhub-wrap">
          <button class="chat-clawhub-card__listing" type="button" (click)="open(notice)">
            <span class="chat-clawhub-card__icon" aria-hidden="true">
              <svg [appIcon]="plug"></svg>
            </span>
            <span class="chat-clawhub-card__identity">
              <span class="chat-clawhub-card__name clawhub-wrap">
                <span>{{ notice.displayName }}</span>
                @if (notice.official) {
                  <app-plugin-official-badge />
                }
              </span>
              <span class="chat-clawhub-card__sub">{{ notice.packageName }}</span>
              @if (notice.status === "error" && notice.error) {
                <span class="chat-clawhub-card__sub">{{ notice.error }}</span>
              }
            </span>
          </button>
          <div class="chat-clawhub-card__actions clawhub-wrap">
            <span
              class="chat-clawhub-card__state chat-clawhub-card__installed"
              [attr.data-state]="notice.status"
            >
              <svg [appIcon]="notice.status === 'installed' ? check : alert"></svg>
              <span>{{
                (notice.status === "installed" ? "pluginsPage.installed" : "common.failed") | t
              }}</span>
            </span>
          </div>
        </div>
      </openclaw-chat-clawhub-card>
    }
  `,
  styleUrl: "../styles/clawhub-card.css",
  encapsulation: ViewEncapsulation.None,
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  host: { style: "display: contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatTemplatePluginCards {
  readonly notices = input.required<readonly TemplatePluginInstallNotice[]>();

  private readonly context = inject(APPLICATION_CONTEXT);
  protected readonly plug = iconFor("plug");
  protected readonly check = iconFor("check");
  protected readonly alert = iconFor("circleAlert");
  protected readonly latest = computed(() => [
    ...new Map(this.notices().map((notice) => [notice.pluginId, notice])).values(),
  ]);

  protected open({ packageName, pluginId }: TemplatePluginInstallNotice): void {
    const id = pluginCatalogIdFromRouteSuffix(packageName.replace(/^@/, "")) ?? pluginId;
    this.context.navigate("plugins", {
      pathname: pathForPluginCatalogEntry(id, this.context.basePath),
    });
  }
}
