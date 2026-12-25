import { inject, Injectable, InjectionToken } from "@angular/core";
import { injectPageContext } from "../../agents/state/page-context";
import { createChannelSettingsPresentation } from "../config/native-settings";
import type { ChannelSettingsHooks, ChannelSettingsPresentation } from "./channel-props";
import { createChannelsPageState } from "./channels-page-state";
import { warmChannelsRoute } from "./route";

/** Renders settings views that channel plugins bring along. */
export const CHANNEL_SETTINGS_RENDERER = new InjectionToken<
  (hooks: ChannelSettingsHooks) => ChannelSettingsPresentation
>("CHANNEL_SETTINGS_RENDERER", {
  providedIn: "root",
  factory: () => createChannelSettingsPresentation,
});

/** State of the channels page. Provide it on the page component, so it lives as long as the page. */
@Injectable()
export class ChannelsPageService {
  readonly #context = injectPageContext();
  readonly #page = (() => {
    warmChannelsRoute(this.#context);
    return createChannelsPageState(this.#context, inject(CHANNEL_SETTINGS_RENDERER));
  })();

  /** Everything the page shows, with its actions. */
  readonly props = this.#page.props;
}
