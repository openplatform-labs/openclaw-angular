import type { ChannelsStatusSnapshot } from "@ui/api/types.ts";
import type { JsonSchema } from "@ui/components/config-form.shared.ts";
import { i18n } from "@ui/i18n/index.ts";
import { emptyPairingSnapshot } from "@ui/pages/channels/pairing.test-support.ts";
import { describe, expect, it, vi } from "vitest";
import { button, nativeDialog, openModals } from "../../../shared/dialogs/testing/dialog-dom";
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

async function renderDetail(
  channelId: string,
  channels: ChannelsStatusSnapshot["channels"] | null,
  options: ChannelsViewOverrides & {
    label?: string;
    accounts?: ChannelsStatusSnapshot["channelAccounts"][string];
    issues?: ChannelsStatusSnapshot["statusIssues"];
  } = {},
) {
  const { accounts, issues, label = channelId, ...overrides } = options;
  const snapshot =
    channels &&
    channelSnapshot(channels, {
      channelLabels: { [channelId]: label },
      channelAccounts: accounts ? { [channelId]: accounts } : {},
      ...(issues ? { statusIssues: issues } : {}),
    });
  const page = await renderChannels(
    createChannelsViewProps(snapshot, emptyPairingSnapshot(), {
      selectedChannel: channelId,
      ...overrides,
    }),
  );
  return { ...page, detail: () => required(page.root, ".channels-detail") };
}

const facts = (root: ParentNode) =>
  Array.from(root.querySelectorAll("dt"), (node) => [
    node.textContent?.trim(),
    node.nextElementSibling?.textContent?.trim(),
  ]);
const STATE = ".channels-detail__status .settings-status";
const PROBE = ".channels-detail__check";

const CASES = [
  ["discord", "Discord", []],
  [
    "googlechat",
    "Google Chat",
    [
      ["Credential", "service-account"],
      ["Audience", "url · https://chat.example"],
    ],
  ],
  ["imessage", "iMessage", []],
  ["signal", "Signal", [["Base URL", "https://signal.example"]]],
  ["slack", "Slack", []],
  ["telegram", "Telegram", [["Mode", "polling"]]],
] satisfies Array<[string, string, Array<[string, string]>]>;

describe("the state of a channel", () => {
  it.each(CASES)("shows facts and the check of %s", async (channelId, label, extraFacts) => {
    const onRefresh = vi.fn();
    const status = {
      configured: true,
      running: true,
      baseUrl: "https://signal.example",
      credentialSource: "service-account",
      audienceType: "url",
      audience: "https://chat.example",
      mode: "polling",
    };
    const { detail } = await renderDetail(channelId, { [channelId]: status }, { label, onRefresh });
    expect(text(detail(), "h2")).toContain(label);
    expect(text(detail(), STATE)).toBe("Running");
    expect(facts(detail())).toEqual(extraFacts);
    expect(detail().textContent).not.toContain("n/a");
    required(detail(), PROBE).click();
    expect(onRefresh).toHaveBeenCalledExactlyOnceWith(true);
  });

  it.each(CASES)("opens the recommended %s before the first status", async (channelId) => {
    const { detail } = await renderDetail(channelId, null);
    expect(detail().querySelector("h2")).not.toBeNull();
    expect(detail().querySelector(STATE)).toBeNull();
    expect(detail().querySelector(PROBE)).not.toBeNull();
    expect(texts(detail(), ".channels-detail__footer button")).toEqual(["Run setup"]);
  });

  it("does not check again while a check runs", async () => {
    const onRefresh = vi.fn();
    const { detail } = await renderDetail(
      "discord",
      { discord: { configured: true, running: true } },
      { channels: { channelsLoading: true }, onRefresh },
    );
    const probe = required(detail(), PROBE);
    expect(probe.getAttribute("aria-busy")).toBe("true");
    probe.click();
    expect(onRefresh).not.toHaveBeenCalled();
  });

  it("shows a failed read, and no state while there is no status", async () => {
    const page = await renderDetail("telegram", null, {
      channels: { channelsError: "Status read failed" },
    });
    expect(text(page.detail(), STATE)).toBeUndefined();
    expect(text(page.detail(), "[role=alert]")).toBe("Status read failed");
    await page.update({ channels: { ...page.props().channels, channelsLoading: true } });
    expect(text(page.detail(), "[role=alert]")).toBe("Status read failed");
  });

  it.each([
    [null, "Not configured"],
    [{ configured: false, running: false }, "Not configured"],
    [{ configured: true, running: false }, "Configured"],
    [{ configured: true, running: true }, "Running"],
    [{ configured: true, running: true, lastError: "Closed" }, "Needs attention"],
    [{ configured: true, running: true, probe: { ok: false } }, "Needs attention"],
  ])("calls %o the same as the row", async (status, expected) => {
    const { detail } = await renderDetail("discord", { discord: status });
    expect(text(detail(), STATE)).toBe(expected);
  });

  it("keeps the facts of a bundled channel for a plugin with its id", async () => {
    const { detail } = await renderDetail(
      "signal",
      {
        signal: {
          configured: true,
          baseUrl: "https://custom.example",
          lastError: "Custom failure",
          probe: { ok: false, error: "Probe failure" },
          lastStartAt: Date.now(),
          lastProbeAt: Date.now(),
        },
      },
      { label: "Custom Signal" },
    );
    expect(text(detail(), "h2")).toContain("Custom Signal");
    expect(text(detail(), "[role=alert]")).toBe("Custom failure");
    expect(facts(detail())).toEqual([
      ["Base URL", "https://custom.example"],
      ["Last start", "just now"],
      ["Last connection check", "just now"],
      ["Connection check failed", "Probe failure"],
    ]);
  });

  it("follows the language", async () => {
    const page = await renderDetail("signal", { signal: { configured: true, running: true } });
    expect(text(page.detail(), PROBE)).toBe("Check connection");
    await i18n.setLocale("fr");
    await page.settle();
    expect(text(page.detail(), PROBE)).toBe(i18n.t("common.probe"));
    expect(text(page.detail(), PROBE)).not.toBe("Check connection");
  });
});

describe("the accounts of a channel", () => {
  const accounts = [
    { accountId: "second", name: "Support", configured: true, running: true },
    { accountId: "third", name: "Support", lastError: "Signed out" },
    { accountId: "fourth", probe: { bot: { username: "news_bot" } } },
    { accountId: "fifth" },
  ];

  it("names the account with a problem and tells equal names apart", async () => {
    const issues = ["second", "fourth", "fifth", "absent"].map((accountId) => ({
      channel: "telegram",
      accountId,
      kind: "config" as const,
      message: "Check account settings.",
    }));
    const page = await renderDetail(
      "telegram",
      { telegram: { configured: true } },
      { accounts, issues },
    );
    const labels = () => texts(page.detail(), ".channels-detail__issue strong");
    expect(labels()).toEqual(["Support · second", "@news_bot", "fifth", "absent"]);
    // The only account needs no name.
    await page.update({
      channels: {
        ...page.props().channels,
        channelsSnapshot: {
          ...page.props().channels.channelsSnapshot!,
          channelAccounts: { telegram: [accounts[0]!] },
        },
      },
    });
    expect(labels()).toEqual(["fourth", "fifth", "absent"]);
  });

  it("lists them with their state", async () => {
    const { detail } = await renderDetail(
      "telegram",
      { telegram: { configured: true } },
      { accounts },
    );
    expect(texts(detail(), "app-channel-accounts .settings-row__title")).toEqual([
      "Support",
      "Support",
      "@news_bot",
      "fifth",
    ]);
    expect(texts(detail(), "app-channel-accounts .settings-status")).toEqual([
      "Running",
      "Needs attention",
      "Not configured",
      "Not configured",
    ]);
    expect(text(detail(), "app-channel-accounts")).toContain("Signed out");
  });
});

const objectSchema = (properties: Record<string, JsonSchema>): JsonSchema => ({
  type: "object",
  properties,
});
const configSchema = objectSchema({
  channels: objectSchema({
    whatsapp: objectSchema({
      enabled: { type: "boolean" },
      name: { type: "string", title: "Display name", minLength: 2 },
      timeoutMs: { type: "integer" },
      retry: objectSchema({ attempts: { type: "integer" } }),
    }),
  }),
});
const configUiHints = {
  "channels.whatsapp.enabled": { advanced: false },
  "channels.whatsapp.name": { advanced: false },
  "channels.whatsapp.timeoutMs": { advanced: true },
  "channels.whatsapp.retry": { advanced: true },
  "channels.whatsapp.retry.attempts": { advanced: true },
};
const whatsapp = { configured: true, linked: false, running: false, connected: false };
const config = {
  configSchema,
  configUiHints,
  configForm: { channels: { whatsapp: { enabled: true, name: "Shop", timeoutMs: 5000 } } },
};
const edited = {
  configEdits: { whatsapp: [{ path: ["channels", "whatsapp", "enabled"], value: false }] },
};

describe("the settings of a channel", () => {
  it.each([true, false])("can be edited and saved only by an admin (%s)", async (canAdmin) => {
    const onConfigDiscard = vi.fn();
    const { detail } = await renderDetail(
      "whatsapp",
      { whatsapp },
      { config, ...edited, canAdmin, showAdvancedSettings: true, onConfigDiscard },
    );
    const inputs = [...detail().querySelectorAll<HTMLInputElement>("form input")];
    expect(inputs.length > 1).toBe(canAdmin);
    expect(inputs.every((input) => !input.disabled)).toBe(true);
    expect(
      detail().textContent?.includes(
        "These settings require Gateway admin access. Ask an admin for help.",
      ),
    ).toBe(!canAdmin);
    expect(required<HTMLButtonElement>(detail(), 'button[type="submit"]').disabled).toBe(!canAdmin);
    const setUp = button("Run setup", detail());
    expect([setUp.hasAttribute("disabled"), setUp.title]).toEqual(
      canAdmin ? [false, ""] : [true, "Admin access required to change channels."],
    );
    button("Discard", detail()).click();
    expect(onConfigDiscard).toHaveBeenCalledExactlyOnceWith("whatsapp");
  });

  it("keeps advanced settings behind their disclosure until they are asked for", async () => {
    const onShowAdvancedSettings = vi.fn();
    const page = await renderDetail("whatsapp", { whatsapp }, { config, onShowAdvancedSettings });
    const disclosure = () =>
      required<HTMLDetailsElement>(page.detail(), ".config-advanced-disclosure details");
    expect(page.detail().textContent).toContain("Enabled");
    expect(page.detail().textContent).not.toContain("Timeout ms");
    expect(disclosure().open).toBe(false);
    disclosure().open = true;
    disclosure().dispatchEvent(new Event("toggle"));
    expect(onShowAdvancedSettings).toHaveBeenLastCalledWith(true);
    await page.update({ showAdvancedSettings: true });
    expect(page.detail().textContent).toContain("Timeout ms");
    disclosure().open = false;
    disclosure().dispatchEvent(new Event("toggle"));
    expect(onShowAdvancedSettings).toHaveBeenLastCalledWith(false);
  });

  it("reports every change with its path", async () => {
    const onConfigPatch = vi.fn();
    const { detail } = await renderDetail("whatsapp", { whatsapp }, { config, onConfigPatch });
    const name = required<HTMLInputElement>(detail(), 'form input[type="text"]');
    expect(name.value).toBe("Shop");
    name.value = "Market";
    name.dispatchEvent(new Event("input", { bubbles: true }));
    name.dispatchEvent(new Event("change", { bubbles: true }));
    expect(onConfigPatch).toHaveBeenLastCalledWith(
      "whatsapp",
      ["channels", "whatsapp", "name"],
      "Market",
    );
  });

  it("keeps the controls while the page beside them changes", async () => {
    const page = await renderDetail("whatsapp", { whatsapp }, { config });
    const name = required<HTMLInputElement>(page.detail(), 'form input[type="text"]');
    name.focus();
    name.value = "Mark";
    await page.update({ channels: { ...page.props().channels, pairingLastSuccess: 2 } });
    expect(required(page.detail(), 'form input[type="text"]')).toBe(name);
    expect(name.value).toBe("Mark");
    expect(document.activeElement).toBe(name);
  });

  it("saves from the footer, but not while a value is wrong", async () => {
    const onConfigSave = vi.fn();
    const { detail } = await renderDetail(
      "whatsapp",
      { whatsapp },
      { config, ...edited, onConfigSave },
    );
    const form = required<HTMLFormElement>(detail(), "#channel-config-whatsapp");
    expect(required(detail(), 'button[type="submit"]').getAttribute("form")).toBe(form.id);
    const valid = vi.spyOn(form, "reportValidity").mockReturnValue(false);
    form.dispatchEvent(new Event("submit", { cancelable: true }));
    expect(onConfigSave).not.toHaveBeenCalled();
    valid.mockReturnValue(true);
    const submit = new Event("submit", { cancelable: true });
    form.dispatchEvent(submit);
    expect(submit.defaultPrevented).toBe(true);
    expect(onConfigSave).toHaveBeenCalledExactlyOnceWith("whatsapp");
  });

  it("shows that it saves, and what is saved", async () => {
    const onConfigSave = vi.fn();
    const page = await renderDetail(
      "whatsapp",
      { whatsapp },
      { config, ...edited, savingChannel: "whatsapp", onConfigSave },
    );
    const footer = () => required(page.detail(), ".channels-detail__footer");
    const save = button("Save", footer());
    expect(save.getAttribute("aria-busy")).toBe("true");
    expect(button("Discard", footer()).hasAttribute("disabled")).toBe(true);
    save.click();
    expect(onConfigSave).not.toHaveBeenCalled();
    expect(text(footer(), "[role=status]")).toBe("Unsaved changes");
    await page.update({ savingChannel: null, configEdits: {}, savedChannel: "whatsapp" });
    expect(text(footer(), "[role=status]")).toBe("Saved");
    expect(texts(footer(), "a, button")).toEqual(["Docs", "Run setup"]);
  });

  it("orders the buttons with the decision last", async () => {
    const { detail } = await renderDetail("whatsapp", { whatsapp }, { config, ...edited });
    expect(texts(detail(), ".channels-detail__footer a, .channels-detail__footer button")).toEqual([
      "Docs",
      "Run setup",
      "Discard",
      "Save",
    ]);
  });

  it.each(["whatsapp", "nostr"])("shows why %s could not be saved, escaped", async (channelId) => {
    const message = 'Gateway rejected <img src="x" onerror="alert(1)">';
    const { detail } = await renderDetail(
      channelId,
      { [channelId]: null },
      { saveFeedback: { channelId, kind: "error", message } },
    );
    const alert = required(detail(), "[role=alert]");
    expect(alert.textContent?.trim()).toBe(message);
    expect(alert.querySelector("img")).toBeNull();
  });

  it("lets a person decide about fields that were changed elsewhere", async () => {
    const onConfigConflict = vi.fn();
    const { detail } = await renderDetail(
      "whatsapp",
      { whatsapp },
      {
        config,
        ...edited,
        onConfigConflict,
        saveFeedback: {
          channelId: "whatsapp",
          kind: "conflict",
          paths: [
            ["channels", "whatsapp", "name"],
            ["channels", "whatsapp", "timeoutMs"],
          ],
        },
      },
    );
    const alert = required(detail(), ".channels-detail__feedback");
    expect(alert.getAttribute("role")).toBe("alert");
    expect(alert.textContent).toContain("Settings changed elsewhere: Display name, Timeout Ms");
    button("Reload", alert).click();
    button("Overwrite", alert).click();
    expect(onConfigConflict.mock.calls).toEqual([
      ["whatsapp", "latest"],
      ["whatsapp", "keep"],
    ]);
  });

  it.each([
    ["interrupted", "Disconnected while saving. Reconnect to check your changes."],
    ["notSaved", "Couldn’t save your changes. Save again."],
  ] as const)("says that a save was %s", async (kind, message) => {
    const { detail } = await renderDetail(
      "whatsapp",
      { whatsapp },
      { config, ...edited, saveFeedback: { channelId: "whatsapp", kind } },
    );
    expect(text(detail(), ".channels-detail__feedback")).toBe(message);
  });

  it("says what is missing without a schema", async () => {
    const page = await renderDetail("whatsapp", { whatsapp });
    expect(text(page.detail(), "form")).toBe(
      "Couldn’t load settings. Use the raw editor or try again.",
    );
    await page.update({ config: { ...page.props().config, configSchema: objectSchema({}) } });
    expect(text(page.detail(), "form")).toBe("Couldn’t load channel settings. Try again.");
    await page.update({ config: { ...page.props().config, configSchemaLoading: true } });
    expect(page.detail().querySelector("form")).toBeNull();
    expect(text(page.detail(), "app-settings-skeleton")).toBe("Loading settings…");
  });
});

it("asks the page before it closes", async () => {
  const onCloseDetail = vi.fn();
  const { detail } = await renderDetail("whatsapp", { whatsapp }, { onCloseDetail });
  const [dialog] = openModals();
  nativeDialog(dialog!).dispatchEvent(new Event("cancel", { cancelable: true }));
  expect(onCloseDetail).toHaveBeenCalledOnce();
  expect(nativeDialog(dialog!).open).toBe(true);
  required(detail(), ".oc-dialog__close").click();
  expect(onCloseDetail).toHaveBeenCalledTimes(2);
});
