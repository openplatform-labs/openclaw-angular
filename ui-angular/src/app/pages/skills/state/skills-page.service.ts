import { computed, DestroyRef, inject, Injectable } from "@angular/core";
import type { RouteLocation } from "@openclaw/uirouter";
import { projectRuntimeConfig } from "@ui/lib/reactive/domain-capabilities.ts";
import { pluginsHubTabsShown, type PluginsHubTab } from "@ui/pages/plugins/plugins-hub.ts";
import { isTemplatesAvailable } from "@ui/pages/templates/availability.ts";
import { injectPageContext, watchPageRoute } from "../../agents/state/page-context";
import { loadSkillsRouteData, skillsRouteAgent, type SkillsSurface } from "./route";
import { SKILL_LIBRARY } from "./skill-library";
import { createSkillsPage } from "./skills-page-state";

/**
 * State of skill discovery ("skills") and of skill settings ("skill-settings"). Provide it on the
 * page component, together with SKILL_LIBRARY: it follows that component's address.
 */
@Injectable()
export class SkillsPageService {
  readonly #context = injectPageContext();
  readonly #config = projectRuntimeConfig(this.#context.runtimeConfig);
  #read: { key: string; abort: AbortController } | undefined;

  readonly page = createSkillsPage({
    context: this.#context,
    createLibrary: inject(SKILL_LIBRARY),
  });
  /** Shown only inside the native apps, which have no plugin navigation of their own. */
  readonly hubTabs = computed<readonly PluginsHubTab[]>(() =>
    pluginsHubTabsShown()
      ? [
          "plugins",
          "skills",
          "skill-workshop",
          ...(isTemplatesAvailable(this.#config.read().state) === true
            ? (["templates"] as const)
            : []),
        ]
      : [],
  );

  constructor() {
    watchPageRoute(this.#context, "skills", (location) => void this.#open(location, "discovery"));
    watchPageRoute(
      this.#context,
      "skill-settings",
      (location) => void this.#open(location, "settings"),
    );
    inject(DestroyRef).onDestroy(() => this.#read?.abort.abort());
  }

  async #open(location: RouteLocation, surface: SkillsSurface): Promise<void> {
    const key = `${surface}\u0000${skillsRouteAgent(location) ?? ""}`;
    if (this.#read?.key === key) {
      return;
    }
    this.#read?.abort.abort();
    const abort = new AbortController();
    this.#read = { key, abort };
    const data = await loadSkillsRouteData(this.#context, surface, location, abort.signal);
    if (!abort.signal.aborted) {
      this.page.setRoute(data, surface);
    }
  }
}
