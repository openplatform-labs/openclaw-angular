import { i18n } from "@ui/i18n/index.ts";
import type { GuestWelcomeHandle, GuestWelcomePresentation } from "@ui/app/guest-welcome-handle.ts";
import { de } from "@ui/i18n/locales/de.ts";
import type { FallbackStatus } from "@ui/pages/chat/tool-stream-contract.ts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderView } from "../../../questions-approvals/testing/view-page";
import { prepareJsdomForComposer, provideComposerApplication } from "../testing/composer-page";
import { ChatComposerDisabledBanner } from "./chat-composer-disabled-banner";
import { ComposerStatusBand } from "./composer-status-band";
import { GuestWelcomeStatus } from "./composer-status-view";
import { ComposerFallbackIndicator } from "./fallback-indicator";
import { bannerNotice, type BannerNotice } from "../../../../pages/chat/view";

prepareJsdomForComposer();
afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  await i18n.setLocale("en");
});

const CLEARED: FallbackStatus = {
  phase: "cleared",
  selected: "provider/selected",
  active: "provider/selected",
  previous: "provider/active",
  attempts: ["provider/selected: rate limit"],
  occurredAt: 900,
};

describe("the notice that a model answers again", () => {
  const show = (status: FallbackStatus) => {
    provideComposerApplication();
    vi.spyOn(Date, "now").mockReturnValue(1_000);
    return renderView(ComposerFallbackIndicator, { status });
  };

  it.each([undefined, "active"] as const)("says nothing in phase %s", async (phase) => {
    const page = await show({ ...CLEARED, phase, active: "provider/active" });
    expect(page.root.childElementCount).toBe(0);
  });

  it("renders translated recovery details in the notice and tooltip", async () => {
    await i18n.setLocale("de");
    const page = await show(CLEARED);
    const texts = de["chat"];
    const german = (key: string, values: Record<string, string>) => {
      const group = typeof texts === "object" ? texts["composer"] : undefined;
      const text = typeof group === "object" ? group[key] : undefined;
      if (typeof text !== "string") {
        throw new Error(`No German text for ${key}`);
      }
      return text.replaceAll(/\{(\w+)\}/gu, (_match, name: string) => values[name] ?? "");
    };
    const notice = page.get('[role="status"]');
    expect(page.text(notice)).toBe(german("fallbackCleared", { model: "provider/selected" }));
    expect(notice.getAttribute("aria-label")).toBe(
      [
        german("fallbackSelected", { model: "provider/selected" }),
        german("fallbackCurrent", { model: "provider/selected" }),
        german("fallbackPrevious", { model: "provider/active" }),
        german("fallbackAttempts", { attempts: "provider/selected: rate limit" }),
      ].join(" • "),
    );
  });

  it("keeps the localized automatic speed", async () => {
    await i18n.setLocale("th");
    const page = await show({ ...CLEARED, requestedFastMode: "auto", attempts: [] });
    const notice = page.get('[role="status"]');
    expect(notice.textContent).toContain("อัตโนมัติ");
    expect(notice.getAttribute("aria-label")).toContain("อัตโนมัติ");
  });
});

describe("the line above the composer", () => {
  it("opens text that does not fit, by the line or its button, and keeps the focus", async () => {
    provideComposerApplication();
    vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(500);
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(200);
    const page = await renderView(ComposerStatusBand, { text: "Long", expandable: true });
    const band = page.get(".agent-chat__composer-status-band");
    const button = page.get(".chat-inline-disclosure");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    const press = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
    band.dispatchEvent(press);
    expect(press.defaultPrevented).toBe(true);
    await page.click(band);
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(band.classList.contains("agent-chat__composer-status-band--wrap")).toBe(true);
    await page.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("false");
    await page.set({ expandable: false });
    expect(page.query(".chat-inline-disclosure")).toBeNull();
  });
});

describe("the banner that says why the user cannot write", () => {
  type Source = Parameters<typeof bannerNotice>[0];
  const show = (banner: Source) => {
    provideComposerApplication();
    return renderView(ChatComposerDisabledBanner, { banner: bannerNotice(banner) });
  };

  it.each(["action", "stop"] as const)(
    "keeps the focus on %s and its current callback through a change",
    async (kind) => {
      const initial = vi.fn();
      const current = vi.fn();
      const controls = (callback: () => void) =>
        kind === "stop"
          ? { stop: { onAbort: callback } }
          : { actionLabel: "Unarchive", onAction: callback };
      const page = await show({
        kind: "composer-replacement",
        text: "Archived.",
        ...controls(initial),
      });
      const selector = kind === "stop" ? '[aria-label="Stop generating"]' : "button";
      const action = page.get<HTMLButtonElement>(selector);
      action.focus();
      const text = "The session status changed.";
      const next: Source = { kind: "composer-replacement", text, ...controls(current) };
      await page.set({ banner: bannerNotice(next) });
      expect(page.root.textContent).toContain(text);
      expect(page.query(selector)).toBe(action);
      expect(document.activeElement).toBe(action);
      action.click();
      expect(initial).not.toHaveBeenCalled();
      expect(current).toHaveBeenCalledOnce();
      if (kind === "stop") {
        await page.set({
          banner: bannerNotice({ kind: "composer-replacement", text: "This subagent finished." }),
        });
        expect(page.query(selector)).toBeNull();
      }
    },
  );

  it("disables its action with the reason of the change", async () => {
    const onAction = vi.fn();
    const reason = "Operator write access is required.";
    const page = await show({
      kind: "composer-replacement",
      text: "Archived.",
      actionLabel: "Unarchive",
      onAction,
      disabledReason: reason,
    });
    const action = page.button("Unarchive");
    expect(action.disabled).toBe(true);
    expect(action.title).toBe(reason);
    action.click();
    expect(onAction).not.toHaveBeenCalled();
  });

  it("renders a standard primary action with progress feedback", async () => {
    const page = await show({
      kind: "composer-replacement",
      title: "This session is archived.",
      text: "Unarchive this session to continue.",
      tone: "neutral",
      icon: "warning",
      actionLabel: "Unarchive",
      actionStyle: "primary",
      onAction: vi.fn(),
      busy: true,
      busyLabel: "Restoring…",
    });
    const banner = page.get(".agent-chat__disabled-banner");
    expect(banner.classList.contains("agent-chat__disabled-banner--neutral")).toBe(true);
    expect(page.query(".agent-chat__disabled-banner-icon")).not.toBeNull();
    expect(page.text(page.query(".agent-chat__disabled-banner-title"))).toBe(
      "This session is archived.",
    );
    expect(page.text(page.query(".agent-chat__disabled-banner-detail"))).toBe(
      "Unarchive this session to continue.",
    );
    const action = page.get<HTMLButtonElement>(".agent-chat__disabled-banner-action");
    expect(action.dataset["kind"]).toBe("primary");
    expect(action.textContent).toContain("Restoring…");
    expect(action.getAttribute("aria-busy")).toBe("true");
  });

  it("offers Stop in place of the composer only while a run goes on", async () => {
    const stop = vi.fn();
    const page = await show({ kind: "composer-replacement", text: "Archived." });
    expect(page.query(".chat-send-btn--stop")).toBeNull();
    await page.set({ abortable: true, stop });
    page.get(".chat-send-btn--stop").click();
    expect(stop).toHaveBeenCalledOnce();
    const above: BannerNotice = bannerNotice({ kind: "above-composer", text: "Private." });
    await page.set({ banner: above });
    expect(page.query(".chat-send-btn--stop")).toBeNull();
  });
});

describe("the welcome session of a guest", () => {
  function welcomeOwner() {
    let presentation: GuestWelcomePresentation = { kind: "hidden" };
    const listeners = new Set<() => void>();
    const publish = (next: GuestWelcomePresentation) => {
      presentation = next;
      listeners.forEach((listener) => listener());
    };
    const owner: GuestWelcomeHandle = {
      get presentation() {
        return presentation;
      },
      retry: vi.fn(() => publish({ kind: "pending" })),
      start: () => () => undefined,
      subscribe(listener) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    };
    return { owner, publish, listeners };
  }

  it("follows its live owner, and says what failed as text", async () => {
    provideComposerApplication();
    const first = welcomeOwner();
    const second = welcomeOwner();
    const page = await renderView(GuestWelcomeStatus, { owner: first.owner });
    const status = () => page.query(".chat-guest-welcome-status");
    const busy = () => page.query('.chat-guest-welcome-status [aria-busy="true"]');
    expect(status()).toBeNull();
    expect(first.listeners.size).toBe(1);

    first.publish({ kind: "pending" });
    await page.settle();
    expect(page.text(status())).toContain("Setting up your welcome session…");
    expect(busy()).not.toBeNull();

    first.publish({ kind: "failed", message: "<img src=x onerror=alert(1)>" });
    await page.settle();
    expect(page.text(page.query('.chat-guest-welcome-status [role="alert"]'))).toContain(
      "Couldn’t set up your welcome session. Try again. <img src=x onerror=alert(1)>",
    );
    expect(page.query("img")).toBeNull();
    await page.click(page.get(".chat-guest-welcome-status button"));
    expect(first.owner.retry).toHaveBeenCalledOnce();
    expect(busy()).not.toBeNull();

    second.publish({ kind: "failed", message: null });
    await page.set({ owner: second.owner });
    expect(page.text(status())).toContain("Couldn’t set up your welcome session. Try again.");
    expect(first.listeners.size).toBe(0);
    expect(second.listeners.size).toBe(1);
    first.publish({ kind: "pending" });
    await page.settle();
    expect(busy()).toBeNull();
    await page.click(page.get(".chat-guest-welcome-status button"));
    expect(second.owner.retry).toHaveBeenCalledOnce();
    expect(first.owner.retry).toHaveBeenCalledOnce();

    second.publish({ kind: "hidden" });
    await page.settle();
    expect(status()).toBeNull();
    page.fixture.destroy();
    expect(second.listeners.size).toBe(0);
  });
});
