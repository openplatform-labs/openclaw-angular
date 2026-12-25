import { signal } from "@angular/core";
import type { ChannelsStatusSnapshot } from "@ui/api/types.ts";
import type { PluginCatalogItem } from "@ui/lib/plugins/index.ts";
import { emptyPairingSnapshot } from "@ui/pages/channels/pairing.test-support.ts";
import { describe, expect, it, vi } from "vitest";
import type { ChannelsProps } from "../state/channel-props";
import {
  channelSnapshot,
  type ChannelsViewOverrides,
  createChannelsViewProps,
  renderChannels,
  required,
  setupChannelsDom,
  text,
  texts,
} from "../testing/channels-view-fixture";

setupChannelsDom();

const createProps = (
  snapshot: ChannelsStatusSnapshot | null,
  overrides: ChannelsViewOverrides = {},
) => createChannelsViewProps(snapshot, emptyPairingSnapshot(), overrides);

const findRow = (root: HTMLElement, label: string) => {
  const row = [...root.querySelectorAll<HTMLElement>(".channels-item")].find(
    (candidate) => text(candidate, ".settings-row__title") === label,
  );
  if (!row) throw new Error(`There is no row "${label}".`);
  return row;
};

/** The page opens the details as its state does. */
async function renderWithDetails(props: ChannelsProps) {
  const page = await renderChannels({
    ...props,
    onShowDetail: (selectedChannel) => void page.update({ selectedChannel }),
    onCloseDetail: () => void page.update({ selectedChannel: null }),
  });
  return page;
}

describe("refreshing the hub", () => {
  it("has a button for each of the two lists", async () => {
    const onRefresh = vi.fn();
    const onPairingRefresh = vi.fn();
    const { root } = await renderChannels(
      createProps(channelSnapshot({ slack: { configured: true } }), {
        channels: { channelsLastSuccess: Date.now(), pairingLastSuccess: Date.now() },
        onRefresh,
        onPairingRefresh,
      }),
    );
    const buttons = [...root.querySelectorAll<HTMLButtonElement>('button[aria-label="Refresh"]')];
    expect(buttons).toHaveLength(2);
    expect(buttons.map((refresh) => refresh.textContent?.trim())).toEqual(["", ""]);
    expect(root.textContent).not.toContain("Updated just now");
    expect(buttons.map((refresh) => refresh.title)).toEqual([
      "Updated just now",
      "Updated just now",
    ]);
    buttons[0]!.click();
    expect(onRefresh).toHaveBeenCalledExactlyOnceWith(true);
    expect(onPairingRefresh).not.toHaveBeenCalled();
    buttons[1]!.click();
    expect(onPairingRefresh).toHaveBeenCalledOnce();
  });

  it("announces a channel status failure as an alert", async () => {
    const { root } = await renderChannels(
      createProps(channelSnapshot({}), {
        channels: { channelsError: "Channel status unavailable" },
      }),
    );
    expect(texts(root, '[role="alert"]')).toEqual(["Channel status unavailable"]);
  });

  it("announces a stale refresh without adding a notice to the page", async () => {
    const { root } = await renderChannels(
      createProps(channelSnapshot({}), {
        channels: { channelsLoading: true, channelsLastSuccess: 1 },
      }),
    );
    expect(root.querySelector("app-inline-alert")).toBeNull();
    expect(text(root, ".settings-control__sr-label[role='status']")).toContain(
      "Showing the last available status",
    );
  });

  it("shows that it loads only before there is anything to show", async () => {
    const page = await renderChannels(createProps(null, { channels: { channelsLoading: true } }));
    expect(page.root.querySelector("app-loading-state")).not.toBeNull();
    expect(page.root.querySelector("app-settings-page")).toBeNull();
    await page.update({
      channels: { ...page.props().channels, channelsLoading: false, channelsError: "Timed out" },
    });
    expect(page.root.querySelector("app-loading-state")).toBeNull();
    // A new attempt keeps the page and what went wrong before.
    await page.update({ channels: { ...page.props().channels, channelsLoading: true } });
    expect(page.root.querySelector("app-loading-state")).toBeNull();
    expect(text(page.root, '[role="alert"]')).toBe("Timed out");
  });
});

const slackPlugin: PluginCatalogItem = {
  id: "slack",
  name: "Slack",
  description: "OpenClaw Slack channel plugin for channels, DMs, commands, and app events.",
  origin: "bundled",
  installed: true,
  enabled: false,
  state: "disabled",
  hasIcon: true,
};

describe("what plugins say about their channels", () => {
  it("shows name, description and icon in the row, the details and the setup", async () => {
    const pictures = (slack: string) => ({
      pluginCatalog: { plugins: [slackPlugin], diagnostics: [], mutationAllowed: true },
      pluginIconUrls: { slack },
    });
    const props = createProps(
      channelSnapshot(
        { slack: { configured: false } },
        { channelDetailLabels: { slack: "Legacy channel subtitle" } },
      ),
      {
        presentation: pictures("blob:slack-plugin-icon"),
        selectedChannel: "slack",
        wizardHost: {
          state: () => ({ phase: "error", channel: "slack", message: "Setup failed" }),
        },
      },
    );
    const page = await renderChannels(props);
    const { root } = page;
    const row = required(root, "#channelsPage\\.setup\\.slack");
    expect(text(row, ".settings-row__title")).toBe("Slack");
    expect(text(row, ".settings-row__desc")).toBe(slackPlugin.description);
    expect(text(root, ".channels-wizard h2")).toBe("Set up Slack");
    expect(root.textContent).not.toContain("Legacy channel subtitle");

    const places = ["#channelsPage\\.setup\\.slack", ".channels-detail h2", ".channels-wizard h2"];
    const sources = () =>
      places.map((place) => root.querySelector(`${place} img`)?.getAttribute("src"));
    expect(sources()).toEqual(places.map(() => "blob:slack-plugin-icon"));
    const originals = places.map((place) => required(root, `${place} img`));

    originals.forEach((image) => image.dispatchEvent(new Event("error")));
    await page.update();
    expect(sources()).toEqual(places.map(() => undefined));
    for (const place of places) {
      expect(root.querySelector(`${place} app-channel-icon`)?.textContent).toContain("SL");
    }

    const presentation = { ...props.presentation, ...pictures("blob:replacement") };
    await page.update({ presentation });
    expect(sources()).toEqual(places.map(() => "blob:replacement"));
    await page.update({ presentation: { ...presentation, pluginIconUrls: {} } });
    expect(sources()).toEqual(places.map(() => undefined));
  });
});

describe("setting up channels", () => {
  it("says that there is none only after the status confirms it", async () => {
    const page = await renderChannels(createProps(null));
    expect(page.root.querySelector(".channels-empty")).toBeNull();
    await page.update({
      channels: { ...page.props().channels, channelsSnapshot: channelSnapshot({}) },
    });
    expect(text(page.root, ".channels-empty")).toBe("No channels yet.");
  });

  it("keeps recommended channels available after one channel is configured", async () => {
    const onStartSetup = vi.fn();
    const { root } = await renderChannels(
      createProps(
        channelSnapshot(
          { slack: { configured: true } },
          {
            channelLabels: { slack: "Slack" },
            channelMeta: [{ id: "slack", label: "Slack", detailLabel: "Slack Bot" }],
          },
        ),
        { onStartSetup },
      ),
    );
    const available = texts(root, ".channels-item__detail .settings-row__title");
    expect(available).toEqual([
      "whatsapp",
      "telegram",
      "discord",
      "googlechat",
      "signal",
      "imessage",
      "nostr",
    ]);
    const buttons = [
      ...root.querySelectorAll<HTMLButtonElement>(
        ".channels-item > .settings-row__control > button",
      ),
    ];
    expect(buttons.map((setUp) => setUp.getAttribute("aria-label"))).toEqual(
      available.map((label) => `Set up ${label}`),
    );
    buttons.forEach((setUp) => setUp.click());
    expect(onStartSetup.mock.calls.map(([channelId]) => channelId)).toEqual(available);
    required<HTMLButtonElement>(root, "#channelsPage\\.browseAll").click();
    expect(onStartSetup).toHaveBeenLastCalledWith(null);
  });

  it("tells a viewer without admin rights why nothing can be set up", async () => {
    const { root } = await renderChannels(
      createProps(channelSnapshot({ telegram: { configured: false } }), { canAdmin: false }),
    );
    expect(text(root, '[role="note"]')).toContain(
      "You can view channels, but only admins can change them.",
    );
    expect(texts(root, "button")).not.toContain("Set up");
    expect(root.textContent).not.toContain("More channels…");
  });

  it("refuses to start a setup without a connection", async () => {
    const { root } = await renderChannels(
      createProps(channelSnapshot({ telegram: { configured: false } }), {
        channels: { connected: false },
      }),
    );
    const buttons = root.querySelectorAll<HTMLButtonElement>(
      ".channels-item > .settings-row__control > button, #channelsPage\\.browseAll",
    );
    expect(buttons.length).toBeGreaterThan(1);
    expect([...buttons].every((setUp) => setUp.disabled)).toBe(true);
  });

  it("asks to save first, on the page or in the details that are open", async () => {
    const page = await renderChannels(
      createProps(channelSnapshot({ telegram: { configured: true } }), {
        wizardHost: { blockedByDirtyConfig: signal(true) },
        configEdits: { telegram: [{ path: ["channels", "telegram", "token"], value: "x" }] },
      }),
    );
    const notice = "Save or discard your settings changes before starting setup.";
    expect(texts(page.root, "app-settings-page app-inline-alert")).toEqual([notice]);
    expect(text(findRow(page.root, "telegram"), ".settings-row__desc")).toBe("Unsaved changes");
    await page.update({ selectedChannel: "telegram" });
    expect(texts(page.root, "app-settings-page app-inline-alert")).toEqual([]);
    expect(texts(page.root, ".channels-detail__feedback app-inline-alert")).toEqual([notice]);
  });
});

describe("rows that move", () => {
  it.each([
    { list: "connected", action: "details", update: "reorder" },
    { list: "available", action: "details", update: "reorder" },
    { list: "available", action: "setup", update: "reorder" },
    { list: "available", action: "details", update: "connect" },
    { list: "available", action: "setup", update: "connect" },
  ])(
    "keeps $list $action clicks on their channel after a status $update",
    async ({ list, action, update }) => {
      const configured = list === "connected";
      const snapshot = channelSnapshot(
        { whatsapp: { configured }, telegram: { configured } },
        { channelLabels: { whatsapp: "WhatsApp", telegram: "Telegram" } },
      );
      const onAction = vi.fn();
      const page = await renderChannels(
        createProps(
          snapshot,
          action === "setup" ? { onStartSetup: onAction } : { onShowDetail: onAction },
        ),
      );
      const row = findRow(page.root, "Telegram");
      const target =
        row instanceof HTMLButtonElement
          ? row
          : required<HTMLButtonElement>(
              row,
              action === "setup" ? ".settings-row__control > button" : ".channels-item__detail",
            );
      await page.update({
        channels: {
          ...page.props().channels,
          channelsSnapshot: {
            ...snapshot,
            ts: 2,
            ...(update === "connect"
              ? { channels: { ...snapshot.channels, whatsapp: { configured: true } } }
              : { channelOrder: ["telegram", "whatsapp"] }),
          },
        },
      });
      expect(page.root.contains(target)).toBe(true);
      target.click();
      expect(onAction).toHaveBeenCalledExactlyOnceWith("telegram");
    },
  );

  it.each([true, false])("keeps the focus on a channel that changes lists", async (connects) => {
    const snapshot = (configured: boolean) => channelSnapshot({ telegram: { configured } });
    const page = await renderChannels(createProps(snapshot(!connects)));
    const before = required<HTMLButtonElement>(page.root, '[data-channel-detail="telegram"]');
    before.focus();
    await page.update({
      channels: { ...page.props().channels, channelsSnapshot: snapshot(connects) },
    });
    const after = required(page.root, '[data-channel-detail="telegram"]');
    expect(after).not.toBe(before);
    expect(document.activeElement).toBe(after);
  });

  it("leaves the focus alone when it is elsewhere", async () => {
    const page = await renderChannels(
      createProps(channelSnapshot({ telegram: { configured: false } })),
    );
    const browse = required<HTMLButtonElement>(page.root, "#channelsPage\\.browseAll");
    browse.focus();
    await page.update({
      channels: {
        ...page.props().channels,
        channelsSnapshot: channelSnapshot({ telegram: { configured: true } }),
      },
    });
    expect(document.activeElement).toBe(browse);
  });

  it.each([true, false])(
    "returns the focus from the details to the row (row replaced: %s)",
    async (replaced) => {
      const page = await renderWithDetails(
        createProps(channelSnapshot({ telegram: { configured: false } })),
      );
      const opener = required<HTMLButtonElement>(page.root, '[data-channel-detail="telegram"]');
      opener.focus();
      opener.click();
      await page.settle();
      expect(page.root.querySelector(".channels-detail")).not.toBeNull();
      if (replaced) {
        await page.update({
          channels: {
            ...page.props().channels,
            channelsSnapshot: channelSnapshot({ telegram: { configured: true } }),
          },
        });
      }
      required<HTMLButtonElement>(page.root, ".channels-detail .oc-dialog__close").click();
      await page.settle();
      expect(page.root.querySelector(".channels-detail")).toBeNull();
      const row = required(page.root, '[data-channel-detail="telegram"]');
      expect(row === opener).toBe(!replaced);
      expect(document.activeElement).toBe(row);
    },
  );

  it.each([false, true])(
    "opens a channel with an unusual id without values of other objects (configured: %s)",
    async (configured) => {
      const page = await renderWithDetails(
        createProps(
          channelSnapshot(
            { ["__proto__"]: { configured, running: configured } },
            { channelLabels: { ["__proto__"]: "Custom channel" } },
          ),
        ),
      );
      required<HTMLButtonElement>(page.root, '[data-channel-detail="__proto__"]').click();
      await page.settle();
      const detail = required(page.root, ".channels-detail");
      expect(text(detail, "h2")).toContain("Custom channel");
      expect(text(detail, ".channels-detail__status .settings-status")).toBe(
        configured ? "Running" : "Not configured",
      );
      expect(texts(detail, ".channels-detail__footer button")).toEqual(["Run setup"]);
      expect(detail.textContent).not.toContain("n/a");
    },
  );
});

describe("channel status issues", () => {
  const running = (overrides: Partial<ChannelsStatusSnapshot> = {}) =>
    channelSnapshot(
      {
        discord: { configured: true, running: true, connected: true, lastError: null },
        slack: { configured: true, running: true },
      },
      {
        channelLabels: { discord: "Discord", slack: "Slack" },
        channelAccounts: {
          discord: [
            { accountId: "default", configured: true, running: true, lastError: null },
            { accountId: "community", configured: true, running: true, lastError: null },
          ],
        },
        channelDefaultAccountId: { discord: "default" },
        ...overrides,
      },
    );

  it("shows account policy and pending reload issues without hiding a running transport", async () => {
    const statusIssues: NonNullable<ChannelsStatusSnapshot["statusIssues"]> = [
      {
        channel: "discord",
        accountId: "community",
        kind: "config",
        message: "Guild messages are blocked because the guild allowlist is empty.",
        fix: "Add the intended guild to the allowlist.",
      },
      {
        channel: "discord",
        accountId: "community",
        kind: "runtime",
        message: "Channel restart is pending while active work drains.",
        fix: "Wait for active work to finish, then refresh status.",
      },
    ];
    const page = await renderWithDetails(createProps(running({ statusIssues })));
    const discord = findRow(page.root, "Discord");
    expect(text(discord, ".settings-status")).toBe("Needs attention");
    expect(text(discord, ".settings-row__desc")).toBe(statusIssues[0]!.message);
    expect(text(findRow(page.root, "Slack"), ".settings-status")).toBe("Running");

    discord.click();
    await page.settle();
    const detail = required(page.root, ".channels-detail");
    const notices = detail.querySelectorAll('[role="note"]');
    expect(notices).toHaveLength(1);
    expect(text(detail, ".channels-detail__status .settings-status")).toBe("Needs attention");
    for (const issue of statusIssues) {
      expect(notices[0]!.textContent).toContain("community");
      expect(notices[0]!.textContent).toContain(issue.message);
      expect(notices[0]!.textContent).toContain(issue.fix);
    }

    await page.update({
      channels: { ...page.props().channels, channelsSnapshot: running({ ts: 2 }) },
    });
    expect(text(findRow(page.root, "Discord"), ".settings-status")).toBe("Running");
    expect(page.root.querySelector('.channels-detail [role="note"]')).toBeNull();
    expect(page.root.textContent).not.toContain(statusIssues[0]!.message);
  });

  it("escapes and redacts the text of plugins", async () => {
    const { root } = await renderChannels(
      createProps(
        running({
          statusIssues: [
            {
              channel: "discord",
              accountId: "<b>community</b>",
              kind: "config",
              message: 'Policy blocks <img src="x" onerror="alert(1)"> with Bearer abcdefghijkl',
              fix: "Check <script>alert(1)</script> with Bearer mnopqrstuvwxyz",
            },
          ],
        }),
        { selectedChannel: "discord" },
      ),
    );
    const row = findRow(root, "Discord");
    const notice = required(root, '.channels-detail [role="note"]');
    expect(row.textContent).toContain('<img src="x" onerror="alert(1)"> with Bearer [redacted]');
    expect(notice.textContent).toContain("<b>community</b>");
    expect(notice.textContent).toContain("<script>alert(1)</script> with Bearer [redacted]");
    expect(root.textContent).not.toContain("abcdefghijkl");
    expect(root.textContent).not.toContain("mnopqrstuvwxyz");
    expect(row.querySelector(".settings-row__desc img")).toBeNull();
    expect(notice.querySelector("b, img, script")).toBeNull();
  });

  it("keeps transport failures and partial checks apart from policy issues", async () => {
    const snapshot = running({ partial: true, warnings: ["Slack probe timed out.", " "] });
    snapshot.channels["discord"] = {
      configured: true,
      running: true,
      lastError: "Connection closed",
    };
    const { root } = await renderChannels(createProps(snapshot, { selectedChannel: "discord" }));
    expect(text(findRow(root, "Discord"), ".settings-status")).toBe("Needs attention");
    expect(text(findRow(root, "Slack"), ".settings-status")).toBe("Running");
    expect(text(root, ".channels-detail [role=alert]")).toBe("Connection closed");
    expect(text(root, "app-settings-page app-inline-alert")).toBe(
      "Couldn’t check some channels. Refresh to try again. Slack probe timed out.",
    );
    expect(root.querySelector('.channels-detail [role="note"]')).toBeNull();
  });
});
