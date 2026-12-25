import { registerSessionNavigationEnglish } from "@ui/i18n/locales/en-session-navigation.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SESSION_KEY } from "../../../../pages/chat/pane/testing/pane-core-fixture";
import { memoryStorage } from "../../../../pages/chat/send-engine/testing/chat-send-host";
import { message } from "../../../../pages/chat/live-events/testing/live-chat-fixture";
import { prepareJsdomForComposer } from "../testing/composer-page";
import { openPaneComposer } from "../testing/pane-composer-page";

prepareJsdomForComposer();
registerEnglishCatalog(registerSessionNavigationEnglish);
beforeEach(() => {
  vi.stubGlobal("sessionStorage", memoryStorage());
  vi.stubGlobal("localStorage", memoryStorage());
});

describe("the composer of a pane", () => {
  it("sends, sends more during the run, and stops, through the gateway", async () => {
    const page = await openPaneComposer();
    expect(page.primary().disabled).toBe(true);
    await page.type("What now?");
    expect(page.pane.core.composer.draft()).toBe("What now?");
    expect(page.primary().getAttribute("aria-label")).toBe(t("chat.runControls.sendMessage"));
    page.primary().click();
    await vi.waitFor(() => expect(page.calls("chat.send")).toHaveLength(1));
    await page.settle();
    const [sent] = page.calls("chat.send");
    expect(sent?.params).toMatchObject({ sessionKey: SESSION_KEY, message: "What now?" });
    expect(page.textarea().value).toBe("");

    const runId = String(sent?.params["idempotencyKey"]);
    page.chat(runId, "delta", { message: message("assistant", "Work") });
    await page.settle();
    expect(page.primary().classList.contains("chat-send-btn--stop")).toBe(true);
    await page.type("And then?");
    expect(page.primary().classList.contains("chat-send-btn--stop")).toBe(false);
    await page.press("Enter");
    expect(page.textarea().value).toBe("");
    await vi.waitFor(() => expect(page.calls("chat.send")).toHaveLength(2));
    expect(page.calls("chat.send")[1]?.params).toMatchObject({ message: "And then?" });
    await page.settle();
    page.primary().click();
    await page.settle();
    expect(page.calls("chat.abort")).toHaveLength(1);
  });

  it("keeps the text, and says why, without the right to send", async () => {
    const page = await openPaneComposer({ scopes: ["operator.read"] });
    expect(page.textarea().disabled).toBe(true);
    const reason = t("chat.sessionSharing.scopeReadOnlyNotice");
    expect(page.get(".agent-chat__composer-status-band").textContent).toContain(reason);
    page.composer.actions.submit();
    await page.settle();
    expect(page.calls("chat.send")).toEqual([]);
  });

  it("keeps what is written while the connection is lost", async () => {
    const page = await openPaneComposer();
    await page.type("Not lost");
    page.disconnect();
    await page.settle();
    expect(page.textarea().value).toBe("Not lost");
    page.reconnect();
    await page.settle();
    expect(page.textarea().value).toBe("Not lost");
    expect(page.primary().disabled).toBe(false);
  });

  it("closes the commands when the text becomes a goal, so that Escape leaves the goal", async () => {
    const page = await openPaneComposer();
    await page.type("/goal sta");
    expect(page.root.querySelector(".slash-menu")).not.toBeNull();
    await page.type("/goal land it");
    expect(page.textarea().value).toBe("land it");
    expect(page.root.querySelector(".agent-chat__goal-mode")).not.toBeNull();
    expect(page.root.querySelector(".slash-menu")).toBeNull();
    await page.press("Escape");
    expect(page.root.querySelector(".agent-chat__goal-mode")).toBeNull();
    expect(page.textarea().value).toBe("land it");
  });

  it("starts a goal from the list, with the text after the command", async () => {
    const page = await openPaneComposer();
    await page.type("/goa land it", 4);
    expect(page.get(".slash-menu").textContent).toContain("Goal");
    await page.press("Enter");
    expect(page.root.querySelector(".agent-chat__goal-mode")).not.toBeNull();
    expect(page.textarea().value).toBe("land it");
    expect(page.root.querySelector(".slash-menu")).toBeNull();
    expect(page.calls("chat.send")).toEqual([]);
  });
});
