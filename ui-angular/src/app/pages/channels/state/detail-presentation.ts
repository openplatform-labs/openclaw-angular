export type ChannelDetailPresentation = {
  pluginId: string;
  titleKey: string;
  subtitleKey: string;
  extraFacts?: ("credential" | "audience" | "baseUrl" | "mode")[];
  runningWhenStatusMissing?: "unknown";
  accounts?: {
    minimumCount: number;
    titleSource: "botUsername" | "name";
    showConfigured: boolean;
    status: "running" | "runningOrConfigured";
  };
};

/**
 * Copy of extensions/<id>/control-ui.channel-detail.json, which ui/ collects with Vite's
 * import.meta.glob. detail-presentation.spec.ts fails when the manifests change.
 */
const presentations: readonly ChannelDetailPresentation[] = [
  {
    pluginId: "discord",
    titleKey: "channels.discord.title",
    subtitleKey: "channels.discord.subtitle",
  },
  {
    pluginId: "googlechat",
    titleKey: "channels.googleChat.title",
    subtitleKey: "channels.googleChat.subtitle",
    extraFacts: ["credential", "audience"],
    runningWhenStatusMissing: "unknown",
  },
  {
    pluginId: "imessage",
    titleKey: "channels.imessage.title",
    subtitleKey: "channels.imessage.subtitle",
  },
  {
    pluginId: "signal",
    titleKey: "channels.signal.title",
    subtitleKey: "channels.signal.subtitle",
    extraFacts: ["baseUrl"],
  },
  {
    pluginId: "slack",
    titleKey: "channels.slack.title",
    subtitleKey: "channels.slack.subtitle",
  },
  {
    pluginId: "telegram",
    titleKey: "channels.telegram.title",
    subtitleKey: "channels.telegram.subtitle",
    extraFacts: ["mode"],
    accounts: {
      minimumCount: 2,
      titleSource: "botUsername",
      showConfigured: true,
      status: "running",
    },
  },
];

export const channelDetailPresentations: ReadonlyMap<string, ChannelDetailPresentation> = new Map(
  presentations.map((presentation) => [presentation.pluginId, presentation]),
);
