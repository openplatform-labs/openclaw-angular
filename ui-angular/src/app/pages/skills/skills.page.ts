import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { registerRouteSubtitlesEnglish } from "@ui/i18n/locales/en-route-subtitles.ts";
import { registerSkillLibraryEnglish } from "@ui/i18n/locales/en-skill-library.ts";
import { registerSkillsBrowserEnglish } from "@ui/i18n/locales/en-skills-browser.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { PLUGINS_HUB_PANEL_ID, type PluginsHubTab } from "@ui/pages/plugins/plugins-hub.ts";
import { ChatImportBoundary } from "../../chat/tools/cards/chat-import-boundary";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { lazyComponent } from "../../shared/content-views/lazy-component";
import {
  SettingsPage,
  SettingsPageHeader,
  SettingsWorkspace,
} from "../../shared/settings-kit/settings-page";
import { Button } from "../../shared/ui/button";
import { IconButton } from "../../shared/ui/icon-button";
import { iconFor } from "../../shared/ui/icons";
import { InlineAlert } from "../../shared/ui/inline-alert";
import { ROUTE_PAGE } from "../../shell/outlet/route-page";
import { PluginsHubHeader } from "../plugins/hub/plugins-hub-header";
import { SkillsDetailSurface } from "./detail-surface";
import { SkillDiscovery } from "./discovery/skill-discovery";
import { SkillPageAbsent, SkillPageLoading } from "./installed/skill-page-frame";
import { SkillsInventory } from "./installed/skills-inventory";
import { SkillLibraryDialogs } from "./library/library-dialogs";
import { SkillLibraryFeedback } from "./library/library-feedback";
import { provideSkillsPage, SKILL_LIBRARY_MODEL } from "./library/library-provider";
import { SkillLibrary } from "./library/library-section";
import { SkillsPageService } from "./state/skills-page.service";

registerEnglishCatalog(registerSkillsBrowserEnglish);
registerEnglishCatalog(registerSkillLibraryEnglish);
registerEnglishCatalog(registerRouteSubtitlesEnglish);

const installedPage = lazyComponent(() =>
  import("./installed/installed-skill-page").then((m) => m.InstalledSkillPage),
);
const clawHubPage = lazyComponent(() =>
  import("./discovery/clawhub-skill-page").then((m) => m.ClawHubSkillPage),
);

/** Skill discovery (route `skills`) and the settings of skills (route `skill-settings`). */
@Component({
  selector: "openclaw-skills-page",
  imports: [
    Button,
    ChatImportBoundary,
    IconButton,
    InlineAlert,
    NgTemplateOutlet,
    PluginsHubHeader,
    SettingsPage,
    SettingsPageHeader,
    SettingsWorkspace,
    SkillDiscovery,
    SkillLibrary,
    SkillLibraryDialogs,
    SkillLibraryFeedback,
    SkillPageAbsent,
    SkillPageLoading,
    SkillsDetailSurface,
    SkillsInventory,
    TranslatePipe,
  ],
  providers: provideSkillsPage(),
  templateUrl: "./skills.page.html",
  styles: `
    :host {
      display: contents;
    }

    .skills-list-surface {
      display: contents;

      &[hidden] {
        display: none;
      }
    }

    .back {
      justify-self: start;
      width: fit-content;
    }

    @media (max-width: 640px) {
      .settings-list {
        gap: var(--space-3);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SkillsPage {
  readonly routeId = input.required<string>();

  protected readonly service = inject(SkillsPageService);
  protected readonly page = this.service.page;
  protected readonly library = inject(SKILL_LIBRARY_MODEL);
  protected readonly settingsIcon = iconFor("settings");
  protected readonly lazy = { installed: installedPage, clawHub: clawHubPage };
  protected opener: HTMLElement | null = null;

  protected readonly discovery = computed(() =>
    this.page.ready() ? this.page.surface() === "discovery" : this.routeId() === "skills",
  );
  protected readonly open = computed(() => this.page.pages.open() !== null);
  protected readonly panel = computed(() => {
    if (!this.discovery()) {
      return null;
    }
    const tabs = this.service.hubTabs().length > 0;
    return {
      id: PLUGINS_HUB_PANEL_ID,
      role: tabs ? "tabpanel" : null,
      labelledBy: tabs ? "plugins-tab-skills" : null,
    };
  });
  /** The skill that the address names. */
  protected readonly installed = computed(() => {
    const target = this.page.pages.open();
    return target?.kind === "installed"
      ? this.page.inventory.skills().find((skill) => skill.skillKey === target.skillKey)
      : undefined;
  });

  constructor() {
    const route = inject(ROUTE_PAGE);
    route.connect({
      // The page shows by itself what is loading and what failed.
      status: computed(() => {
        route.location();
        return { kind: "ready" };
      }),
      reload: () => void this.page.inventory.refresh(),
    });
  }

  protected selectTab(tab: PluginsHubTab): void {
    if (tab !== "skills") {
      this.page.pages.openHubTab(tab);
    }
  }

  protected remember(event: FocusEvent): void {
    this.opener = event.target instanceof HTMLElement ? event.target : null;
  }
}
