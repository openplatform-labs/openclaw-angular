import { registerTerminalEnglish } from "@ui/i18n/locales/en-terminal.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { flush } from "../../agents/state/testing/page-root";
import { ChatPreferences } from "./chat-preferences";
import {
  button,
  enterText,
  renderAppearancePart,
  required,
  selectedValue,
  selectValue,
} from "./testing/appearance-fixture";

type Field = HTMLElementTagNameMap["cds-text-input"];
const widthOf = (row: HTMLElement) => required<Field>(row, "cds-text-input");
const radio = (row: HTMLElement, value: string) =>
  required<HTMLElementTagNameMap["cds-radio-button"]>(row, `cds-radio-button[value="${value}"]`);

it("validates and changes the browser-local chat width", () => {
  const { props, row } = renderAppearancePart(ChatPreferences);
  const { onAppearanceChange } = props();
  const width = row("local.chatMessageMaxWidth");

  enterText(widthOf(width), " min(1280px,  82%) ");
  expect(onAppearanceChange).toHaveBeenCalledExactlyOnceWith({
    chatMessageMaxWidth: "min(1280px, 82%)",
  });
  expect(widthOf(width).value).toBe("min(1280px, 82%)");

  enterText(widthOf(width), "960px; color: red");
  expect(required(width, '[role="alert"]').textContent).toContain("Enter a CSS width such as");
  expect(widthOf(width).invalid).toBe(true);
  expect(widthOf(width).value).toBe("960px; color: red");
  expect(onAppearanceChange).toHaveBeenCalledTimes(1);

  enterText(widthOf(width), "960px", false);
  expect(required(width, '[role="alert"]').textContent).toBe("");
});

it("resets a width that was chosen", () => {
  const { props, row, update } = renderAppearancePart(ChatPreferences);
  const reset = button(row("local.chatMessageMaxWidth"), "Reset");
  reset.click();
  expect(props().onAppearanceChange).not.toHaveBeenCalled();
  update({ chatMessageMaxWidth: "48rem" });
  reset.click();
  expect(props().onAppearanceChange).toHaveBeenCalledExactlyOnceWith({
    chatMessageMaxWidth: undefined,
  });
});

it("keeps a width that is being typed through other changes and a new translation", () => {
  const { props, row, update } = renderAppearancePart(ChatPreferences);
  const width = widthOf(row("local.chatMessageMaxWidth"));
  enterText(width, "max-content", false);
  update({ chatShowTaskProgress: false });
  expect(widthOf(row("local.chatMessageMaxWidth"))).toBe(width);
  expect(width.value).toBe("max-content");
  registerEnglishCatalog(() => registerTerminalEnglish());
  flush();
  expect(width.value).toBe("max-content");
  expect(props().onAppearanceChange).not.toHaveBeenCalled();
  width.dispatchEvent(new Event("change", { bubbles: true }));
  expect(props().onAppearanceChange).toHaveBeenCalledWith({ chatMessageMaxWidth: "max-content" });
  update({ chatMessageMaxWidth: "48rem" });
  expect(width.value).toBe("48rem");
});

it("marks browser follow-up overrides and resets them to the server", () => {
  const { element, props } = renderAppearancePart(ChatPreferences, {
    chatFollowUpMode: "queue",
    chatFollowUpModeOverridden: true,
  });
  expect(element.textContent).toContain("Overriding server default (steer)");
  button(element, "Reset to server default").click();
  expect(props().resetChatFollowUpMode).toHaveBeenCalledOnce();
  expect(props().onAppearanceChange).not.toHaveBeenCalled();
});

it("offers the default of the server and the two follow-up modes", () => {
  const { element, props, row } = renderAppearancePart(ChatPreferences);
  const followUps = required(element, "[data-settings-follow-up-mode]");
  expect(selectedValue(followUps)).toBe("server");
  expect(followUps.textContent).toContain("Server default (steer)");
  expect(row("local.chatFollowUpMode").textContent).not.toContain("Overriding server default");
  selectValue(followUps, "queue");
  expect(props().onAppearanceChange).toHaveBeenLastCalledWith({ chatFollowUpMode: "queue" });
});

it("keeps the send shortcut that the account stores editable", async () => {
  const { props, row, settled } = renderAppearancePart(ChatPreferences, {
    chatSendShortcutOverridden: true,
    chatSendShortcutProvenance: "synced",
  });
  await settled();
  const shortcut = row("local.chatSendShortcut");
  expect(shortcut.textContent).toContain(
    "Desktop only. On mobile, Enter adds a new line; use the Send button to send.",
  );
  expect(radio(shortcut, "enter").checked).toBe(true);
  expect(required(shortcut, '[data-test-id="send-shortcut-enter"]')).toBe(radio(shortcut, "enter"));
  expect(props().onAppearanceChange).not.toHaveBeenCalled();
  radio(shortcut, "modifier-enter").click();
  expect(props().onAppearanceChange).toHaveBeenCalledExactlyOnceWith({
    chatSendShortcut: "modifier-enter",
  });
});

it("shows pending synced preferences without claiming they already synced", () => {
  const { row } = renderAppearancePart(ChatPreferences, {
    chatFollowUpMode: "queue",
    chatFollowUpModeOverridden: true,
    chatFollowUpModeProvenance: "pending",
  });
  expect(row("local.chatFollowUpMode").textContent).toContain("Waiting to sync.");
  expect(row("local.chatFollowUpMode").textContent).not.toContain("Synced across your devices");
});

it("stores where links open, also when the choice for GitHub is made again", async () => {
  const { props, row, settled } = renderAppearancePart(ChatPreferences);
  await settled();
  const { onAppearanceChange } = props();
  const github = row("local.openGitHubLinksExternally");
  expect(radio(github, "reader").checked).toBe(true);
  radio(github, "reader").click();
  expect(onAppearanceChange).toHaveBeenLastCalledWith({ openGitHubLinksExternally: false });
  radio(github, "github").click();
  expect(onAppearanceChange).toHaveBeenLastCalledWith({ openGitHubLinksExternally: true });

  const outside = row("local.openLinksExternally");
  expect(required<HTMLElementTagNameMap["cds-toggle"]>(outside, "cds-toggle").toggled).toBe(false);
  outside.click();
  expect(onAppearanceChange).toHaveBeenLastCalledWith({ openLinksExternally: true });
});

it("lets the collapsed progress be chosen only while progress is shown", () => {
  const { patch, row, update } = renderAppearancePart(ChatPreferences);
  row("local.chatCollapseTaskProgress").click();
  expect(patch).toHaveBeenCalledExactlyOnceWith({ chatCollapseTaskProgress: true });
  update({ chatShowTaskProgress: false });
  row("local.chatCollapseTaskProgress").click();
  expect(patch).toHaveBeenCalledOnce();
});
