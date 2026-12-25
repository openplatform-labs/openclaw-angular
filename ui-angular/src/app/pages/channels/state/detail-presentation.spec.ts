import { expect, it } from "vitest";
import discord from "@ui/../../extensions/discord/control-ui.channel-detail.json";
import googlechat from "@ui/../../extensions/googlechat/control-ui.channel-detail.json";
import imessage from "@ui/../../extensions/imessage/control-ui.channel-detail.json";
import signal from "@ui/../../extensions/signal/control-ui.channel-detail.json";
import slack from "@ui/../../extensions/slack/control-ui.channel-detail.json";
import telegram from "@ui/../../extensions/telegram/control-ui.channel-detail.json";
import { channelDetailPresentations } from "./detail-presentation";

it("matches the manifests the channel plugins ship", () => {
  expect([...channelDetailPresentations.values()]).toEqual([
    discord,
    googlechat,
    imessage,
    signal,
    slack,
    telegram,
  ]);
});
