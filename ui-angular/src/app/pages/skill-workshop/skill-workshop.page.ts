import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  type ElementRef,
  inject,
  input,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { pathForRoute } from "@ui/app-route-paths.ts";
import { registerSkillWorkshopEnglish } from "@ui/i18n/locales/en-skill-workshop.ts";
import { handleNavigationClick } from "@ui/lib/navigation-click.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { PLUGINS_HUB_PANEL_ID, type PluginsHubTab } from "@ui/pages/plugins/plugins-hub.ts";
import { ChatImportBoundary } from "../../chat/tools/cards/chat-import-boundary";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { lazyComponent } from "../../shared/content-views/lazy-component";
import { SettingsPage, SettingsWorkspace } from "../../shared/settings-kit/settings-page";
import { SettingsGroup } from "../../shared/settings-kit/settings-section";
import { SettingsSkeleton } from "../../shared/settings-kit/settings-status";
import { Button } from "../../shared/ui/button";
import { InlineAlert } from "../../shared/ui/inline-alert";
import { ROUTE_PAGE } from "../../shell/outlet/route-page";
import { PluginsHubHeader } from "../plugins/hub/plugins-hub-header";
import { SkillWorkshopStore } from "./state/skill-workshop.store";
import { WorkshopNavigation } from "./state/workshop-navigation";
import { WorkshopLearningControl } from "./views/learning-control";
import { WorkshopLoadErrors } from "./views/load-errors";
import { WorkshopPluginUnavailable } from "./views/plugin-unavailable";
import { WorkshopStartPage } from "./views/start-page";

registerEnglishCatalog(registerSkillWorkshopEnglish);

const detail = lazyComponent(() => import("./views/workshop-detail").then((m) => m.WorkshopDetail));

/** What the agent learned: the drafts to decide about, the history, and each skill on its page. */
@Component({
  selector: "openclaw-skill-workshop-page",
  imports: [
    Button,
    ChatImportBoundary,
    InlineAlert,
    PluginsHubHeader,
    SettingsGroup,
    SettingsPage,
    SettingsSkeleton,
    SettingsWorkspace,
    TranslatePipe,
    WorkshopLearningControl,
    WorkshopLoadErrors,
    WorkshopPluginUnavailable,
    WorkshopStartPage,
  ],
  providers: [SkillWorkshopStore, WorkshopNavigation],
  template: `
    @if (!navigation.detail()) {
      <app-plugins-hub-header
        class="sw-hub-header"
        active="skill-workshop"
        [tabs]="store.hubTabs()"
        (tabSelect)="selectTab($event)"
      >
        @if (!store.plugin()) {
          <app-workshop-learning-control data-header-action />
        }
      </app-plugins-hub-header>
    }
    <app-settings-workspace>
      <div
        #panel
        class="sw-panel"
        [id]="panelId"
        [attr.role]="tabbed() ? 'tabpanel' : null"
        [attr.aria-labelledby]="tabbed() ? 'plugins-tab-skill-workshop' : null"
      >
        <app-settings-page wide>
          @if (store.plugin()) {
            <app-workshop-plugin-unavailable />
          } @else if (navigation.detail()) {
            <app-chat-import-boundary [source]="detail" [fallback]="loading" />
          } @else {
            <app-workshop-load-errors />
            @let snapshot = store.snapshot();
            @if (!snapshot) {
              @if (store.listRead().error === undefined) {
                <app-settings-group><app-settings-skeleton /></app-settings-group>
              }
            } @else if (missing(); as message) {
              <app-inline-alert tone="info">
                {{ message }}
                <a
                  appButton
                  data-alert-action
                  kind="tertiary"
                  [href]="listHref"
                  (click)="showList($event)"
                  >{{ "skillWorkshop.backToWorkshop" | t }}</a
                >
              </app-inline-alert>
            } @else {
              <app-workshop-start-page [snapshot]="snapshot" />
            }
          }
        </app-settings-page>
      </div>
    </app-settings-workspace>
    <ng-template #loading>
      <app-settings-group><app-settings-skeleton /></app-settings-group>
    </ng-template>
  `,
  styleUrl: "./styles/page.css",
  encapsulation: ViewEncapsulation.None,
  styles: "openclaw-skill-workshop-page { display: contents; }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SkillWorkshopPage {
  readonly routeId = input.required<string>();

  protected readonly store = inject(SkillWorkshopStore);
  protected readonly navigation = inject(WorkshopNavigation);
  protected readonly panelId = PLUGINS_HUB_PANEL_ID;
  protected readonly listHref = pathForRoute("skill-workshop", this.store.context.basePath);
  protected readonly detail = detail;
  protected readonly tabbed = computed(() => this.store.hubTabs().length > 0);
  /** The address names something that is not there. */
  protected readonly missing = computed(() => {
    const { draft, skill } = this.store.pageTarget();
    return draft
      ? t("skillWorkshop.missingDraft")
      : skill
        ? t("skillWorkshop.missingSkill", { name: skill })
        : null;
  });

  private readonly panel = viewChild<ElementRef<HTMLElement>>("panel");

  constructor() {
    const route = inject(ROUTE_PAGE);
    route.connect({
      // The page shows by itself what is loading and what failed.
      status: computed(() => {
        route.location();
        return { kind: "ready" };
      }),
      reload: this.store.retry,
    });
    effect(() => this.navigation.panel.set(this.panel()?.nativeElement));
  }

  protected selectTab(tab: PluginsHubTab): void {
    this.store.context.navigate(tab);
  }

  protected showList(event: MouseEvent): void {
    handleNavigationClick(event, () => this.navigation.close());
  }
}
