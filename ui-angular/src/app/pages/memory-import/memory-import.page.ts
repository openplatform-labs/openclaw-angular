import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import { subtitleForRoute, titleForRoute } from "@ui/app-navigation.ts";
import { registerMemoryImportEnglish } from "@ui/i18n/locales/en-memory-import.ts";
import { registerRouteSubtitlesEnglish } from "@ui/i18n/locales/en-route-subtitles.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { LearnMoreLink } from "../../shared/settings-kit/links";
import { SettingsPageHeader, SettingsWorkspace } from "../../shared/settings-kit/settings-page";
import { reportShellLayout } from "../../shell/frame/page-layout";
import { ROUTE_PAGE } from "../../shell/outlet/route-page";
import { CollectionReaders } from "./state/collection-readers";
import { MemoryImportStore } from "./state/memory-import.store";
import { MemoryImportView } from "./views/memory-import-view";

registerRouteSubtitlesEnglish();
registerEnglishCatalog(registerMemoryImportEnglish);

/** Brings the memory of other assistants, and of past sessions, into the workspace of an agent. */
@Component({
  selector: "openclaw-memory-import-page",
  imports: [LearnMoreLink, MemoryImportView, SettingsPageHeader, SettingsWorkspace],
  providers: [MemoryImportStore, CollectionReaders],
  template: `
    <app-settings-page-header [heading]="heading()" [subtitle]="subtitle()">
      <app-learn-more-link data-page-subtitle [url]="docsUrl" />
    </app-settings-page-header>
    <app-settings-workspace><app-memory-import-view /></app-settings-workspace>
  `,
  styles: ":host { display: contents; }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MemoryImportPage {
  readonly routeId = input.required<string>();

  protected readonly docsUrl = "https://docs.openclaw.ai/install/migrating";
  protected readonly heading = computed(() => titleForRoute("memory-import"));
  protected readonly subtitle = computed(() => `${subtitleForRoute("memory-import")} `);

  constructor() {
    reportShellLayout(() => ({ settingsPage: true }));
    const store = inject(MemoryImportStore);
    const route = inject(ROUTE_PAGE);
    route.connect({
      // The page shows by itself what is loading and what failed.
      status: computed(() => {
        route.location();
        return { kind: "ready" };
      }),
      reload: () => store.refresh(),
    });
  }
}
