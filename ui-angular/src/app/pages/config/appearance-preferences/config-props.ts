import { inject, type Signal } from "@angular/core";
import { ConfigPageService } from "../shell/config-page.service";
import type { ConfigPageProps } from "../shell/config-page-state";

export type { ConfigPageProps };

/** What the settings page passes to its sections. Call it in an injection context. */
export function injectConfigProps(): Signal<ConfigPageProps> {
  return inject(ConfigPageService).state.configProps;
}
