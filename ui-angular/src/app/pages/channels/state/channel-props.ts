import type { ApplicationContext } from "@ui/app/context.ts";
import type { GatewayPageBinding } from "@ui/lib/gateway-page-binding.ts";
import type {
  ChannelSettingsPresentation,
  ChannelsProps as SourceChannelsProps,
} from "@ui/pages/channels/view.types.ts";
import type { createChannelSetup } from "./wizard-setup";

export type { ChannelSettingsPresentation } from "@ui/pages/channels/view.types.ts";

export type ChannelMutation = "config" | "pairing" | "whatsapp" | "wizard";

/** Everything the channels view reads and calls. */
export type ChannelsProps = Omit<SourceChannelsProps, "wizardHost"> & {
  wizardHost: ReturnType<typeof createChannelSetup>;
};

export type ChannelSettingsHooks = {
  getContext: () => ApplicationContext;
  getProps: () => ChannelsProps;
  getConnection: () => GatewayPageBinding;
};

/** For a page without settings views of plugins: every form is generic. */
export const NO_NATIVE_CHANNEL_SETTINGS: ChannelSettingsPresentation = {
  has: () => false,
  sync: () => {},
  reset: () => {},
  attach: () => () => {},
};
